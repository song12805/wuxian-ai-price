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
import { highlights, quoteAliases, trend } from "../src/components.mjs";
import { selectOffers } from "../src/assets/offer-view.js";
import { classifyItem, extractTags } from "../src/classifier.mjs";
import { parseDujiaoka } from "../src/adapters/dujiaoka.mjs";
import { scrapeLdxpShop } from "../src/adapters/ldxp.mjs";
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

const rules = JSON.parse(read("config/skus.json"));
test("16688 shop aliases require the same name and goods, even for identical prices", () => {
  const item = {platform:"16688", shop_id:"S855142", shop_name:"CDK668", goods_key:"G92285725", final_price:105.9};
  const alias = {...item, shop_id:"AI668"};
  const offers = [item, alias, {...item, shop_id:"other", goods_key:"another"},
    {...item, shop_id:"different", shop_name:"other"}, {...item, shop_id:"ldxp", platform:"ldxp"}];
  assert.deepEqual([...quoteAliases(offers)], [["AI668","S855142"]]);
  assert.equal(quoteAliases([...offers, {...alias, goods_key:"more"}]).size, 0);
});

test("shop merging follows stock and price order, counts matches and keeps variants out of ranks", () => {
  const first = {shop_id:"a", in_stock:true, text:"CDK668 Plus", tags:[]};
  const other = {shop_id:"b", in_stock:true, text:"B Plus", tags:["菲区"]};
  const second = {...first, text:"CDK668 Plus PH", tags:["菲区","可开票"]};
  const third = {...second, text:"CDK668 Plus PH 30天"};
  const sold = {...second, in_stock:false};
  const offers = [first, other, second, third, sold];
  const stock = selectOffers(offers, {stockOnly:true});
  assert.deepEqual([stock.count, stock.shopCount, ...stock.rows.keys()], [4, 2, first, other]);
  assert.deepEqual(stock.rows.get(first), {rank:1, variants:[second,third]});
  assert.equal(stock.rows.get(other).rank, 2);
  assert.deepEqual(selectOffers(offers).rows.get(first).variants, [second,third,sold]);
  const all = selectOffers(offers, {merge:false});
  assert.deepEqual([...all.rows.keys()], offers);
  assert.deepEqual([...all.rows.values()].map(x=>x.rank), [1,2,3,4,5]);
  assert.equal(all.shopCount, 2);

  // The first offer misses. The next matching shop now outranks the promoted variant.
  const tagged = selectOffers(offers, {stockOnly:true, tags:["菲区"]});
  assert.deepEqual([tagged.count, tagged.shopCount, ...tagged.rows.keys()], [3,2,other,second]);
  assert.deepEqual(tagged.rows.get(second), {rank:2, variants:[third]});
  for (const filter of [{query:"ph cdk"}, {tags:["菲区","可开票"]}]) {
    const result = selectOffers(offers, {...filter, stockOnly:true});
    assert.deepEqual([result.count, result.shopCount], [2,1]);
    assert.deepEqual(result.rows.get(second), {rank:1, variants:[third]});
  }
  assert.equal(selectOffers(offers, {query:"B Plus", tags:["可开票"]}).count, 0);
});

test("offer attributes coexist with plan tags and collapse aliases", () => {
  assert.deepEqual(extractTags("直充 质保30天 菲律宾 美区 日本 卡密 CDK iOS INVOICE 秒发 可开发票"),
    ["质保30天", "自有号直充", "菲区", "美区", "日区", "卡密/CDK", "iOS渠道", "带官方账单", "自动发货", "可开票"]);
  assert.deepEqual(extractTags("菲区 美国 日区 兑换码 苹果原生 账单 24小时自动 可开票"),
    ["菲区", "美区", "日区", "卡密/CDK", "iOS渠道", "带官方账单", "自动发货", "可开票"]);
  assert.deepEqual(extractTags("苹果内购 自动发货"), ["iOS渠道", "自动发货"]);
});

const classify = (title, final_price = 58, category_raw = "") =>
  classifyItem({title, final_price, category_raw}, rules)?.sku;

