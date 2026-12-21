import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { execFile, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { beijingDay, recordDay } from "../src/history.mjs";
import { outbound } from "../src/outbound.mjs";
import { highlights, trend } from "../src/components.mjs";
import { classifyItem } from "../src/classifier.mjs";
import { parseDujiaoka } from "../src/adapters/dujiaoka.mjs";
import { normalize16688Shop, scrape16688Shop } from "../src/adapters/s16688.mjs";
import { normalizeAcgfakaItems } from "../src/adapters/acgfaka.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const ago = days => beijingDay(Date.now() - days * 86400000);

test("Beijing rollover, intraday replacement, stockouts and calendar retention", () => {
  assert.equal(beijingDay("2026-11-30T16:00:00Z"), "2026-12-01");
  const history = {};
  const row = {sku:"sample", lowest_price:10, avg_price:11, in_stock_shops:3};
  for (let i = 40; i >= 0; i--) recordDay(history, [row], ago(i));
  recordDay(history, [{...row, lowest_price:null, avg_price:null, in_stock_shops:0}]);
  assert.equal(history.sample.length, 30);
  assert.equal(history.sample[0].date, ago(29));
  assert.deepEqual(history.sample.at(-1), {date:ago(0), min:null, avg:null, shops:0});
});

test("7 / 14 day windows, one point, gaps and daily versus window change", () => {
  const s = {sku:"x", name:"test", lowest_price:90, avg_price:100, history:[{date:ago(0),min:90}]};
  assert.match(trend(s,7), /首日建档/);
  s.history.push({date:ago(8),min:75},{date:ago(1),min:100},{date:ago(2),min:null});
  assert.match(trend(s,7), /↓10%/);
  assert.match(trend(s,14), /↑20%/);
  assert.match(highlights([s]), /今日降价/);
  s.history.splice(2,1);
  assert.match(highlights([s]), /Top 3/);
});

test("25 SKU rules, specific listings win over broad categories", () => {
  const rules = JSON.parse(read("config/skus.json"));
  assert.equal(new Set(rules.map(r=>r.sku)).size,25);
  for (const [title,sku] of [
    ["Google Antigravity 反重力账号","antigravity"],["Plus 半价直充","gpt_plus_half"],
    ["Codex 接码","gpt_otp"],["ChatGPT 免费普号","gpt_free"],["Claude 普号","claude_free"],
    ["Gemini Pro 18 个月促销号","gemini_pro_short"],["Gemini Pro 3个月不支持反重力","gemini_pro_short"],
    ["Gemini Pro 月付","gemini_pro"],["ChatGPT Plus 直充","gpt_plus_topup"],
  ]) assert.equal(classifyItem({title, final_price:58}, rules)?.sku,sku,title);
});

test("Dujiaoka static Hyper, Unicorn, generic cards and Luna data", () => {
  const cfg = {id:"test",url:"https://shop.example/",fee_rate:3};
  const card = `<a href="/buy/1" class="home-card category"><p class="name">A &amp; B</p><div class="price">￥<b>100</b></div></a>`;
  const items = parseDujiaoka(card + card + `
    <a onclick="sell_out_tip()" href="javascript:void(0)" class="home-card"><p class="name">C</p><div class="price">¥20</div></a>
    <div class="card-body"><h6 class="card-title">Plus</h6><button class="btn-outline-success"><strong>80</strong></button>
    <h6><small>库存：3</small></h6><a href="/buy/2">购买</a></div>
    <a href="/buy/3"><h3>Gemini</h3><del>￥90</del>￥69.9 库存：0</a>`,cfg);
  assert.deepEqual(items.map(o=>[o.title,o.final_price,o.in_stock,o.stock_count]),[
    ["A & B",103,true,null],["C",20.6,false,0],["Plus",82.4,true,3],["Gemini",72,false,0],
  ]);
  const [luna] = parseDujiaoka(`<script>var goodsMsg = [{"goods":[{"id":12,"gd_name":"D","actual_price":"75","in_stock":4}]}];</script>`,cfg);
  assert.equal(luna.url, "https://shop.example/buy/12");
  assert.equal(luna.stock_count,4);
});

test("16688 normalizes aliases, fees, stock and links without losing zero values", () => {
  const cfg = { id: "whale", shop_no: "0012" };
  const goods = [-1, null, "0", "3"].map((stock, i) => ({
    goods_no: "g&" + i, name: " Plus ", price: "65.50", stock_available_quantity: stock,
    goods_category_no: "c1", category_name: "会员",
  }));
  const { shop, items } = normalize16688Shop({
    shop_name: "鲸软", sales_count: "81", deposit_money: "99", fee_rate: "2",
  }, goods, cfg);
  assert.equal(shop.url, "https://www.16688.com.cn/shop/0012");
  assert.deepEqual([shop.name, shop.sell_count, shop.deposit_money, shop.item_count, shop.in_stock_count],
    ["鲸软", 81, 99, 4, 3]);
  assert.deepEqual(items.map(i => [i.stock_count, i.in_stock, i.stock_label]), [
    [null, true, "在售"], [null, true, "在售"], [0, false, "缺货"], [3, true, "库存 3"],
  ]);
  const [first] = items;
  assert.equal(first.url, shop.url + "?goods_no=g%260");
  assert.deepEqual([first.title, first.category_raw, first.list_price, first.final_price, first.platform],
    ["Plus", "会员", 65.5, 66.81, "16688"]);
  const alt = normalize16688Shop({ name: "备用", sell_count: "25", deposit: "100" }, [], cfg).shop;
  assert.deepEqual([alt.name, alt.sell_count, alt.deposit_money], ["备用", 25, 100]);
  const zero = normalize16688Shop({ title: "标题", sales_count: 0, sell_count: 2, fee_rate: 0 }, [], cfg).shop;
  assert.deepEqual([zero.name, zero.sell_count, zero.fee_unknown], ["标题", 0, false]);
});

test("16688 sends shop headers and paginated POSTs, backing off on 403 and 429", async t => {
  const originalFetch = globalThis.fetch, originalTimeout = globalThis.setTimeout;
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalTimeout;
  });
  const waits = [], requests = [];
  globalThis.setTimeout = (fn, ms) => { waits.push(ms); queueMicrotask(fn); };
  globalThis.fetch = async (url, opts) => {
    const origin = "https://www.16688.com.cn";
    assert.equal(opts.method, "POST");
    assert.match(opts.headers["User-Agent"], /Mozilla/);
    assert.equal(opts.headers.Origin, origin);
    assert.equal(opts.headers.Referer, origin + "/shop/abc");
    const body = JSON.parse(opts.body);
    requests.push(body);
    if (requests.length <= 2) return new Response("rate limited", { status: requests.length === 1 ? 403 : 429 });
    if (!body.page) {
      assert.equal(url, origin + "/shopApi/shop/detail");
      return Response.json({ code: 1, data: { title: "示例" } });
    }
    assert.equal(url, origin + "/shopApi/goods/list");
    return Response.json({ code: 1, data: { total: "2", list: [
      { goods_no: body.page, name: "商品", price: 50, stock_available_quantity: 1 },
    ] } });
  };
  const result = await scrape16688Shop({ id: "shop", token: "abc" });
  assert.deepEqual(waits, [3000, 6000]);
  assert.deepEqual(requests.slice(2), [
    { shop_no: "abc" }, { shop_no: "abc", page: 1, limit: 100 }, { shop_no: "abc", page: 2, limit: 100 },
  ]);
  assert.deepEqual(result.items.map(i => i.goods_key), ["1", "2"]);
});

