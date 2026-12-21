import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const DIST_DIR = path.join(ROOT, "dist");
const SITE_URL = "https://wuxian66.com";
const SITE_NAME = "无限比价";

const ICONS = {
  gpt: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#10a37f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>`,
  gemini: `<svg width="15" height="15" viewBox="0 0 24 24" fill="#4f46e5"><path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2Z"/></svg>`,
  claude: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2.2" stroke-linecap="round"><path d="M12 3v18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4M3 12h18"/></svg>`,
  grok: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 4l16 16M20 4L4 20"/></svg>`,
  other: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
};

const CATEGORIES = [
  { id: "gpt", name: "GPT", full: "ChatGPT / OpenAI" },
  { id: "gemini", name: "Gemini", full: "Google Gemini" },
  { id: "claude", name: "Claude", full: "Anthropic Claude" },
  { id: "grok", name: "Grok", full: "xAI Grok" },
  { id: "other", name: "编程与周边", full: "AI 编程与周边" },
];

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtPriceHtml(p, green = false) {
  if (p == null) return `<span class="muted-num">—</span>`;
  const [intPart, decPart] = Number(p).toFixed(2).split(".");
  return `<span class="price-val${green ? " green" : ""}"><span class="price-cur">¥</span>${intPart}<span class="price-dec">.${decPart}</span></span>`;
}

function fmtCount(n) {
  if (!n) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}千`;
  return String(n);
}

function mtagClass(tag) {
  if (tag.includes("质保30天") || tag.includes("自有号直充")) return "mtag good";
  if (tag.includes("仅保首登") || tag.includes("无质保") || tag.includes("拼车")) return "mtag warn";
  return "mtag";
}

function calcMedian(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Number(((s[mid - 1] + s[mid]) / 2).toFixed(2));
}

let ASSET_VER = "1";

function layout({ title, description, canonical, activeNav, meta, body, jsonLd }) {
  const assetVer = ASSET_VER;
  const ldScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)} - ${SITE_NAME}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${SITE_URL}${canonical}" />
  <meta property="og:title" content="${esc(title)} - ${SITE_NAME}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${SITE_URL}${canonical}" />
  <meta property="og:type" content="website" />
  <link rel="stylesheet" href="/assets/styles.css?v=${assetVer}" />
  ${ldScript}
</head>
<body>
  <header class="site-header">
    <div class="header-top">
      <a class="brand" href="/">
        <span class="brand-mark">∞</span>
        <span>${SITE_NAME}</span>
        <span class="brand-domain">wuxian66.com</span>
      </a>
      <div class="header-right">
        <a class="status-inline" href="/status/" title="查看采集状态与响应延迟">
          <span class="status-dot"></span>
          <span>${meta.stats.shops_ok} 家店铺 · ${esc(meta.generated_cst.slice(5))} 更新</span>
        </a>
        <button id="search-open" class="search-trigger" type="button">
          <span>搜索规格或店铺…</span>
          <span class="kbd">⌘K</span>
        </button>
        <button id="theme-toggle" class="icon-btn" type="button" title="切换亮色/暗色模式">◐</button>
      </div>
    </div>
    <nav class="sub-nav-wrap" aria-label="主导航">
      <a class="nav-tab${activeNav === "home" ? " active" : ""}" href="/">全部</a>
      ${CATEGORIES.map(
        (c) =>
          `<a class="nav-tab${activeNav === `cat-${c.id}` ? " active" : ""}" href="/c/${c.id}/">${ICONS[c.id]}<span>${esc(c.name)}</span></a>`
      ).join("")}
      <span class="nav-sep"></span>
      <a class="nav-tab${activeNav === "shops" ? " active" : ""}" href="/shops/">全部店铺</a>
      <a class="nav-tab${activeNav === "status" ? " active" : ""}" href="/status/">采集状态</a>
      <a class="nav-tab${activeNav === "guides" ? " active" : ""}" href="/guides/">选购指南</a>
      <a class="nav-tab${activeNav === "about" ? " active" : ""}" href="/about/">关于与声明</a>
    </nav>
  </header>

  <main class="page-wrap">
    ${body}
  </main>

  <footer class="site-footer">
    <div class="footer-inner">
      <div>
        <strong>${SITE_NAME} (wuxian66.com)</strong> · 客观比价，统一按「店内标价 + 最低人民币支付手续费」排序，商业合作绝不干预自然排名。
      </div>
      <div class="footer-links">
        <a href="/shops/">全部店铺</a>
        <a href="/status/">采集状态</a>
        <a href="/guides/">选购指南</a>
        <a href="/about/">免责声明</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/api/v1/index.json">JSON API</a>
      </div>
    </div>
  </footer>

  <div id="search-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="站内搜索">
    <div class="modal-box">
      <input id="search-input" class="modal-input" type="search" placeholder="输入关键词搜索 SKU（如 Plus 直充、Pro 200、Gemini）或店铺…" autocomplete="off" />
      <div id="search-results" class="modal-results"></div>
    </div>
  </div>

  <script src="/assets/app.js?v=${assetVer}" defer></script>
</body>
</html>`;
}

