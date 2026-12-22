import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { beijingDay, loadHistory } from "./history.mjs";
import { extractTags } from "./classifier.mjs";
import { outbound } from "./outbound.mjs";
import { esc, json, external, placements, quoteAliases, trend, highlights, infoPages } from "./components.mjs";
import { guidePages } from "./guides.mjs";
import { relayPage } from "./relay.mjs";
import { selectOffers, variantLabel } from "./assets/offer-view.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const DIST_DIR = path.join(ROOT, "dist");
const SITE_URL = "https://wuxian66.com";
const SITE_NAME = "无限比价";

let ASSET_VER = "1";

const CATEGORIES = [
  { id: "gpt", name: "GPT", full: "ChatGPT / OpenAI" },
  { id: "gemini", name: "Gemini", full: "Google Gemini" },
  { id: "claude", name: "Claude", full: "Anthropic Claude" },
  { id: "grok", name: "Grok", full: "xAI Grok" },
  { id: "muse", name: "Muse", full: "Muse AI" },
  { id: "mail", name: "邮箱", full: "海外邮箱" },
  { id: "otp", name: "接码", full: "海外接码" },
  { id: "other", name: "其他", full: "其他 AI 周边" },
];

const SKU_GROUPS = {
  gpt: [
    ["Plus", ["gpt_plus_topup", "gpt_plus_month", "gpt_plus_short", "gpt_plus_half", "codex_credit"]],
    ["Pro", ["gpt_pro_100", "gpt_pro_200"]],
    ["Team 与普号", ["gpt_team", "gpt_free"]],
  ],
  gemini: [
    ["会员订阅", ["gemini_pro", "gemini_pro_short", "gemini_ultra"]],
    ["开发工具", ["antigravity"]],
  ],
  claude: [
    ["会员订阅", ["claude_pro", "claude_max"]],
    ["账号与认证", ["claude_free", "claude_kyc"]],
  ],
  other: [
    ["海外账号与配套", ["us_ip", "virtual_card", "apple_id", "apple_gift_card", "x_account",
      "tg_account", "tg_premium", "edu_mail", "tilian"]],
    ["AI 编程与工具", ["cursor_pro"]],
    ["设计、生图与音视频", ["runway", "elevenlabs", "heygen", "figma", "adobe_firefly",
      "adobe_express", "leonardo", "capcut_pro", "kling_ai", "jimeng_ai", "seedance"]],
    ["其他工具", ["duolingo_super"]],
  ],
};

// Small inline drawings keep the brand and controls available offline.
const paths = {
  moon: "M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  search: "M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5",
  shop: "M4 11v10h16V11M2 9l2-6h16l2 6a3.34 3.34 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.34 3.34 0 0 1 2 9ZM9 21v-6h6v6",
  sort: "M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4",
  down: "M6 9l6 6 6-6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
};

function icon(name) {
  return `<svg class="icon ${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

const mascot = `<img class="avatar" src="/assets/avatar.jpg" alt="无限∞" width="46" height="46" />`;

function productIcon(category) {
  const marks = {
    gpt: Array.from({length: 6}, (_, i) =>
      `<path transform="rotate(${i * 60} 16 16)" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" d="M10.3 19.3V9.8a7.1 7.1 0 0 1 13.1-3.7L24 7.2M10.3 12.7l8.3-4.8"/>`).join(""),
    gemini: '<path d="M16 0Q18 14 32 16 18 18 16 32 14 18 0 16 14 14 16 0"/>',
    claude: '<path d="M16 1v30M1 16h30M3 8l26 16M8 3l16 26M3 24 29 8M8 29 24 3" stroke="currentColor" stroke-width="3"/>',
    grok: '<path d="M3 3h8l18 26h-8ZM4 29 13 18M19 14 28 3" stroke="currentColor" stroke-width="2.5" fill="none"/>',
    muse: '<path d="M4 23V11l5 9 5-9v12m5-10 4 10 5-10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
    mail: '<rect x="3" y="6" width="26" height="20" rx="3.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4 8l12 9 12-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>',
    otp: '<rect x="8" y="3" width="16" height="26" rx="3.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M13 24h6M12 10h8M12 15h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    other: '<path d="m10 8-8 8 8 8m12-16 8 8-8 8M19 3l-6 26" fill="none" stroke="currentColor" stroke-width="3"/>',
  };
  return `<span class="mark ${category}"><svg aria-hidden="true" viewBox="0 0 32 32" fill="currentColor">${marks[category]}</svg></span>`;
}


function fmtPriceSplit(p) {
  if (p == null) return `<span style="color:var(--text-faint)">暂无现货</span>`;
  const [intPart, decPart] = Number(p).toFixed(2).split(".");
  return `<span class="cur">¥</span>${intPart}<span class="dec">.${decPart}</span>`;
}