test("16688 rejects blocked, malformed and incomplete responses", async t => {
  const orig = globalThis.fetch;
  t.after(() => { globalThis.fetch = orig; });
  const scrape = () => scrape16688Shop({ id: "shop", shopNo: "abc" });
  for (const [body, status, error] of [
    ["<html>EdgeOne</html>", 567, /HTTP 567/], ["  <html>", 200, /HTML\/WAF/],
    ["not JSON", 200, /Non-JSON/], ['{"code":0}', 200, /API error/],
  ]) {
    globalThis.fetch = async () => new Response(body, { status });
    await assert.rejects(scrape(), error);
  }
  globalThis.fetch = async () => Response.json({ code: 1, data: { total: 2, list: [{ goods_no: 1 }] } });
  await assert.rejects(scrape(), /repeated/);
});

test("ACG Faka maps categories, stock precedence, delivery and buyer fees", () => {
  const cfg = { id: "acg", url: "https://shop.example/store/", note: "示例", fee_rate: 3 };
  const categories = [{ id: 1, name: "账号" }, { id: 2, name: "订阅" }];
  const goods = {
    1: [{ id: 10, name: "A", price: "60", card_count: 0, stock: 8, delivery_way: 1 }],
    2: [{ id: 11, name: "B", price: 50, stock: "2", delivery_way: 0 },
        { id: 12, name: "C", price: 70 }, { id: 13, name: "D", price: "bad" }],
  };
  const items = normalizeAcgfakaItems(categories, goods, cfg);
  assert.deepEqual(items.map(i => [i.category_raw, i.stock_count, i.in_stock, i.final_price, i.delivery_way]), [
    ["账号", 0, false, 61.8, 1], ["订阅", 2, true, 51.5, 0], ["订阅", null, false, 72.1, undefined],
  ]);
  assert.equal(items[1].url, "https://shop.example/store/?cid=2&mid=11");
  assert.equal(items[1].shop_name, "示例");
  const [unknown] = normalizeAcgfakaItems(categories, new Map([[1, goods[1]]]), {id:"acg",baseUrl:cfg.url});
  assert.equal(unknown.fee_unknown, true);
  assert.equal(unknown.final_price, 60);
});