function renderCompactSkuRow(s) {
  const saveHtml =
    s.save_percent && s.save_percent > 0
      ? `<span class="save-text">省${s.save_percent}%</span>`
      : `<span class="muted-num">—</span>`;
  const stockHtml =
    s.in_stock_shops > 0
      ? `<span class="muted-num"><strong style="color:var(--text)">${s.in_stock_shops}</strong>/${s.total_shops}</span>`
      : `<span class="muted-num">0/${s.total_shops}</span>`;

  return `<tr class="clickable-row" onclick="location.href='/sku/${esc(s.sku)}/'">
    <td style="font-weight:500">
      <a href="/sku/${esc(s.sku)}/">${esc(s.name)}</a>
    </td>
    <td class="td-right">${fmtPriceHtml(s.lowest_price, false)}</td>
    <td class="td-right muted-num">${s.avg_price != null ? `¥${Math.round(s.avg_price)}` : "—"}</td>
    <td class="td-right">${saveHtml}</td>
    <td class="td-right">${stockHtml}</td>
    <td class="shop-cell">${s.lowest_shop ? esc(s.lowest_shop) : "—"}</td>
  </tr>`;
}

function renderCategoryPanel(cat, skus, showMoreLink = true) {
  if (!skus.length) return "";
  return `<section class="panel">
    <div class="panel-head">
      <h2 class="panel-title">${ICONS[cat.id]} <span>${esc(cat.name)}</span> <span class="panel-count">${skus.length}</span></h2>
      ${showMoreLink ? `<a class="panel-more" href="/c/${cat.id}/">全部 ${skus.length} 个 →</a>` : ""}
    </div>
    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th>商品</th>
            <th class="th-right">最低到手价</th>
            <th class="th-right">均价</th>
            <th class="th-right">比官方</th>
            <th class="th-right">有货/店铺</th>
            <th>最低价店铺</th>
          </tr>
        </thead>
        <tbody>
          ${skus.map(renderCompactSkuRow).join("")}
        </tbody>
      </table>
    </div>
  </section>`;
}