test("46 unique SKU rules, specific listings win over broad categories", () => {
  assert.equal(rules.length, 46);
  assert.equal(new Set(rules.map(r => r.sku)).size, rules.length);
  assert.equal(rules.find(r => r.sku === "mail_account").category, "mail");
  for (const [title,sku] of [
    ["Google Antigravity 反重力账号","antigravity"],["Plus 半价直充","gpt_plus_half"],
    ["Codex 接码","gpt_otp"],["ChatGPT 免费普号","gpt_free"],["Claude 普号","claude_free"],
    ["Gemini Pro 18 个月促销号","gemini_pro_short"],["Gemini Pro 3个月不支持反重力","gemini_pro_short"],
    ["Gemini Pro 月付","gemini_pro"],["ChatGPT Plus 直充","gpt_plus_topup"],
  ]) assert.equal(classify(title),sku,title);
});

const otherExamples = {
  us_ip: ["美国双ISP静态住宅 IP 代理节点", "海外独享原生IP", "美国 IP"],
  virtual_card: ["Visa 虚拟信用卡", "MasterCard 0月租卡", "试用验证卡", "绑卡专用虚拟卡"],
  apple_gift_card: ["美区苹果礼品卡", "Apple Gift Card", "iTunes 充值卡", "美区礼品卡"],
  apple_id: ["海外苹果ID", "美区ID", "日区 ID", "Apple ID", "小火箭成品ID"],
  x_account: ["推特账号", "Twitter 成品号", "X 账号", "X蓝V"],
  tg_premium: ["TG 大会员", "Telegram Premium 代充", "TG会员开通", "飞机会员"],
  tg_account: ["Telegram 账号", "纸飞机直登号", "电报协议号", "TG 成品号"],
  edu_mail: ["教育邮箱 Outlook", "EDU 邮箱 Gmail", "学生邮箱", "美国 .edu 邮箱"],
  tilian: ["提链", "卡网提链", "成品提链服务", "提取链接"],
  runway: ["Runway Gen-3", "Runway Unlimited", "Runway Pro", "Runway 积分号"],
  elevenlabs: ["ElevenLabs 语音合成会员", "11Labs 积分"],
  heygen: ["HeyGen 数字人视频账号", "HeyGen 积分"],
  figma: ["Figma Pro", "Figma 教育版", "Figma 专业版成品号"],
  adobe_firefly: ["Adobe Firefly 积分", "Firefly 会员"],
  adobe_express: ["Adobe Express 账号", "Adobe Express 会员"],
  leonardo: ["Leonardo AI", "Leonardo 8500 积分", "Leonardo Artisan", "Leonardo Maestro 账号"],
  capcut_pro: ["CapCut Pro", "剪映国际版 Pro 直充"],
  kling_ai: ["Kling AI 会员", "可灵 AI 灵感值", "可灵成品号"],
  jimeng_ai: ["即梦会员", "Dreamina 积分号"],
  seedance: ["Seedance 2.0 视频模型额度", "Seedance 账号"],
  duolingo_super: ["多邻国 Super 家庭组", "Duolingo Max 年卡", "多邻国月卡"],
};

test("other SKU aliases, title noise and price limits", () => {
  assert.equal(Object.keys(otherExamples).length, 21);
  for (const [sku, titles] of Object.entries(otherExamples)) {
    const rule = rules.find(r => r.sku === sku);
    assert.equal(rule?.category, "other", sku);
    assert.equal(rule.category_name, "其他 AI 周边");
    assert.ok(rule.title_pattern && rule.title_exclude.length, sku);
    assert.ok(rule.min_valid_price > 0 && rule.max_valid_price > rule.min_valid_price, sku);
    for (const title of titles) assert.equal(classify(title), sku, title);
    for (const noise of ["教程","方法","攻略","接码","仅咨询","补差价","1元拍"]) {
      assert.notEqual(classify(titles[0] + " " + noise), sku, sku + noise);
    }
    for (const price of [0.01, rule.max_valid_price + 1]) {
      assert.equal(classify(titles[0], price), undefined, sku);
    }
  }
});