test("campaign links retain the original URL, query and fragment", () => {
  const entry = {url:"https://shop.example/buy/1?q=1#x"};
  const campaign = {aff_param:"?ref=wuxian"};
  const result = outbound(entry,campaign);
  assert.equal(result.url,"https://shop.example/buy/1?q=1&ref=wuxian#x");
  assert.deepEqual(outbound(result,campaign), result);
  assert.deepEqual(outbound(result),entry);
  const next = outbound(result,{aff_url:"https://example.org/go?target={url}"});
  assert.equal(new URL(next.url).searchParams.get("target"), entry.url);
});

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"wuxian-test-"));
  t.after(() => {
    if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith("wuxian-test-"))
      fs.rmSync(dir,{recursive:true,force:true});
  });
  return dir;
}

test("isolated offline build, SEO, missing history, campaigns and sponsorship isolation", t => {
  const dir = sandbox(t);
  const file = name => path.join(dir,name);
  for (const folder of ["src","config","data/api"]) fs.cpSync(path.join(root,folder),file(folder),{recursive:true});
  fs.copyFileSync(path.join(root,"data/llms.txt"),file("data/llms.txt"));
  const build = () => execFileSync(process.execPath, ["src/build.mjs"],{cwd:dir});
  const output = name => fs.readFileSync(file("dist/"+name),"utf8");
  const page = route => output(route + "index.html");
  const save = (name,data) => fs.writeFileSync(file("config/"+name+".json"),JSON.stringify(data));
  const empty = { homepage_slots:[], sku_top_slots:[], relay_slots:[] };
  save("sponsors",empty);
  const shops = JSON.parse(read("config/shops.json")).map(({aff_url,aff_param,...shop})=>shop);
  save("shops",shops);
  build();
  const home = page("/");
  assert.match(home,/首日建档/);
  assert.doesNotMatch(home,/class="sponsor"/);
  const paths = [...output("sitemap.xml").matchAll(/<loc>https:\/\/wuxian66\.com([^<]+)<\/loc>/g)].map(m=>m[1]);
  assert.equal(new Set(paths).size,47);
  const search = JSON.parse(output("search-index.json"));
  const llms = output("llms.txt");
  for (const route of paths) {
    const html = page(route);
    assert.ok(html.includes('rel="canonical" href="https://wuxian66.com'+route+'"'));
    if (/^\/(relay|submit|disclosure|guides)\//.test(route)) {
      assert.ok(search.some(x=>x.url===route) && llms.includes("https://wuxian66.com"+route));
      if (route.startsWith("/guides/") && route!=="/guides/") {
        const ld = JSON.parse(html.match(/application\/ld\+json">([^<]+)<\/script>/)[1]);
        assert.deepEqual(ld.map(item=>item["@type"]),["Article","FAQPage"]);
      }
    }
  }
  const slot = {title:"Test",url:"https://ads.example/",sku:"gpt_plus_topup"};
  save("sponsors", Object.fromEntries(Object.keys(empty).map(k=>[k,[slot]])));
  save("shops",shops.map(shop=>({...shop,aff_param:"ref=test"})));
  build();
  const ranks = html => [...html.matchAll(/data-text="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(ranks(page("/")),ranks(home));
  assert.match(page("/"), /ref=test[^"]*" target="_blank" rel="sponsored nofollow noopener noreferrer"/);
  for (const url of ["/","/relay/","/sku/gpt_plus_topup/"]) assert.match(page(url), /class="sponsor"/);
  assert.doesNotMatch(page("/sku/gpt_free/"), /class="sponsor"/);
});

test("scrape through a local public shop twice, build and preserve data on total failure", async t => {
  const dir = sandbox(t);
  const file = name => path.join(dir,name);
  for (const folder of ["src","config"]) fs.cpSync(path.join(root,folder),file(folder),{recursive:true});
  let price = 65;
  const server = createServer((req,res) => {
    res.setHeader("Content-Type", "text/html; charset=UTF-8");
    res.end(price ? `<a href="/buy/1" class="home-card"><p class="name">ChatGPT Plus 半价直充</p>
      <div class="price">￥${price}</div></a>` : "<p>Maintenance</p>");
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  fs.writeFileSync(file("config/shops.json"), JSON.stringify([
    {id:"demo", platform:"dujiaoka", url, fee_rate:2, aff_param:"ref=local"},
  ]));
  const run = name => promisify(execFile)(process.execPath,["src/"+name+".mjs"],{cwd:dir});
  const data = name => JSON.parse(fs.readFileSync(file("data/"+name+".json"),"utf8"));
  await run("scrape");
  price = 50;
  await run("scrape");
  await run("build");
  assert.equal(data("api/v1/index").skus.length,25);
  assert.equal(Object.keys(data("history")).length,25);
  assert.deepEqual(data("history").gpt_plus_half,[{date:beijingDay(),min:51,avg:51,shops:1}]);
  const [offer] = data("api/v1/sku/gpt_plus_half").offers;
  assert.equal(offer.url, url+"/buy/1?ref=local");
  const detail = fs.readFileSync(file("dist/sku/gpt_plus_half/index.html"),"utf8");
  assert.match(detail,/ref=local" target="_blank" rel="sponsored nofollow noopener noreferrer"/);
  price = 0;
  const history = data("history"), index = data("api/v1/index");
  await assert.rejects(run("scrape"),/All shops failed/);
  assert.deepEqual(data("history"),history);
  assert.deepEqual(data("api/v1/index"),index);
});

test("mixed runs retain only failed or skipped shops, refresh summaries and recover cleanly", async t => {
  const dir = sandbox(t);
  const file = name => path.join(dir, name);
  for (const folder of ["src","config"]) fs.cpSync(path.join(root,folder),file(folder),{recursive:true});
  let price = 65, acgPrice = 45, blocked = false;
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.method + " " + req.url);
    if (req.url === "/") {
      res.end(`<a href="/buy/1" class="home-card"><p class="name">ChatGPT Plus 半价直充</p>
        <div class="price">￥${price}</div></a>`);
      return;
    }
    const json = data => res.end(JSON.stringify({ code: 200, data }));
    if (req.url === "/user/api/index/data") return json([{id:1,name:"订阅"},{id:2,name:"其他"}]);
    if (req.url.endsWith("classificationId=1")) {
      return json([{id:9, name:"ChatGPT Plus 半价直充", price:acgPrice, card_count:4}]);
    }
    if (blocked) return res.end("<html>Maintenance</html>");
    json([{id:10, name:"Codex 接码", price:3, stock:2}]);
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  fs.writeFileSync(file("config/shops.json"), JSON.stringify([
    {id:"demo",platform:"dujiaoka",url},
    {id:"acg",platform:"acgfaka",url:url+"/",note:"ACG",aff_param:"ref=test"},
  ]));
  const run = (...args) => promisify(execFile)(process.execPath, args, {cwd:dir});
  const scrape = (...args) => run("src/scrape.mjs", "--delay=0", ...args);
  const data = name => JSON.parse(fs.readFileSync(file("data/api/v1/"+name+".json"),"utf8"));
  const acg = () => data("shops").shops.find(shop => shop.id === "acg");
  const half = () => data("sku/gpt_plus_half");
  await scrape();
  assert.deepEqual(requests, ["GET /","GET /user/api/index/data",
    "GET /user/api/index/commodity?classificationId=1","GET /user/api/index/commodity?classificationId=2"]);
  const initial = data("shops").generated_at;
  const original = half().offers[0];
  assert.equal(original.url, url + "/?cid=1&mid=9&ref=test");
  price = 55;
  acgPrice = 35;
  blocked = true;
  await scrape();
  assert.equal(acg().status, "fallback");
  assert.equal(acg().last_success_at, initial);
  assert.equal(data("shops").errors[0].shop_id, "acg");
  assert.deepEqual(half().offers[0], original);
  assert.equal(data("sku/gpt_otp").offers.length, 1);
  assert.deepEqual([half().total_shops, half().total_offers, half().lowest_price, half().avg_price], [2,2,45,50]);
  const { stats } = data("index");
  assert.deepEqual([stats.shops_ok, stats.shops_failed, stats.shops_fallback, stats.success_rate,
    stats.shops_available, stats.raw_items, stats.matched_items], [1,1,1,50,2,3,3]);
  await run("src/build.mjs");
  assert.match(fs.readFileSync(file("dist/status/index.html"),"utf8"), /失败，沿用历史/);
  assert.match(fs.readFileSync(file("dist/sku/gpt_plus_half/index.html"),"utf8"), /历史报价/);

  requests.length = 0;
  price = 51;
  await scrape("--platform=dujiaoka", "--delay=700");
  assert.deepEqual(requests, ["GET /"]);
  assert.equal(acg().status, "skipped");
  assert.equal(acg().last_success_at, initial);
  assert.equal(half().avg_price, 48);
  assert.equal(data("index").stats.success_rate, 100);
  assert.equal(data("index").stats.shops_attempted, 1);
  const snapshot = [data("index"),data("shops"),half()];
  await assert.rejects(scrape("--platform=acgfaka"), /All shops failed/);
  await assert.rejects(scrape("--platform=ldxp"), /No configured shops/);
  await assert.rejects(scrape("--delay=-1"), /Invalid scrape option/);
  assert.deepEqual([data("index"),data("shops"),half()], snapshot);

  blocked = false;
  await scrape();
  assert.equal(acg().status, "ok");
  assert.equal(acg().last_success_at, undefined);
  assert.deepEqual(half().offers.map(o => o.final_price), [35,51]);
  assert.equal(data("index").stats.shops_fallback, 0);
});
