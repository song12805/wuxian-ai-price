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

test("22 SKU rules, specific listings win over broad categories", () => {
  const rules = JSON.parse(read("config/skus.json"));
  assert.equal(new Set(rules.map(r=>r.sku)).size,22);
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
  assert.equal(new Set(paths).size,41);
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
  assert.equal(data("api/v1/index").skus.length,22);
  assert.equal(Object.keys(data("history")).length,22);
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