test("brand isolation, ambiguous categories and account boundaries", () => {
  for (const [title, expected] of [
    ["ChatGPT Pro 20X","gpt_pro_200"], ["Claude Max 5X","claude_max"],
    ["CapCut Pro 100","capcut_pro"], ["Figma Pro 100","figma"],
    ["Runway Pro 20X","runway"], ["剪映国际版 Pro 100","capcut_pro"],
    ["FigmaPro100","figma"], ["RunwayPro100","runway"], ["HeyGenPro100","heygen"],
    ["CapCutPro100","capcut_pro"], ["RunwayML Pro 100","runway"],
  ]) assert.equal(classify(title, 580), expected, title);
  for (const title of ["5x 账号","20X账号","20 X 账号","max账号","codex账号","Grok X 账号","Xiaomi 账号"]) {
    assert.notEqual(classify(title), "x_account", title);
  }
  for (const title of ["ChatGPT Plus 成品号", "Claude Pro", "Gemini Pro 成品号", "Cursor Pro", "Grok 会员"]) {
    assert.equal(classify(title + " 带 EDU 邮箱"), classify(title), title);
    assert.equal(classify(title + " + CapCut Pro"), undefined, title);
  }
  assert.equal(classify("TG 大会员成品号"), "tg_premium");
  assert.equal(classify("TG 接码"), "ai_otp");
  assert.equal(classify("Free 普号 一号一住宅IP", 10, "OpenAI"), "gpt_free");
  assert.equal(classify("Claude Max 5X 虚拟卡代充", 580), "claude_max");
  assert.equal(classify("即梦 Seedance 2.0 会员"), "seedance");
  assert.equal(classify("美区 Apple ID 礼品卡"), "apple_gift_card");
  assert.equal(classify("Gmail 海外邮箱成品号"), "mail_account");
  assert.equal(classify("Pro 100", 380, "Figma"), undefined);
  assert.equal(classify("Plus 直充", 58, "Figma / Telegram 专区"), "gpt_plus_topup");
  assert.equal(classify("TG 成品号", 58, "Telegram Premium / Runway"), "tg_account");
  assert.equal(classify("HeyGen 会员", 58, "Gemini Pro"), "heygen");
  for (const [sku, titles] of Object.entries(otherExamples)) {
    for (const title of titles) assert.equal(classify(title, 58, "Gemini Pro"), sku, title);
  }
  for (const title of [
    "美国 IP 代理软件", "独享VIP会员", "Visa 实体卡", "网盘资源提取链接", "附免费提链网站",
    "Adobe Firefly Express 会员", "Adobe Express Firefly 账号", "8500 积分",
    "EDU 邮箱 Gmail 验证教程", "学生邮箱 Outlook 仅咨询", "Runway 教程 Gmail",
  ]) assert.equal(classify(title, 100), undefined, title);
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

test("ldxp keeps direct product links and falls back to item URLs for shop links", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const shopUrl = "https://wzyp.cn/shop/demo";
  const direct = "https://wzyp.cn/item/a?ref=1";
  const list = [
    { goods_key: "a", link: direct },
    { goods_key: "b", link: shopUrl + "?ref=2" },
    { goods_key: "c/d" },
  ];
  const responses = [{ link: shopUrl }, [], { total: list.length, list }];
  globalThis.fetch = async () => Response.json({ code: 1, data: responses.shift() });
  const { shop, items } = await scrapeLdxpShop({ id: "demo", token: "demo" });
  assert.equal(shop.url, shopUrl);
  assert.deepEqual(items.map(i => i.url), [direct, "https://wzyp.cn/item/b", "https://wzyp.cn/item/c%2Fd"]);
});

test("16688 normalizes aliases, fees, stock and links without losing zero values", () => {
  const cfg = { id: "whale", shop_no: "0012" };
  const goods = [-1, null, "0", "3"].map((stock, i) => ({
    goods_no: "g&" + i, name: " Plus ", price: "65.50", stock_available_quantity: stock,
    goods_category_no: "c1", category_name: "会员",
  }));
  const { shop, items } = normalize16688Shop({
    shop_name: "鲸软", sales_count: "81", deposit_money: "99", fee_rate: "5",
  }, goods, {...cfg, fee_rate:2});
  assert.equal(shop.url, "https://www.16688.com.cn/shop/0012");
  assert.deepEqual([shop.name, shop.sell_count, shop.deposit_money, shop.item_count, shop.in_stock_count],
    ["鲸软", 81, 99, 4, 3]);
  assert.deepEqual(items.map(i => [i.stock_count, i.in_stock, i.stock_label]), [
    [null, true, "在售"], [null, true, "在售"], [0, false, "缺货"], [3, true, "库存 3"],
  ]);
  const [first] = items;
  assert.equal(first.url, "https://www.16688.com.cn/goods/g%260");
  assert.equal(outbound(first, { aff_param: "ref=demo" }).url, "https://www.16688.com.cn/goods/g%260?ref=demo");
  assert.deepEqual([first.title, first.category_raw, first.list_price, first.final_price, first.platform],
    ["Plus", "会员", 65.5, 66.81, "16688"]);
  const alt = normalize16688Shop({ name: "备用", sell_count: "25", deposit: "100" }, [], cfg).shop;
  assert.deepEqual([alt.name, alt.sell_count, alt.deposit_money], ["备用", 25, 100]);
  const zero = normalize16688Shop({ title: "标题", sales_count: 0, sell_count: 2, fee_rate: 0 }, [], cfg).shop;
  assert.deepEqual([zero.name, zero.sell_count, zero.fee_unknown], ["标题", 0, false]);
  for (const detail of [{}, {fee_rate:5}]) {
    const result = normalize16688Shop(detail, goods, cfg);
    for (const row of [result.shop, ...result.items]) {
      assert.deepEqual([row.fee_unknown, row.buyer_pays_fee, row.fee_rate], [false,false,0]);
    }
    assert.equal(result.items[0].final_price, 65.5);
  }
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

test("published 16688 snapshots have known buyer fees across every SKU and shop", () => {
  const api = "data/api/v1/";
  const check = row => {
    if (row.platform !== "16688") return;
    assert.equal(row.fee_unknown, false);
    assert.equal(row.buyer_pays_fee, row.fee_rate > 0);
    if (!row.buyer_pays_fee) assert.equal(row.fee_rate, 0);
  };
  JSON.parse(read(api + "shops.json")).shops.forEach(check);
  for (const {sku} of JSON.parse(read(api + "index.json")).skus) {
    JSON.parse(read(api + "sku/" + sku + ".json")).offers.forEach(check);
  }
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
  assert.equal(outbound(items[1], { aff_param: "ref=demo" }).url, "https://shop.example/store/?cid=2&mid=11&ref=demo");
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

const sidebarOf = html => html.match(/<aside class="sku-sidebar"[\s\S]*?<\/aside>/)[0];
const skuLinks = html => [...sidebarOf(html).matchAll(/href="\/sku\/([^/]+)\/"/g)].map(m => m[1]);

test("offline build, shared navigation, homepage quotes, SEO and sponsorship isolation", t => {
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
  assert.doesNotMatch(home, /hero-wrap|class="welcome"|id="market-table"/);
  assert.match(home, /<main class="shell">\s*<div class="sku-layout">\s*<aside class="sku-sidebar"/);
  assert.match(home, /<title>无限比价 · 实时 AI 订阅与卡网比价<\/title>/);
  assert.match(home, /name="description" content="聚合 .+ 家发卡网公开报价/);
  assert.match(home, /property="og:url" content="https:\/\/wuxian66\.com\/"/);
  assert.match(home, /property="og:title" content="无限比价 · 实时 AI 订阅与卡网比价"/);
  const ld = JSON.parse(home.match(/application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.deepEqual(ld.map(item => item["@type"]), ["WebSite", "ItemList"]);
  const available = JSON.parse(output("api/v1/index.json")).skus.filter(s => s.in_stock_shops > 0);
  const ids = available.map(s => s.sku).sort();
  assert.deepEqual(ld[1].itemListElement.map(item => item.url).sort(),
    ids.map(id => "https://wuxian66.com/sku/" + id + "/").sort());
  const sidebar = sidebarOf(home);
  assert.match(sidebar, /href="\/c\/all\/">全部规格行情总览/);
  assert.ok(!sidebar.includes("category-switch"));
  for (const label of ["ChatGPT / OpenAI", "Google Gemini", "Anthropic Claude", "xAI Grok",
    "Muse AI", "海外邮箱", "海外接码", "其他 AI 周边"]) assert.ok(sidebar.includes(label), label);
  const first = ids.includes("gpt_plus_topup") ? "gpt_plus_topup" : skuLinks(home)[0];
  const detail = page("/sku/" + first + "/");
  assert.equal(skuLinks(home)[0], first);
  assert.equal(ld[1].itemListElement[0].url, "https://wuxian66.com/sku/" + first + "/");
  assert.ok(sidebar.includes('aria-current="page" href="/sku/' + first + '/"'));
  for (const html of [home, detail, page("/c/gpt/"), page("/c/all/")]) {
    assert.deepEqual(skuLinks(html).sort(), ids);
  }
  assert.match(page("/c/all/"), /id="market-table"/);
  assert.match(home, /近 14 天最低价/);
  assert.deepEqual([...home.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m => m[1]),
    ["最低到手价", "中位价", "最高价", "有货店铺", "官方参考价"]);
  assert.match(home, /id="filter-instock" type="checkbox" checked/);
  assert.match(home, /id="filter-kw"/);
  assert.match(home, /data-tag-filter="ALL"/);
  assert.match(home, /<th>#<\/th><th>店铺<\/th><th>商品<\/th><th>库存<\/th><th>到手价<\/th><th>操作<\/th>/);
  const quotes = html => html.match(/<tbody id="offer-table-body">([\s\S]*?)<\/tbody>/)[1];
  for (const html of [home, detail]) {
    assert.match(html, /id="filter-merge" type="checkbox" checked \/>同店合并/);
    assert.match(html, /置顶位虚位以待[^<]*[\s\S]*?<a href="\/submit\/">自助投放 \/ 合作 ↗<\/a>\s*<\/div>\s*<table class="offers"/);
    assert.doesNotMatch(quotes(html), /slot-invite/);
    assert.match(html, /href="\/relay\/"[^>]*>⚡ API 中转站/);
  }
  const offers = JSON.parse(output("api/v1/sku/" + first + ".json")).offers;
  const rows = [...quotes(home).matchAll(/<tr data-shop="([^"]+)"([^>]*)>([\s\S]*?)<\/tr>/g)];
  const visible = rows.filter(row => !row[2].includes(" hidden"));
  const stocked = offers.filter(o => o.in_stock);
  const aliases = quoteAliases(offers);
  const shopId = o => aliases.get(o.shop_id) ?? o.shop_id;
  const idsInOrder = [...new Set(stocked.map(shopId))];
  assert.deepEqual(visible.map(row => row[1]), idsInOrder);
  assert.ok(home.includes('id="offer-match-count">' + stocked.length + '</strong>'));
  assert.ok(home.includes('id="offer-visible-count">' + idsInOrder.length + '</strong>'));
  for (const [i, row] of visible.entries()) {
    assert.ok(row[3].includes('<td class="rank">' + (i+1) + '</td>'));
    const extra = stocked.filter(o => shopId(o) === row[1]).length - 1;
    if (extra) assert.ok(row[3].includes('aria-expanded="false">同店还有 ' + extra + ' 款 ▾'));
    else assert.doesNotMatch(row[3], /shop-toggle/);
  }
  const whale = new Set(shops.filter(s=>s.platform==="16688" && !s.fee_rate).map(s=>s.id));
  for (const [,id,,body] of rows) {
    if (!whale.has(id)) continue;
    assert.doesNotMatch(body, /费率待核实/);
    assert.match(body, /标价 ¥[\d.]+ <span>· 免通道费/);
  }
  for (const [row] of page("/shops/").matchAll(/<tr>[\s\S]*?<\/tr>/g)) {
    if (row.includes(">16688</span>")) assert.doesNotMatch(row, /待核实/);
  }
  assert.match(quotes(home), /data-instock="1"[\s\S]*?查看商品 ↗/);
  assert.equal(quotes(home), quotes(detail));
  const paths = [...output("sitemap.xml").matchAll(/<loc>https:\/\/wuxian66\.com([^<]+)<\/loc>/g)].map(m=>m[1]);
  assert.ok(paths.includes("/c/all/"));
  assert.equal(new Set(paths).size,23 + rules.length);
  for (const {sku} of rules) assert.ok(paths.includes("/sku/"+sku+"/"));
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
  assert.doesNotMatch(page("/sku/gpt_plus_topup/"), /slot-invite/);
  if (first === slot.sku) assert.doesNotMatch(page("/"), /slot-invite/);
  assert.match(page("/sku/gpt_free/"), /slot-invite/);
  assert.doesNotMatch(page("/sku/gpt_free/"), /class="sponsor"/);
});

test("homepage has no selected SKU or quotes when the entire catalog is pending", t => {
  const dir = sandbox(t);
  for (const folder of ["src", "config"]) fs.cpSync(path.join(root, folder), path.join(dir, folder), { recursive: true });
  const api = path.join(dir, "data/api/v1");
  fs.mkdirSync(api, { recursive: true });
  const snapshot = JSON.parse(read("data/api/v1/index.json"));
  fs.writeFileSync(path.join(api, "index.json"), JSON.stringify({ ...snapshot, skus: [] }));
  fs.writeFileSync(path.join(api, "shops.json"), JSON.stringify({ shops: [] }));
  fs.writeFileSync(path.join(dir, "data/llms.txt"), "");
  execFileSync(process.execPath, ["src/build.mjs"], { cwd: dir });
  const home = fs.readFileSync(path.join(dir, "dist/index.html"), "utf8");
  assert.deepEqual(skuLinks(home), []);
  assert.doesNotMatch(sidebarOf(home), /aria-current/);
  assert.match(home, /<h1>暂无有货规格<\/h1>/);
  assert.doesNotMatch(home, /id="offer-table-body"|id="market-table"/);
});

test("scrape through a local public shop twice, build and preserve data on total failure", async t => {
  const dir = sandbox(t);
  const file = name => path.join(dir,name);
  for (const folder of ["src","config"]) fs.cpSync(path.join(root,folder),file(folder),{recursive:true});
  let price = 65;
  const otherCards = Object.values(otherExamples).map(([title], i) =>
    `<a href="/buy/${i + 2}" class="home-card"><p class="name">${title}</p><div class="price">￥58</div></a>`
  ).join("") + '<a class="home-card" onclick="sell_out_tip()"><p class="name">Cursor Pro</p><div class="price">￥58</div></a>';
  const server = createServer((req,res) => {
    res.setHeader("Content-Type", "text/html; charset=UTF-8");
    res.end(price ? `<a href="/buy/1" class="home-card"><p class="name">ChatGPT Plus 半价直充</p>
      <div class="price">￥${price}</div></a>` + otherCards : "<p>Maintenance</p>");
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
  assert.equal(data("api/v1/index").skus.length,rules.length);
  assert.equal(Object.keys(data("history")).length,rules.length);
  const page = route => fs.readFileSync(file("dist/" + route + "index.html"), "utf8");
  const sidebar = sidebarOf(page("sku/duolingo_super/"));
  assert.match(sidebarOf(page("")), /aria-current="page" href="\/sku\/gpt_plus_half\/"/);
  assert.match(page(""), /id="offer-table-body"[\s\S]*?¥51\.00/);
  assert.deepEqual(skuLinks(page("sku/cursor_pro/")).sort(), [...skuLinks(page("")), "cursor_pro"].sort());
  assert.match(sidebar, /aria-current="page" href="\/sku\/duolingo_super\/"/);
  assert.equal(data("api/v1/sku/cursor_pro").in_stock_shops, 0);
  assert.equal(data("api/v1/sku/cursor_pro").total_shops, 1);
  assert.match(page("c/other/"), /aria-current="page" href="\/c\/other\/"/);
  assert.doesNotMatch(sidebar, /AI 编程与工具/);
  assert.match(page("sku/cursor_pro/"), /aria-current="page" href="\/sku\/cursor_pro\/"/);
  assert.match(page("sku/cursor_pro/"), /AI 编程与工具/);
  for (const html of [page(""), page("c/other/"), sidebar]) {
    for (const sku of Object.keys(otherExamples)) assert.ok(html.includes('href="/sku/' + sku + '/"'), sku);
    assert.ok(!html.includes('href="/sku/cursor_pro/"'));
  }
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