function renderLeftSkuNav(cat, catSkus, activeSku = null) {
  return `<aside class="sku-nav">
    <div class="sku-nav-label">${esc(cat.name)} 规格</div>
    <a class="sku-nav-item${activeSku === null ? " active" : ""}" href="/c/${cat.id}/">
      <span>全部规格</span>
      <span class="sku-nav-price">${catSkus.length}</span>
    </a>
    ${catSkus
      .map(
        (s) => `<a class="sku-nav-item${activeSku === s.sku ? " active" : ""}" href="/sku/${esc(s.sku)}/">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.name.replace(/^ChatGPT |^OpenAI |^Google |^Anthropic /, ""))}</span>
          <span class="sku-nav-price">${s.lowest_price != null ? `¥${Math.round(s.lowest_price)}` : "—"}</span>
        </a>`
      )
      .join("")}
  </aside>`;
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
  const shopMap = new Map(shopsData.shops.map((s) => [s.id, s]));

  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(DIST_DIR, { recursive: true });

  await copyDir(path.join(ROOT, "src", "assets"), path.join(DIST_DIR, "assets"));
  const cssRaw = await fs.readFile(path.join(ROOT, "src", "assets", "styles.css"), "utf8");
  const jsRaw = await fs.readFile(path.join(ROOT, "src", "assets", "app.js"), "utf8");
  ASSET_VER = crypto.createHash("sha256").update(cssRaw + jsRaw).digest("hex").slice(0, 8);
  await copyDir(path.join(DATA_DIR, "api"), path.join(DIST_DIR, "api"));
  await fs.copyFile(path.join(DATA_DIR, "llms.txt"), path.join(DIST_DIR, "llms.txt"));

  const sitemapUrls = ["/", "/shops/", "/status/", "/guides/", "/about/"];

  // 右侧栏数据：高性价比榜（低价 vs 均价） & 头部热销店铺
  const bestDeals = indexData.skus
    .filter((s) => s.lowest_price != null && s.avg_price != null && s.avg_price > s.lowest_price)
    .sort((a, b) => (b.avg_price - b.lowest_price) / b.avg_price - (a.avg_price - a.lowest_price) / a.avg_price)
    .slice(0, 7);

  const topShops = shopsData.shops.slice(0, 7);

  // 1. 首页 index.html（左表右行情栏，首屏直出比价表）
  const homeBody = `
    <h1 class="page-h1">AI 会员订阅卡网比价</h1>
    <div class="home-grid">
      <div>
        ${CATEGORIES.map((cat) =>
          renderCategoryPanel(
            cat,
            indexData.skus.filter((s) => s.category === cat.id),
            true
          )
        ).join("")}
      </div>

      <aside>
        <div class="rail-section">
          <div class="rail-head">
            <span class="rail-title">低价源头 · 价差精选</span>
            <a class="rail-link" href="/c/gpt/">全部 →</a>
          </div>
          ${bestDeals
            .map(
              (s) => `<a class="rail-item" href="/sku/${esc(s.sku)}/">
                <span class="rail-name">${esc(s.name.replace(/^ChatGPT |^OpenAI /, ""))}</span>
                <span class="rail-meta">均 ${Math.round(s.avg_price)} → <strong>¥${s.lowest_price}</strong></span>
              </a>`
            )
            .join("")}
        </div>

        <div class="rail-section">
          <div class="rail-head">
            <span class="rail-title">热销店铺排行</span>
            <a class="rail-link" href="/shops/">${shopsData.shops.length} 家 →</a>
          </div>
          ${topShops
            .map(
              (s) => `<a class="rail-item" href="${esc(s.url)}" target="_blank" rel="nofollow noopener noreferrer">
                <span class="rail-name">${esc(s.name)}</span>
                <span class="rail-meta">销量 ${fmtCount(s.sell_count)}</span>
              </a>`
            )
            .join("")}
        </div>

        <div class="rail-summary">
          <div>在售 <strong>${indexData.stats.raw_items}</strong> 件 · <a href="/shops/" style="text-decoration:underline">${indexData.stats.shops_ok} 家店</a> · 成功率 <strong>${indexData.stats.success_rate}%</strong></div>
          <div style="margin-top:4px;color:var(--text-faint)">所有价格均含最低人民币支付手续费，有货优先排序。</div>
        </div>
      </aside>
    </div>
  `;

  await writeHtml(
    "index.html",
    layout({
      title: "ChatGPT / Gemini / Claude / Grok 卡网比价",
      description: `聚合 ${indexData.stats.shops_ok} 家发卡网公开货架报价，覆盖 ChatGPT Plus/Pro/Team、Gemini、Claude、Grok 等 ${indexData.skus.length} 种规格，按含手续费真实到手价实时比价。`,
      canonical: "/",
      activeNav: "home",
      meta: indexData,
      body: homeBody,
    })
  );

  // 2. 分类页 /c/<cat>/index.html
  for (const cat of CATEGORIES) {
    sitemapUrls.push(`/c/${cat.id}/`);
    const catSkus = indexData.skus.filter((s) => s.category === cat.id);
    const catBody = `
      <div class="catalog-grid">
        ${renderLeftSkuNav(cat, catSkus, null)}
        <div>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
            ${ICONS[cat.id]}
            <div>
              <h1 style="margin:0;font-size:20px;font-weight:700">${esc(cat.full)} 卡网比价</h1>
              <div style="font-size:12.5px;color:var(--text-faint)">${catSkus.length} 种规格 · 按含手续费真实到手价排序</div>
            </div>
          </div>
          ${renderCategoryPanel(cat, catSkus, false)}
        </div>
      </div>
    `;
    await writeHtml(
      `c/${cat.id}/index.html`,
      layout({
        title: `${cat.full} 卡网比价`,
        description: `${cat.full} 实时卡网比价，共 ${catSkus.length} 种规格。`,
        canonical: `/c/${cat.id}/`,
        activeNav: `cat-${cat.id}`,
        meta: indexData,
        body: catBody,
      })
    );
  }

  // 3. 单品比价详情页 /sku/<sku>/index.html（左侧保留同类规格目录 + 右侧紧凑指标条 + 筛选芯片 + 清爽报价表）
  for (const skuSummary of indexData.skus) {
    sitemapUrls.push(`/sku/${skuSummary.sku}/`);
    const skuData = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, "api", "v1", "sku", `${skuSummary.sku}.json`), "utf8")
    );
    const cat = CATEGORIES.find((c) => c.id === skuData.category) || CATEGORIES[0];
    const catSkus = indexData.skus.filter((s) => s.category === skuData.category);
    const inStockPrices = skuData.offers.filter((o) => o.in_stock).map((o) => o.final_price);
    const medianPrice = calcMedian(inStockPrices);
    const maxPrice = inStockPrices.length ? Math.max(...inStockPrices) : null;

    // 统计各标签数量
    const tagCounts = new Map();
    for (const o of skuData.offers) {
      for (const t of o.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }

    const offerRows = skuData.offers
      .map((o, idx) => {
        const shopInfo = shopMap.get(o.shop_id);
        const sellSub =
          shopInfo && shopInfo.sell_count > 0
            ? `<div style="font-size:11.5px;color:var(--text-faint)">销量 ${fmtCount(shopInfo.sell_count)}</div>`
            : "";
        const tagsHtml = (o.tags || [])
          .map((t) => `<span class="${mtagClass(t)}">${esc(t)}</span>`)
          .join("");

        return `<tr data-instock="${o.in_stock ? "1" : "0"}" data-tags="${esc((o.tags || []).join("|"))}" data-text="${esc(o.shop_name + " " + o.title)}">
          <td class="muted-num" style="width:36px">${idx + 1}</td>
          <td style="min-width:130px">
            <div style="font-weight:600;color:var(--text)">${esc(o.shop_name)}</div>
            ${sellSub}
          </td>
          <td style="max-width:410px">
            <div style="color:var(--text-secondary)">${esc(o.title)}</div>
            ${tagsHtml ? `<div class="micro-tags">${tagsHtml}</div>` : ""}
          </td>
          <td>
            <div class="${o.in_stock ? "stock-dot-in" : "stock-dot-out"}">● ${esc(o.stock_label)}</div>
          </td>
          <td class="td-right">
            <div>${fmtPriceHtml(o.final_price, o.in_stock)}</div>
            <div style="font-size:11px;color:var(--text-faint)">${o.buyer_pays_fee ? `含 ${o.fee_rate}% 通道费` : "免手续费"}</div>
          </td>
          <td class="td-right">
            <a class="btn-outline${o.in_stock ? "" : " oos"}" href="${esc(o.url)}" target="_blank" rel="nofollow noopener noreferrer">${o.in_stock ? "查看商品 ↗" : "缺货"}</a>
          </td>
        </tr>`;
      })
      .join("");

    const skuBody = `
      <div class="catalog-grid">
        ${renderLeftSkuNav(cat, catSkus, skuData.sku)}
        <div>
          <div class="sku-header">
            <h1>${esc(skuData.name)}</h1>
            <p class="sku-subtitle">${esc(skuData.desc)}</p>
            <div class="metric-strip">
              <div class="metric-item">
                <span class="metric-label">最低到手价</span>
                <span class="metric-value lg-green">${skuData.lowest_price != null ? `¥${Number(skuData.lowest_price).toFixed(2)}` : "暂无现货"}</span>
              </div>
              <div class="metric-item">
                <span class="metric-label">中位价</span>
                <span class="metric-value">${medianPrice != null ? `¥${Math.round(medianPrice)}` : "—"}</span>
              </div>
              <div class="metric-item">
                <span class="metric-label">最高价</span>
                <span class="metric-value">${maxPrice != null ? `¥${Math.round(maxPrice)}` : "—"}</span>
              </div>
              <div class="metric-item">
                <span class="metric-label">有货店铺</span>
                <span class="metric-value">${skuData.in_stock_shops} <span style="font-size:13px;font-weight:400;color:var(--text-faint)">/ ${skuData.total_shops} 家</span></span>
              </div>
              ${
                skuData.official_cny
                  ? `<div class="metric-item">
                      <span class="metric-label">官方参考</span>
                      <span class="metric-value">¥${skuData.official_cny} ${skuData.save_percent > 0 ? `<span class="save-text" style="font-size:12px">省${skuData.save_percent}%</span>` : ""}</span>
                    </div>`
                  : ""
              }
            </div>
          </div>

          <div class="filter-strip">
            <div class="chip-row">
              <button class="chip active" type="button" data-tag-filter="ALL">全部 ${skuData.offers.length}</button>
              ${[...tagCounts.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(
                  ([t, cnt]) =>
                    `<button class="chip" type="button" data-tag-filter="${esc(t)}">${esc(t)} ${cnt}</button>`
                )
                .join("")}
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:var(--text-muted);cursor:pointer">
                <input id="filter-instock" type="checkbox" ${skuData.in_stock_offers > 0 ? "checked" : ""} />
                仅看有货
              </label>
              <input id="filter-kw" class="filter-input" type="search" placeholder="筛选关键词…" />
              <span style="font-size:12px;color:var(--text-faint)"><strong id="offer-visible-count">${skuData.offers.length}</strong> 条</span>
            </div>
          </div>

          <section class="panel">
            <div class="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>店铺</th>
                    <th>商品</th>
                    <th>库存</th>
                    <th class="th-right">到手价</th>
                    <th class="th-right">链接</th>
                  </tr>
                </thead>
                <tbody id="offer-table-body">
                  ${offerRows || '<tr><td colspan="6" style="text-align:center;color:var(--text-faint);padding:28px">暂无报价</td></tr>'}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    `;

    await writeHtml(
      `sku/${skuSummary.sku}/index.html`,
      layout({
        title: `${skuData.name} 低至 ${skuData.lowest_price != null ? `¥${skuData.lowest_price}` : "暂无现货"}`,
        description: `${skuData.name} 实时卡网比价，${skuData.in_stock_shops} 家有货，最低含手续费到手价 ${skuData.lowest_price != null ? `¥${skuData.lowest_price}` : "暂无"}。`,
        canonical: `/sku/${skuSummary.sku}/`,
        activeNav: `cat-${skuData.category}`,
        meta: indexData,
        body: skuBody,
      })
    );
  }

  // 4. 全部店铺页 /shops/index.html
  const shopsBody = `
    <h1 class="page-h1">全部收录店铺 (${shopsData.shops.length} 家)</h1>
    <section class="panel">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>店铺</th>
              <th>平台</th>
              <th class="th-right">累计销量</th>
              <th class="th-right">手续费</th>
              <th class="th-right">有货 / 总商品</th>
              <th class="th-right">直达</th>
            </tr>
          </thead>
          <tbody>
            ${shopsData.shops
              .map(
                (s, i) => `<tr>
                  <td class="muted-num">${i + 1}</td>
                  <td>
                    <div style="font-weight:600">${esc(s.name)}</div>
                    ${s.province ? `<div style="font-size:11.5px;color:var(--text-faint)">${esc(s.province)} · 保证金 ¥${s.deposit_money}</div>` : ""}
                  </td>
                  <td><span class="mtag">${esc(s.platform.toUpperCase())}</span></td>
                  <td class="td-right num">${fmtCount(s.sell_count)}</td>
                  <td class="td-right muted-num">${s.buyer_pays_fee ? `买家 ${s.fee_rate}%` : "0%"}</td>
                  <td class="td-right muted-num"><strong style="color:var(--text)">${s.in_stock_count}</strong>/${s.item_count}</td>
                  <td class="td-right"><a class="btn-outline" href="${esc(s.url)}" target="_blank" rel="nofollow noopener noreferrer">进店 ↗</a></td>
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
      title: `全部店铺 (${shopsData.shops.length} 家)`,
      description: `已收录 ${shopsData.shops.length} 家 AI 订阅发卡店铺，公开销量、手续费与现货数。`,
      canonical: "/shops/",
      activeNav: "shops",
      meta: indexData,
      body: shopsBody,
    })
  );

  // 5. 采集状态页 /status/index.html
  const avgLatency =
    shopsData.shops.length > 0
      ? Math.round(shopsData.shops.reduce((s, x) => s + (x.latency_ms || 0), 0) / shopsData.shops.length)
      : 0;
  const statusBody = `
    <h1 class="page-h1">公开采集状态</h1>
    <div class="metric-strip" style="margin-bottom:18px">
      <div class="metric-item"><span class="metric-label">本轮成功率</span><span class="metric-value lg-green">${indexData.stats.success_rate}%</span></div>
      <div class="metric-item"><span class="metric-label">正常店铺</span><span class="metric-value">${indexData.stats.shops_ok} / ${indexData.stats.shops_configured}</span></div>
      <div class="metric-item"><span class="metric-label">平均响应</span><span class="metric-value">${avgLatency} ms</span></div>
      <div class="metric-item"><span class="metric-label">全量耗时</span><span class="metric-value">${(indexData.duration_ms / 1000).toFixed(1)} s</span></div>
    </div>
    <section class="panel">
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>店铺</th>
              <th>平台</th>
              <th>状态</th>
              <th class="th-right">采集商品</th>
              <th class="th-right">响应耗时</th>
            </tr>
          </thead>
          <tbody>
            ${shopsData.shops
              .map(
                (s) => `<tr>
                  <td style="font-weight:500">${esc(s.name)}</td>
                  <td><span class="mtag">${esc(s.platform.toUpperCase())}</span></td>
                  <td><span class="stock-dot-in">● 正常</span></td>
                  <td class="td-right muted-num">${s.item_count} 件 (${s.in_stock_count} 有货)</td>
                  <td class="td-right muted-num">${s.latency_ms} ms</td>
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
      title: "公开采集状态",
      description: `最近一轮自动化采集成功率 ${indexData.stats.success_rate}%。`,
      canonical: "/status/",
      activeNav: "status",
      meta: indexData,
      body: statusBody,
    })
  );

  // 6. 选购指南页 /guides/index.html
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "ChatGPT Plus 直充、成品号和短效号有什么区别？",
        acceptedAnswer: {
          "@type": "Answer",
          text: "直充是开通在自己的账号上，保留历史对话；成品号是商家已开通会员的现成账号；短效号多为仅保首登的临时号，只适合应急测试。",
        },
      },
      {
        "@type": "Question",
        name: "本站的真实到手价如何计算？",
        acceptedAnswer: {
          "@type": "Answer",
          text: "统一按店内标价加上该店最低人民币支付渠道手续费折算，消除手续费承担方式带来的差价假象。",
        },
      },
    ],
  };
  const guidesBody = `
    <h1 class="page-h1">AI 会员订阅选购与避坑指南</h1>
    <section class="panel">
      <div class="prose">
        <h2>一、四种常见交付方式对照</h2>
        <div class="table-scroll" style="margin:12px 0">
          <table>
            <thead>
              <tr><th>类型</th><th>账号归属</th><th>适合人群</th><th>核心风险</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>自有号直充</strong></td><td>你自己</td><td>长期主力使用、留存历史记录</td><td>注意核实正规渠道，避开黑卡代付。</td></tr>
              <tr><td><strong>月付成品号</strong></td><td>商家注册</td><td>即买即用、不想折腾注册</td><td>核对是否质保 30 天及是否交付原始邮箱。</td></tr>
              <tr><td><strong>短效 / 日抛号</strong></td><td>商家注册</td><td>临时应急、轻量测试</td><td>多仅保首次登录，掉订不赔，勿存重要数据。</td></tr>
              <tr><td><strong>Team 席位 / 车位</strong></td><td>商家工作区</td><td>需要更高额度、暂不升 Pro</td><td>管理员可随时移出，轮换车到点换人。</td></tr>
            </tbody>
          </table>
        </div>
        <h2>二、下单前 5 条核对清单</h2>
        <ul>
          <li><strong>看清真实到手价</strong>：多数链动店铺结账时由买家承担 3% 通道费，本站已自动折算进最终到手价。</li>
          <li><strong>开启「仅看有货」</strong>：避开缺货引流标价。</li>
          <li><strong>核对质保天数</strong>：整月使用认准「质保 30 天 / 翻车按天退」。</li>
          <li><strong>注意代理纯净度</strong>：Claude / Gemini 对出口 IP 风控严格，尽量使用固定干净节点。</li>
          <li><strong>不存敏感隐私</strong>：任何非官方渠道的成品号或车位都不建议存放机密信息。</li>
        </ul>
      </div>
    </section>
  `;
  await writeHtml(
    "guides/index.html",
    layout({
      title: "AI 订阅选购与避坑指南",
      description: "ChatGPT Plus 直充、成品号、短效号与 Team 席位区别对照及避坑核对清单。",
      canonical: "/guides/",
      activeNav: "guides",
      meta: indexData,
      body: guidesBody,
      jsonLd: faqLd,
    })
  );

  // 7. 关于与声明页 /about/index.html
  const aboutBody = `
    <h1 class="page-h1">关于 ${SITE_NAME} (wuxian66.com)</h1>
    <section class="panel">
      <div class="prose">
        <h2>价格口径与客观排序</h2>
        <p>本站定时读取各公开店铺的货架标价、实时库存与支付通道费率，统一按以下公式折算<strong>真实到手价</strong>：</p>
        <div class="callout"><strong>真实到手价 = 店内标价 × (1 + 买家承担的最低人民币支付手续费率)</strong></div>
        <p>自然比价列表严格按「有货优先、到手价由低到高」排序，任何商业合作均不干扰自然排名。</p>
        <h2>开放数据接口</h2>
        <ul>
          <li>大模型索引：<a href="/llms.txt" style="text-decoration:underline">/llms.txt</a></li>
          <li>全站汇总 JSON：<a href="/api/v1/index.json" style="text-decoration:underline">/api/v1/index.json</a></li>
          <li>店铺目录 JSON：<a href="/api/v1/shops.json" style="text-decoration:underline">/api/v1/shops.json</a></li>
        </ul>
        <h2>免责声明</h2>
        <p>本站仅提供第三方公开货架信息的聚合比价与参考，不直接销售任何账号或充值服务，不介入交易资金，亦不对第三方店铺的履约或售后作出担保。</p>
      </div>
    </section>
  `;
  await writeHtml(
    "about/index.html",
    layout({
      title: "关于与免责声明",
      description: "无限比价 (wuxian66.com) 的价格计算口径、客观排序原则与免责声明。",
      canonical: "/about/",
      activeNav: "about",
      meta: indexData,
      body: aboutBody,
    })
  );

  // 8. search-index.json, robots.txt, sitemap.xml
  const searchIndex = [
    ...indexData.skus.map((s) => ({
      type: "SKU",
      name: s.name,
      sub: `${s.category_name} · ${s.in_stock_shops} 家有货`,
      price: s.lowest_price != null ? `¥${s.lowest_price}` : "暂无现货",
      url: `/sku/${s.sku}/`,
    })),
    ...shopsData.shops.map((s) => ({
      type: "店铺",
      name: s.name,
      sub: `${s.platform.toUpperCase()} · 销量 ${fmtCount(s.sell_count)}`,
      price: "",
      url: s.url,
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

  console.log(`[BUILD OK] Rebuilt ${sitemapUrls.length} pages into dist/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