function fmtCount(n) {
  if (n == null) return "—";
  if (!n) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function tagClass(t) {
  if (t.includes("质保30天") || t.includes("自有号直充")) return "tag good";
  if (t.includes("仅保首登") || t.includes("无质保") || t.includes("拼车")) return "tag warn";
  return "tag";
}

function calcMedian(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Number(((s[mid - 1] + s[mid]) / 2).toFixed(2));
}

function layout({ title, description, canonical, activeNav, meta, body, jsonLd }) {
  const pageTitle = canonical === "/" ? `${SITE_NAME} · ${title}` : `${title} · ${SITE_NAME}`;
  const ldScript = jsonLd
    ? `<script type="application/ld+json">${json(jsonLd)}</script>`
    : "";

  const navLinks = [
    { href: "/", label: "🏠 订阅比价", key: "home" },
    { href: "/relay/", label: "⚡ API 中转站", key: "relay" },
    { href: "/shops/", label: "🏪 店铺库", key: "shops" },
    { href: "/status/", label: "📡 采集监控", key: "status" },
    { href: "/guides/", label: "📖 避坑指南", key: "guides" },
    { href: "/submit/", label: "🤝 收录与合作", key: "submit" },
  ];
  const resolvedNav = CATEGORIES.some(c => c.id === activeNav) ? "home" : activeNav;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${SITE_URL}${canonical}" />
  <link rel="icon" type="image/jpeg" href="/assets/avatar.jpg" />
  <meta property="og:title" content="${esc(pageTitle)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${SITE_URL}${canonical}" />
  <meta property="og:type" content="website" />
  <script>
    try {
      const theme = localStorage.getItem("wx_theme");
      if (theme === "dark" || (!theme && matchMedia("(prefers-color-scheme: dark)").matches))
        document.documentElement.dataset.theme = "dark";
    } catch {}
  </script>
  <link rel="stylesheet" href="/assets/styles.css?v=${ASSET_VER}" />
  ${ldScript}
</head>
<body>
  <header class="navbar">
    <div class="shell">
      <div class="navbar-inner">
        <a class="logo" href="/">
          ${mascot}
          <span><strong>无限 <b>∞</b></strong><small>AI 订阅比价 · 实时到手价</small></span>
        </a>
        <a class="live-chip" href="/status/" title="最近同步时间：${esc(meta.generated_cst)}">
          ⚡ ${meta.stats.shops_available ?? meta.stats.shops_ok} 家店<span> · 已更新</span>
        </a>
        <button id="theme-toggle" type="button" aria-label="切换亮暗主题" title="切换亮暗主题">${icon("moon")}${icon("sun")}</button>
        <button id="search-open" type="button" aria-label="全局搜索">${icon("search")}<span>搜索</span><kbd>⌘K</kbd></button>
        <a class="main-link" href="https://wuxian-ai.top/" target="_blank" rel="noopener">主站<span> wuxian-ai.top</span> ↗</a>
      </div>
      <nav class="nav-pills" aria-label="主导航">
        ${navLinks.map(n => `<a href="${n.href}"${resolvedNav === n.key ? ' aria-current="page"' : ""}>${esc(n.label)}</a>`).join("")}
      </nav>
    </div>
  </header>

  <main class="shell">
    ${body}
  </main>

  <footer class="site-footer">
    <div class="footer-inner">
      <div>
        <strong>${SITE_NAME} · wuxian66.com</strong> — 独立第三方 AI 订阅行情聚合，按「标价 + 最低人民币支付手续费」客观排序。
      </div>
      <div class="footer-links">
        <a href="/shops/">店铺库</a>
        <a href="/status/">采集监控</a>
        <a href="/guides/">避坑指南</a>
        <a href="/submit/">收录与商务合作</a>
        <a href="/disclosure/">商业披露与排序</a>
        <a href="/about/">免责声明</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/api/v1/index.json">JSON API</a>
      </div>
    </div>
  </footer>

  <dialog id="search-modal" aria-label="全局搜索">
    <div class="modal-box">
      <div class="modal-row">
        ${icon("search")}
        <input id="search-input" type="search" aria-label="搜索套餐、店铺或攻略" placeholder="搜索套餐、店铺或攻略名称…" autocomplete="off" autofocus />
        <button type="button" aria-label="关闭搜索">×</button>
      </div>
      <div id="search-results" aria-live="polite"></div>
    </div>
  </dialog>

  <script type="module" src="/assets/app.js?v=${ASSET_VER}"></script>
</body>
</html>`;
}

function compactPrice(value) {
  return value == null ? "—" : `¥${Number(value.toFixed(2))}`;
}

const ALL = { id: "all", name: "全部", full: "全部规格行情总览" };
const NAV_CATEGORIES = [ALL, ...CATEGORIES];

function skuSidebar(skus, current, category) {
  const active = selected => selected ? 'aria-current="page" ' : "";
  function link(s) {
    const name = s.name.replace(/^(?:ChatGPT|OpenAI|Google|Anthropic) (?!\/)/, "")
      .replace("短效 ChatGPT Plus", "Plus 短效");
    return `<a class="sib-pill" ${active(s === current)}href="/sku/${esc(s.sku)}/" title="${esc(s.name)}">
      <span class="sib-name">${esc(name)}</span><span class="sib-p">${compactPrice(s.lowest_price)}</span>
    </a>`;
  }

  function section(cat) {
    const items = skus.filter(s => s.category === cat.id && (s.in_stock_shops > 0 || s === current));
    const remaining = new Map(items.map(s => [s.sku, s]));
    const groups = (SKU_GROUPS[cat.id] || []).map(([label, ids]) => {
      const entries = ids.map(id => remaining.get(id)).filter(Boolean);
      if (!entries.length) return "";
      for (const item of entries) remaining.delete(item.sku);
      return `<div class="sib-group">${esc(label)}</div>${entries.map(link).join("")}`;
    });
    const stockout = current?.category === cat.id && current.in_stock_shops === 0;
    return `<section data-sku-category="${cat.id}"${stockout ? " data-stockout" : ""}>
      <a class="sib-category" ${active(category === cat)}href="/c/${cat.id}/">
        ${productIcon(cat.id)}${esc(cat.full)}${icon("down")}
      </a>
      ${groups.join("")}
      ${[...remaining.values()].map(link).join("")}
      ${items.length ? "" : '<span class="sib-empty">暂无有货规格</span>'}
    </section>`;
  }

  return `<aside class="sku-sidebar" aria-label="全站类目与规格">
    <div class="sku-sidebar-head">
      <strong>类目与规格</strong>
      <a ${active(category === ALL)}href="/c/all/">全部规格行情总览</a>
    </div>
    <nav class="sibling-bar" aria-label="全站规格切换">${CATEGORIES.map(section).join("")}</nav>
  </aside>`;
}

const PLATFORM_NAMES = { ldxp: "链动小铺", acgfaka: "异次元发卡", dujiaoka: "独角数卡" };

function renderOffer(o, entry, shopMap) {
  const shop = shopMap.get(o.source_shop_id);
  const platform = o.platform || shop?.platform;
  const sales = shop?.sell_count > 0 ? `销量 ${fmtCount(shop.sell_count)}` : esc(PLATFORM_NAMES[platform] || platform);
  const stock = !o.in_stock ? "缺货" : o.stock_count > 0 ? `库存 ${esc(o.stock_count)}` : "有货";
  const fee = o.fee_unknown ? "费率待核实" : o.buyer_pays_fee ? `+ ${esc(o.fee_rate)}%` : "· 免通道费";
  const extra = entry?.variants?.length;
  const tags = o.tags;
  return `<tr data-shop="${esc(o.shop_id)}" data-instock="${Number(o.in_stock)}" data-tags="${esc(tags.join("|"))}" data-text="${esc(o.shop_name + " " + o.title)}"${entry ? "" : " hidden"}>
    <td class="rank">${entry?.rank ?? ""}</td>
    <td class="merchant"><strong title="${esc(o.shop_name)}">${esc(o.shop_name)}</strong><small>${sales}</small></td>
    <td class="goods"><div class="goods-title" title="${esc(o.title)}">${esc(o.title)}</div>
      <div class="tag-list">${tags.map(t => `<span class="${tagClass(t)}">${esc(t)}</span>`).join("")}
        ${tags.some(t => /质保|仅保/.test(t)) ? "" : '<span class="tag">质保未标注</span>'}
        ${extra ? `<button type="button" class="shop-toggle" aria-expanded="false">${variantLabel(extra)}</button>` : ""}
      </div>
    </td>
    <td class="stock">${stock}<small>${shop?.last_success_at ? "历史报价" : "本轮更新"}</small></td>
    <td class="cost"><strong>¥${o.final_price.toFixed(2)}</strong>
      <small>标价 ${compactPrice(o.list_price)} <span>${fee}</span></small>
    </td>
    <td class="buy">${o.in_stock ? `<a class="btn-soft" ${external(o)}>查看商品 ↗</a>` : "缺货"}</td>
  </tr>`;
}

function offersTable(offers, shopMap, detail) {
  return `<table class="offers" aria-label="${detail ? "全部报价" : "现货低价店铺"}">
    <thead><tr><th>#</th><th>店铺</th><th>商品</th><th>库存</th><th>到手价</th><th>操作</th></tr></thead>
    <tbody${detail ? ' id="offer-table-body"' : ""}>
      ${offers.map((o, i) => renderOffer(o, detail ? detail.rows.get(o) : { rank: i + 1 }, shopMap)).join("")}
    </tbody>
  </table>`;
}

function renderSkuRow(s, shopMap) {
  // The scraper orders offers by stock, then final price. Keep each shop's first available offer.
  const shops = new Set();
  const top = [];
  for (const o of s.offers) {
    if (!o.in_stock || shops.has(o.shop_id)) continue;
    shops.add(o.shop_id);
    top.push(o);
    if (top.length === 3) break;
  }
  const names = new Set(s.offers.map(o => o.shop_name));
  const id = esc(s.sku);
  const price = value => value == null ? "—" : `¥${value.toFixed(2)}`;
  return `<tbody data-cat="${esc(s.category)}" data-price="${s.lowest_price ?? "Infinity"}"
    data-save="${s.save_percent ?? 0}" data-shops="${s.in_stock_shops}"
    data-spec="${esc(s.name + " " + s.category_name)}" data-stores="${esc([...names].join(" "))}">
    <tr class="summary${top.length ? " expandable" : ""}">
      <td class="product"><div>${productIcon(s.category)}
        <div><strong title="${esc(s.desc)}">${esc(s.name)}</strong>
          <small title="${esc(s.lowest_shop)}">${icon("shop")}${esc(s.lowest_shop || (s.pending ? "等待首次采集" : "暂无现货"))}</small>
        </div></div>
      </td>
      <td class="low"><strong>${s.pending ? "—" : fmtPriceSplit(s.lowest_price)}</strong>${s.save_percent > 0 ? `<span class="save-pill">省 ${s.save_percent}%</span>` : ""}${trend(s, 7)}</td>
      <td class="average">${price(s.avg_price)}</td>
      <td class="official">${price(s.official_cny)}</td>
      <td class="availability"><span class="${top.length ? "stock" : ""}">${s.in_stock_shops}</span> / ${s.total_shops} 家</td>
      <td class="actions">
        ${top.length ? `<button type="button" aria-expanded="false" aria-controls="deals-${id}" aria-description="${esc(s.name)}"><span>展开低价</span>${icon("down")}</button>` : ""}
        <a href="/sku/${id}/">全部 ${s.total_shops} 家 →</a>
      </td>
    </tr>
    ${top.length ? `<tr class="drawer"><td colspan="6">
      <div class="reveal" id="deals-${id}" inert><div>
        <div class="deals">${offersTable(top, shopMap)}</div>
      </div></div>
    </td></tr>` : ""}
  </tbody>`;
}

function workbench(skus, shopMap, all = false) {
  return `<section class="offer-panel market" aria-label="订阅比价工作台">
    <div class="toolbar">
      ${all ? `<div class="chip-list" aria-label="筛选品类">
        ${NAV_CATEGORIES.map(c => `<button type="button" data-cat-tab="${c.id}" aria-pressed="${c.id === "all"}">${esc(c.name)}</button>`).join("")}
      </div>` : `<strong>全部规格 · ${skus.length}</strong>`}
      <div class="controls">
        <label class="field">${icon("search")}<input id="home-kw" type="search" placeholder="搜索规格、店名…" aria-label="搜索规格或店名" /></label>
        <label class="field sort">${icon("sort")}<select id="home-sort" aria-label="排序方式">
          <option value="default">默认排序</option>
          <option value="price-asc">最低价优先</option>
          <option value="save-desc">省钱比例</option>
          <option value="shops-desc">有货店数</option>
        </select>${icon("down")}</label>
      </div>
    </div>
    ${all ? highlights(skus) : ""}
    <table id="market-table" aria-label="订阅规格与价格">
      <thead><tr><th>订阅规格 / 最低价店铺</th><th>最低到手价 <span>含费 · 近 7 天</span></th><th>市场均价</th><th>官方参考价</th><th>有货店铺</th><th>快速比价</th></tr></thead>
      ${skus.map(s => renderSkuRow(s, shopMap)).join("")}
    </table>
    <div class="empty" hidden>未找到匹配的规格 <button type="button">清空筛选</button></div>
  </section>`;
}

function quoteWorkbench(skus, skuData, shopMap, sponsors, home = false) {
  const prices = skuData.offers.filter(o => o.in_stock).map(o => o.final_price);
  const view = selectOffers(skuData.offers, { stockOnly: prices.length > 0 });
  const topSlot = placements(sponsors.sku_top_slots, skuData.sku);
  const tagCounts = new Map();
  for (const offer of skuData.offers) {
    for (const tag of offer.tags) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
  const tags = [...tagCounts].sort((a, b) => b[1] - a[1]);
  const limit = 9;
  return `
    <div class="sku-layout">
      ${skuSidebar(skus, skuData)}
      <div class="sku-main">
        <header class="sku-heading">
          <h1 title="${esc(skuData.desc)}">${esc(skuData.name)}</h1>
          <div class="detail-trend">近 14 天最低价 ${trend(skuData, 14)}</div>
        </header>
        <dl class="kpi-row">
          <div><dt>最低到手价</dt><dd>${prices.length ? `¥${prices[0].toFixed(2)}` : "暂无现货"}</dd></div>
          <div><dt>中位价</dt><dd>${compactPrice(calcMedian(prices))}</dd></div>
          <div><dt>最高价</dt><dd>${compactPrice(prices.length ? Math.max(...prices) : null)}</dd></div>
          <div><dt>有货店铺</dt><dd>${skuData.in_stock_shops} <small>/ ${skuData.total_shops} 家</small></dd></div>
          <div><dt>官方参考价</dt><dd>${compactPrice(skuData.official_cny)}${skuData.save_percent > 0 ? `<span class="save-pill">省 ${skuData.save_percent}%</span>` : ""}</dd></div>
        </dl>
        ${home ? placements(sponsors.homepage_slots) : topSlot}
        <section class="offer-panel">
          <div class="offer-toolbar">
            <div aria-live="polite">共 <strong id="offer-match-count">${view.count}</strong> 条 · <strong id="offer-visible-count">${view.shopCount}</strong> 家店铺报价</div>
            <div class="controls">
              <label class="instock"><input id="filter-instock" type="checkbox" ${prices.length ? "checked" : ""} />仅看有货</label>
              <label class="instock"><input id="filter-merge" type="checkbox" checked />同店合并</label>
              <label class="field">${icon("search")}<input id="filter-kw" type="search" aria-label="筛选店铺或关键词" placeholder="搜索店铺、商品…" /></label>
            </div>
            <div class="chip-list" role="group" aria-label="按属性筛选，可多选，数字为全部报价中的命中条数">
              <button aria-pressed="true" type="button" data-tag-filter="ALL">全部</button>
              ${tags.map(([tag, count], i) => `<button aria-pressed="false" type="button" data-tag-filter="${esc(tag)}"${i >= limit ? " data-extra hidden" : ""}>${esc(tag)} <span>${count}</span></button>`).join("")}
              ${tags.length > limit ? `<button type="button" aria-expanded="false" id="more-tags">更多 ${tags.length - limit} 个</button>` : ""}
            </div>
          </div>
          ${topSlot ? "" : `<div class="slot-invite">
            <span>📌 置顶位虚位以待<span> · 优质源头店 / 品牌置顶合作</span></span>
            <a href="/submit/">自助投放 / 合作 ↗</a>
          </div>`}
          ${offersTable(skuData.offers, shopMap, view)}
          <div class="empty" hidden>${skuData.pending ? "首次采集后将显示店铺报价。" : skuData.offers.length ? "暂无匹配报价" : "暂无店铺报价"} <button type="button" ${skuData.offers.length ? "" : "hidden"}>清空筛选</button></div>
        </section>
      </div>
    </div>
  `;
}

async function writeHtml(relPath, html) {
  const full = path.join(DIST_DIR, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, html, "utf8");
}

async function copyDir(src, dst) {
  await fs.mkdir(dst, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const e of entries) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) await copyDir(s, d);
    else await fs.copyFile(s, d);
  }
}

async function main() {
  const indexData = JSON.parse(
    await fs.readFile(path.join(DATA_DIR, "api", "v1", "index.json"), "utf8")
  );
  const shopsData = JSON.parse(
    await fs.readFile(path.join(DATA_DIR, "api", "v1", "shops.json"), "utf8")
  );
  const config = async name => JSON.parse(await fs.readFile(path.join(ROOT, "config", name + ".json"), "utf8"));
  const campaigns = new Map((await config("shops")).map(shop => [shop.id, shop]));
  const rules = await config("skus");
  const sponsors = await config("sponsors");
  const relays = await config("relays");
  const history = await loadHistory(path.join(DATA_DIR, "history.json"), indexData);
  shopsData.shops = shopsData.shops.map(s => outbound(s, campaigns.get(s.id)));
  const shopMap = new Map(shopsData.shops.map((s) => [s.id, s]));
  const attempted = indexData.stats.shops_attempted ?? indexData.stats.shops_configured;

  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(DIST_DIR, { recursive: true });

  await copyDir(path.join(ROOT, "src", "assets"), path.join(DIST_DIR, "assets"));
  const cssRaw = await fs.readFile(path.join(ROOT, "src", "assets", "styles.css"), "utf8");
  const jsRaw = await fs.readFile(path.join(ROOT, "src", "assets", "app.js"), "utf8");
  const offerJs = await fs.readFile(path.join(ROOT, "src", "assets", "offer-view.js"), "utf8");
  ASSET_VER = crypto.createHash("sha256").update(cssRaw + jsRaw + offerJs).digest("hex").slice(0, 8);

  await copyDir(path.join(DATA_DIR, "api"), path.join(DIST_DIR, "api"));
  const sitemapUrls = ["/", "/shops/", "/status/", "/about/"];
  // Newly configured SKUs may not yet exist in the last successful snapshot.
  const summaries = new Set(indexData.skus.map(s => s.sku));
  const skus = await Promise.all(rules.map(async rule => {
    const sku = rule.sku;
    const data = summaries.has(sku)
      ? JSON.parse(await fs.readFile(path.join(DATA_DIR, "api", "v1", "sku", sku + ".json"), "utf8"))
      : { sku, category: rule.category, category_name: rule.category_name, lowest_price: null,
          in_stock_shops: 0, total_shops: 0, offers: [], pending: true };
    // Keep original merchant links and status while grouping aliases in the UI.
    const aliases = quoteAliases(data.offers);
    data.offers = data.offers.map(o => ({
      ...outbound(o, campaigns.get(o.shop_id)),
      source_shop_id: o.shop_id,
      shop_id: aliases.get(o.shop_id) ?? o.shop_id,
      tags: [...new Set([...(o.tags || []), ...extractTags(o.title)])],
    }));
    data.in_stock_shops = new Set(data.offers.filter(o => o.in_stock).map(o => o.shop_id)).size;
    data.total_shops = new Set(data.offers.map(o => o.shop_id)).size;
    // The latest API snapshot may supersede the history point for that Beijing date.
    const date = data.generated_at && beijingDay(data.generated_at);
    const points = (history[sku] || []).map(p => p.date === date
      ? { ...p, min: data.lowest_price, avg: data.avg_price, shops: data.in_stock_shops }
      : p);
    return { ...data, name: rule.name, desc: rule.desc, history: points };
  }));
  // Use the same order for the first available SKU, the sidebar and the overview.
  const order = new Map(Object.values(SKU_GROUPS).flatMap(groups => groups.flatMap(([, ids]) => ids))
    .map((id, i) => [id, i]));
  skus.sort((a,b) => Number(!!a.pending) - Number(!!b.pending) ||
    CATEGORIES.findIndex(c => c.id === a.category) - CATEGORIES.findIndex(c => c.id === b.category) ||
    (order.get(a.sku) ?? order.size) - (order.get(b.sku) ?? order.size));
  indexData.skus = skus;
  const activeSkus = skus.filter((s) => s.in_stock_shops > 0);

  const overviewFooter = `
    <div class="update-note">${icon("clock")} 更新于 ${esc(indexData.generated_cst)}（北京时间）</div>

    <section class="bottom-bento">
      <div class="bento-box">
        <div class="bento-head">
          <h2 class="bento-title">口碑热销店铺 Top 6</h2>
          <a class="bento-more" href="/shops/">查看全部 ${shopsData.shops.length} 家 →</a>
        </div>
        <div class="shop-mini-grid">
          ${shopsData.shops
            .slice(0, 6)
            .map(
              (s) => `<a class="shop-mini" ${external(s)}>
                <span class="shop-mini-name">${esc(s.name)}</span>
                <span class="shop-mini-meta">销量 ${fmtCount(s.sell_count)}</span>
              </a>`
            )
            .join("")}
        </div>
      </div>
      <div class="bento-box" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
        <div>
          <div class="bento-head">
            <h2 class="bento-title">公开采集健康度</h2>
            <a class="bento-more" href="/status/">监控明细 →</a>
          </div>
          <p style="margin:0;font-size:13px;color:var(--text-muted)">
            最近一轮共巡检 <strong>${attempted}</strong> 家店铺，成功率 <strong style="color:var(--teal)">${indexData.stats.success_rate}%</strong>，采集耗时 <strong>${(indexData.duration_ms / 1000).toFixed(1)}s</strong>。
          </p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <a class="btn-soft" href="/guides/">新手避坑指南</a>
          <a class="btn-soft" href="/llms.txt">AI 索引 (llms.txt)</a>
          <a class="btn-soft" href="/api/v1/index.json">开放 JSON API</a>
        </div>
      </div>
    </section>
  `;

  await writeHtml(
    "index.html",
    layout({
      title: "实时 AI 订阅与卡网比价",
      description: `聚合 ${shopsData.shops.length} 家发卡网公开报价，覆盖 ChatGPT、Gemini、Claude、Grok 等 ${indexData.skus.length} 种规格，自动含手续费实时比价。`,
      canonical: "/",
      activeNav: "home",
      meta: indexData,
      body: activeSkus.length
        ? quoteWorkbench(skus, activeSkus[0], shopMap, sponsors, true)
        : `<div class="sku-layout">${skuSidebar(skus)}<div class="sku-main">
            <h1>暂无有货规格</h1><a href="/status/">查看采集状态 →</a>
          </div></div>`,
      jsonLd: [
        { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: SITE_URL + "/" },
        {
          "@context": "https://schema.org", "@type": "ItemList", name: "有货规格",
          itemListElement: activeSkus.map((s, i) => ({
            "@type": "ListItem", position: i + 1, name: s.name, url: `${SITE_URL}/sku/${s.sku}/`,
          })),
        },
      ],
    })
  );

  // 2. 分类专页 /c/<cat>/index.html（保留独立 SEO 入口，仅展示有现货规格）
  for (const cat of NAV_CATEGORIES) {
    const all = cat === ALL;
    const title = all ? cat.full : `${cat.full} 实时比价`;
    sitemapUrls.push(`/c/${cat.id}/`);
    const catSkus = all ? activeSkus : activeSkus.filter((s) => s.category === cat.id);
    const catBody = `
      <div class="sku-layout">
        ${skuSidebar(skus, null, cat)}
        <div class="sku-main">
          <header class="sku-heading">
            <h1>${esc(title)}</h1>
            <span>展开查看各规格最低的 3 家现货报价</span>
          </header>
          ${workbench(catSkus, shopMap, all)}
          ${all ? overviewFooter : ""}
        </div>
      </div>
    `;
    await writeHtml(
      `c/${cat.id}/index.html`,
      layout({
        title,
        description: `${cat.full} 卡网实时比价，共 ${catSkus.length} 种规格。`,
        canonical: `/c/${cat.id}/`,
        activeNav: "home",
        meta: indexData,
        body: catBody,
      })
    );
  }

  // 3. 单品比价详情页
  for (const skuData of skus) {
    sitemapUrls.push(`/sku/${skuData.sku}/`);
    await writeHtml(
      `sku/${skuData.sku}/index.html`,
      layout({
        title: `${skuData.name} ${skuData.lowest_price != null ? `低至 ¥${skuData.lowest_price}` : skuData.pending ? "待采集" : "暂无现货"}`,
        description: `${skuData.name} 实时卡网比价，${skuData.in_stock_shops} 家有货，最低含手续费到手价 ${skuData.lowest_price != null ? `¥${skuData.lowest_price}` : "暂无"}。`,
        canonical: `/sku/${skuData.sku}/`,
        activeNav: skuData.category,
        meta: indexData,
        body: quoteWorkbench(skus, skuData, shopMap, sponsors),
      })
    );
  }

  // 4. 店铺库 /shops/index.html
  const shopsBody = `
    <div class="hero-banner">
      <div>
        <h1>已收录发卡店铺库 (${shopsData.shops.length} 家)</h1>
        <p>按店铺历史累计销量排序，公开展示平台归属、保证金、支付通道费率与现货商品数。</p>
      </div>
      <a class="btn-soft" href="/submit/">申请收录 →</a>
    </div>
    <section class="offer-panel">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>排名</th>
              <th>店铺名称</th>
              <th>平台</th>
              <th style="text-align:right">累计销量</th>
              <th style="text-align:right">通道费率</th>
              <th style="text-align:right">有货 / 总商品</th>
              <th style="text-align:right">访问</th>
            </tr>
          </thead>
          <tbody>
            ${shopsData.shops
              .map(
                (s, i) => `<tr>
                  <td><span class="rank-badge${i < 3 ? " top" : ""}">${String(i + 1).padStart(2, "0")}</span></td>
                  <td>
                    <div style="font-weight:700">${esc(s.name)}</div>
                    ${s.province ? `<div style="font-size:11.5px;color:var(--text-faint)">${esc(s.province)} · 保证金 ¥${s.deposit_money}</div>` : ""}
                  </td>
                  <td><span class="tag">${esc(s.platform.toUpperCase())}</span></td>
                  <td class="mono" style="text-align:right;font-weight:700">${fmtCount(s.sell_count)}</td>
                  <td class="mono" style="text-align:right;color:var(--text-muted)">${s.fee_unknown ? "待核实" : s.buyer_pays_fee ? `买家 ${s.fee_rate}%` : "0%"}</td>
                  <td class="mono" style="text-align:right"><span><strong>${s.in_stock_count}</strong> / ${s.item_count}</span></td>
                  <td style="text-align:right"><a class="btn-soft" ${external(s)}>进店 ↗</a></td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
  await writeHtml(
    "shops/index.html",
    layout({
      title: `店铺库 (${shopsData.shops.length} 家)`,
      description: `已收录 ${shopsData.shops.length} 家 AI 订阅发卡店铺。`,
      canonical: "/shops/",
      activeNav: "shops",
      meta: indexData,
      body: shopsBody,
    })
  );

  // 5. 采集监控 /status/index.html
  const freshShops = shopsData.shops.filter(s => !s.last_success_at);
  const avgLatency =
    freshShops.length > 0
      ? Math.round(freshShops.reduce((s, x) => s + (x.latency_ms || 0), 0) / freshShops.length)
      : 0;
  const statusBody = `
    <div class="hero-banner">
      <div>
        <h1>公开采集健康度监控</h1>
        <p>实时公开每轮自动巡检成功率与各店铺接口响应延迟。</p>
      </div>
    </div>
    <section class="spotlight-grid">
      <div class="spotlight-card"><span class="spot-cat">本轮成功率</span><span class="spot-price" style="color:var(--teal)">${indexData.stats.success_rate}%</span><span class="spot-shop">${indexData.stats.shops_ok}/${attempted} 正常</span></div>
      <div class="spotlight-card"><span class="spot-cat">平均单店耗时</span><span class="spot-price">${avgLatency}ms</span><span class="spot-shop">串行限速零干扰</span></div>
      <div class="spotlight-card"><span class="spot-cat">本轮采集耗时</span><span class="spot-price">${(indexData.duration_ms / 1000).toFixed(1)}s</span><span class="spot-shop">最近：${esc(indexData.generated_cst)}</span></div>
      <div class="spotlight-card"><span class="spot-cat">覆盖货架商品</span><span class="spot-price">${indexData.stats.raw_items}</span><span class="spot-shop">归类 ${indexData.stats.matched_items} 条</span></div>
    </section>
    <section class="offer-panel">
      <div class="table-wrap">
        <table>
          <thead><tr><th>店铺</th><th>平台</th><th>状态</th><th style="text-align:right">商品数</th><th style="text-align:right">响应耗时</th></tr></thead>
          <tbody>
            ${shopsData.shops
              .map(
                (s) => `<tr>
                  <td style="font-weight:600">${esc(s.name)}</td>
                  <td><span class="tag">${esc(s.platform.toUpperCase())}</span></td>
                  <td><span style="color:var(--teal);font-weight:600">● ${s.status === "fallback" ? "失败，沿用历史" : s.status === "skipped" ? "本轮未采集" : "正常"}</span></td>
                  <td class="mono" style="text-align:right">${s.item_count} 件 (${s.in_stock_count} 有货)</td>
                  <td class="mono" style="text-align:right;color:var(--text-muted)">${s.last_success_at ? "—" : s.latency_ms + " ms"}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
  await writeHtml(
    "status/index.html",
    layout({
      title: "采集监控",
      description: `最近一轮自动化采集成功率 ${indexData.stats.success_rate}%。`,
      canonical: "/status/",
      activeNav: "status",
      meta: indexData,
      body: statusBody,
    })
  );

  const pages = [...infoPages, relayPage(relays, sponsors.relay_slots), ...guidePages(SITE_URL)];
  for (const page of pages) {
    sitemapUrls.push(page.url);
    const body = page.html ?? `<div class="hero-banner"><div><h1>${esc(page.name)}</h1>
      <p>${esc(page.sub)}</p></div><a class="btn-soft" href="/">← 返回行情</a></div>
      <article class="offer-panel prose">${page.body}</article>`;
    await writeHtml(page.url.slice(1) + "index.html", layout({
      title: page.name, description: page.sub, canonical: page.url,
      activeNav: page.url.split("/")[1], meta: indexData, body, jsonLd: page.jsonLd,
    }));
  }
  const llms = await fs.readFile(path.join(DATA_DIR, "llms.txt"), "utf8");
  await fs.writeFile(path.join(DIST_DIR, "llms.txt"), llms + "\n## 站内导航\n" +
    pages.map(p => `- [${p.name}](${SITE_URL}${p.url})：${p.sub}`).join("\n") + "\n");

  // 7. 关于与声明 /about/index.html
  const aboutBody = `
    <div class="hero-banner">
      <div><h1>关于 ${SITE_NAME} (wuxian66.com)</h1><p>客观、透明的 AI 会员订阅公开货架行情聚合工具。</p></div>
    </div>
    <section class="offer-panel">
      <div class="prose">
        <h2>价格计算口径</h2>
        <div class="callout"><strong>真实到手价 = 店内标价 × (1 + 买家承担的最低人民币支付手续费率)</strong></div>
        <p><a href="/disclosure/">商业披露与排序原则</a> · 同规格自然报价严格按「有货优先、到手价由低到高」排序，商业合作绝不干预自然顺位。</p>
        <h2>开放数据</h2>
        <ul>
          <li>AI 搜索索引：<a href="/llms.txt" style="color:var(--brand)">/llms.txt</a></li>
          <li>全站汇总 JSON：<a href="/api/v1/index.json" style="color:var(--brand)">/api/v1/index.json</a></li>
          <li>店铺目录 JSON：<a href="/api/v1/shops.json" style="color:var(--brand)">/api/v1/shops.json</a></li>
        </ul>
        <h2>免责声明</h2>
        <p>本站仅做公开货架信息聚合与价格参考，不直接售卖任何账号或充值服务，不介入任何资金交易，亦不对第三方店铺的履约或售后作出担保。</p>
      </div>
    </section>
  `;
  await writeHtml(
    "about/index.html",
    layout({
      title: "关于与免责声明",
      description: "无限比价 (wuxian66.com) 价格口径与免责声明。",
      canonical: "/about/",
      activeNav: "about",
      meta: indexData,
      body: aboutBody,
    })
  );

  // 8. search-index.json, robots.txt, sitemap.xml
  const searchIndex = [
    ...pages.map(({name, sub, url}) => ({name, sub, url, type: url.startsWith("/guides/") ? "攻略" : "页面", price: ""})),
    ...indexData.skus.map((s) => ({
      type: "SKU",
      name: s.name,
      sub: `${s.category_name} · ${s.in_stock_shops} 家有货`,
      price: s.lowest_price != null ? `¥${s.lowest_price}` : s.pending ? "待采集" : "暂无现货",
      url: `/sku/${s.sku}/`,
    })),
    ...shopsData.shops.map((s) => ({
      type: "店铺",
      name: s.name,
      sub: `${s.platform.toUpperCase()} · 销量 ${fmtCount(s.sell_count)}`,
      price: "",
      url: s.url, sponsored: !!s.sponsored,
    })),
  ];
  await fs.writeFile(path.join(DIST_DIR, "search-index.json"), JSON.stringify(searchIndex), "utf8");
  await fs.writeFile(path.join(DIST_DIR, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`, "utf8");
  await fs.writeFile(
    path.join(DIST_DIR, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls
      .map((u) => `  <url><loc>${SITE_URL}${u}</loc><lastmod>${indexData.generated_at.slice(0, 10)}</lastmod></url>`)
      .join("\n")}\n</urlset>\n`,
    "utf8"
  );

  console.log(`[BUILD OK] Rebuilt ${sitemapUrls.length} pages (asset v=${ASSET_VER})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
