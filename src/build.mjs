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

let ASSET_VER = "1";

const CATEGORIES = [
  { id: "gpt", name: "ChatGPT", full: "ChatGPT / OpenAI" },
  { id: "gemini", name: "Gemini", full: "Google Gemini" },
  { id: "claude", name: "Claude", full: "Anthropic Claude" },
  { id: "grok", name: "Grok", full: "xAI Grok" },
  { id: "other", name: "编程与周边", full: "AI 编程与周边" },
];

const SPOTLIGHT_SKUS = ["gpt_plus_topup", "gpt_pro_200", "gemini_pro", "claude_max"];

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtPriceSplit(p) {
  if (p == null) return `<span style="color:var(--text-faint)">暂无现货</span>`;
  const [intPart, decPart] = Number(p).toFixed(2).split(".");
  return `<span class="cur">¥</span>${intPart}<span class="dec">.${decPart}</span>`;
}

function fmtCount(n) {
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
  const ldScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : "";

  const navLinks = [
    { href: "/", label: "行情大厅", key: "home" },
    { href: "/shops/", label: "店铺库", key: "shops" },
    { href: "/status/", label: "采集监控", key: "status" },
    { href: "/guides/", label: "避坑指南", key: "guides" },
    { href: "/about/", label: "关于", key: "about" },
  ];

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)} · ${SITE_NAME}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${SITE_URL}${canonical}" />
  <meta property="og:title" content="${esc(title)} · ${SITE_NAME}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${SITE_URL}${canonical}" />
  <meta property="og:type" content="website" />
  <link rel="stylesheet" href="/assets/styles.css?v=${ASSET_VER}" />
  ${ldScript}
</head>
<body>
  <header class="navbar">
    <div class="navbar-inner">
      <div class="nav-left">
        <a class="logo" href="/">
          <span class="logo-badge">∞</span>
          <span>${SITE_NAME}</span>
        </a>
        <nav class="nav-pills" aria-label="主导航">
          ${navLinks
            .map(
              (n) =>
                `<a class="nav-pill${activeNav === n.key ? " active" : ""}" href="${n.href}">${esc(n.label)}</a>`
            )
            .join("")}
        </nav>
      </div>
      <div class="nav-right">
        <a class="live-chip" href="/status/" title="最近同步时间：${esc(meta.generated_cst)}">
          <span class="live-dot"></span>
          <span>${meta.stats.shops_ok} 店实时同步</span>
        </a>
        <button id="search-open" class="search-btn" type="button">
          <span>搜索模型 / 店铺…</span>
          <span class="kbd">⌘K</span>
        </button>
        <button id="theme-toggle" class="theme-btn" type="button" title="切换亮/暗色">☾</button>
      </div>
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
        <a href="/about/">免责声明</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/api/v1/index.json">JSON API</a>
      </div>
    </div>
  </footer>

  <div id="search-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="全局搜索">
    <div class="modal-box">
      <input id="search-input" class="modal-input" type="search" placeholder="搜索套餐（如 Plus 直充、Pro 200、Gemini）或店铺名称…" autocomplete="off" />
      <div id="search-results" class="modal-results"></div>
    </div>
  </div>

  <script src="/assets/app.js?v=${ASSET_VER}" defer></script>
</body>
</html>`;
}

function renderSkuCard(s) {
  // 计算价格区间条百分比（最低价占均价/官价的比例，越低说明性价比越高）
  const refMax = Math.max(s.official_cny || 0, s.avg_price || 0, s.lowest_price || 1);
  const fillPct =
    s.lowest_price != null ? Math.max(12, Math.min(95, Math.round((s.lowest_price / refMax) * 100))) : 0;

  return `<a class="sku-card" href="/sku/${esc(s.sku)}/"
      data-cat="${esc(s.category)}"
      data-price="${s.lowest_price ?? 999999}"
      data-save="${s.save_percent ?? 0}"
      data-shops="${s.in_stock_shops}"
      data-search="${esc(s.name + " " + s.category_name + " " + (s.lowest_shop || ""))}">
    <div class="sku-card-head">
      <span class="cat-tag">${esc(s.category_name)}</span>
      ${s.save_percent > 0 ? `<span class="save-pill">省 ${s.save_percent}%</span>` : `<span class="mono" style="font-size:11.5px;color:var(--text-faint)">${s.in_stock_offers} 条报价</span>`}
    </div>
    <h3 class="sku-card-title">${esc(s.name)}</h3>
    <p class="sku-card-desc">${esc(s.desc)}</p>
    <div class="sku-price-block">
      <div class="sku-big-price">${fmtPriceSplit(s.lowest_price)}</div>
      <div class="sku-avg-ref">${s.avg_price != null ? `均 ¥${Math.round(s.avg_price)}` : ""}</div>
    </div>
    <div class="range-bar-wrap">
      <div class="range-track"><div class="range-fill" style="width:${fillPct}%"></div></div>
      <div class="range-labels">
        <span>低 ${s.lowest_price != null ? `¥${Math.round(s.lowest_price)}` : "—"}</span>
        <span>${s.official_cny ? `官价 ≈ ¥${s.official_cny}` : s.avg_price != null ? `均价 ¥${Math.round(s.avg_price)}` : "—"}</span>
      </div>
    </div>
    <div class="sku-card-foot">
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${s.lowest_shop ? esc(s.lowest_shop) : "暂无现货"}</span>
      <span class="stock-pill${s.in_stock_shops > 0 ? "" : " empty"}">${s.in_stock_shops}/${s.total_shops} 店有货 →</span>
    </div>
  </a>`;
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

  // 精选 4 张顶部核心行情卡
  const spotlights = SPOTLIGHT_SKUS.map((id) => indexData.skus.find((s) => s.sku === id)).filter(Boolean);

  // 1. 首页 index.html（原创 Bento Spotlight + 分段标签卡片网格 + 价格区间条）
  const homeBody = `
    <div class="hero-banner">
      <div>
        <h1>AI 订阅全网实时到手价</h1>
        <p>实时聚合 ${indexData.stats.shops_ok} 家发卡店铺 · ${indexData.stats.raw_items} 件在售商品 · 自动计入支付通道费并过滤缺货虚标</p>
      </div>
      <div class="mono" style="font-size:12px;color:var(--text-faint)">
        更新于 ${esc(indexData.generated_cst)} (UTC+8)
      </div>
    </div>

    <section class="spotlight-grid" aria-label="热门底价速览">
      ${spotlights
        .map(
          (s) => `<a class="spotlight-card" href="/sku/${esc(s.sku)}/">
            <div class="spot-top">
              <span class="spot-cat">${esc(s.category_name)}</span>
              ${s.save_percent > 0 ? `<span class="save-pill">省 ${s.save_percent}%</span>` : ""}
            </div>
            <div class="spot-title">${esc(s.name)}</div>
            <div class="spot-price-row">
              <span class="spot-price">${s.lowest_price != null ? `¥${Number(s.lowest_price).toFixed(2)}` : "—"}</span>
              <span class="spot-shop">${esc(s.lowest_shop || "暂无现货")}</span>
            </div>
          </a>`
        )
        .join("")}
    </section>

    <div class="toolbar">
      <div class="seg-tabs" role="tablist">
        <button class="seg-tab active" type="button" data-cat-tab="all">全部 (${indexData.skus.length})</button>
        ${CATEGORIES.map((c) => {
          const cnt = indexData.skus.filter((s) => s.category === c.id).length;
          return `<button class="seg-tab" type="button" data-cat-tab="${c.id}">${esc(c.name)} (${cnt})</button>`;
        }).join("")}
      </div>
      <div class="toolbar-controls">
        <input id="home-kw" class="ctrl-input" type="search" placeholder="快速过滤规格…" />
        <select id="home-sort" class="ctrl-select" aria-label="排序方式">
          <option value="default">默认排序</option>
          <option value="price-asc">按最低价升序</option>
          <option value="save-desc">按省钱比例</option>
          <option value="shops-desc">按有货店数</option>
        </select>
      </div>
    </div>

    <section id="home-sku-grid" class="sku-grid">
      ${indexData.skus.map(renderSkuCard).join("")}
    </section>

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
              (s) => `<a class="shop-mini" href="${esc(s.url)}" target="_blank" rel="nofollow noopener noreferrer">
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
            最近一轮共巡检 <strong>${indexData.stats.shops_configured}</strong> 家店铺，成功率 <strong style="color:var(--teal)">${indexData.stats.success_rate}%</strong>，全量耗时 <strong>${(indexData.duration_ms / 1000).toFixed(1)}s</strong>。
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
      title: "AI 订阅全网实时到手价",
      description: `聚合 ${indexData.stats.shops_ok} 家发卡网公开报价，覆盖 ChatGPT、Gemini、Claude、Grok 等 ${indexData.skus.length} 种规格，自动含手续费实时比价。`,
      canonical: "/",
      activeNav: "home",
      meta: indexData,
      body: homeBody,
    })
  );

  // 2. 分类专页 /c/<cat>/index.html（保留独立 SEO 入口）
  for (const cat of CATEGORIES) {
    sitemapUrls.push(`/c/${cat.id}/`);
    const catSkus = indexData.skus.filter((s) => s.category === cat.id);
    const catBody = `
      <div class="hero-banner">
        <div>
          <h1>${esc(cat.full)} 实时比价</h1>
          <p>共 ${catSkus.length} 种细分规格，按含手续费真实到手价实时排序。</p>
        </div>
        <a class="btn-soft" href="/">← 返回全部行情</a>
      </div>
      <section class="sku-grid">
        ${catSkus.map(renderSkuCard).join("")}
      </section>
    `;
    await writeHtml(
      `c/${cat.id}/index.html`,
      layout({
        title: `${cat.full} 实时比价`,
        description: `${cat.full} 卡网实时比价，共 ${catSkus.length} 种规格。`,
        canonical: `/c/${cat.id}/`,
        activeNav: "home",
        meta: indexData,
        body: catBody,
      })
    );
  }

  // 3. 单品比价详情页 /sku/<sku>/index.html（顶部横向切换胶囊 + 左右分栏最佳底价聚焦卡 + 清爽报价表）
  for (const skuSummary of indexData.skus) {
    sitemapUrls.push(`/sku/${skuSummary.sku}/`);
    const skuData = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, "api", "v1", "sku", `${skuSummary.sku}.json`), "utf8")
    );
    const catSkus = indexData.skus.filter((s) => s.category === skuData.category);
    const inStockOffers = skuData.offers.filter((o) => o.in_stock);
    const bestOffer = inStockOffers[0] || null;
    const medianPrice = calcMedian(inStockOffers.map((o) => o.final_price));
    const maxPrice = inStockOffers.length ? Math.max(...inStockOffers.map((o) => o.final_price)) : null;

    const tagCounts = new Map();
    for (const o of skuData.offers) {
      for (const t of o.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }

    const offerRows = skuData.offers
      .map((o, idx) => {
        const shopInfo = shopMap.get(o.shop_id);
        const tagsHtml = (o.tags || []).map((t) => `<span class="${tagClass(t)}">${esc(t)}</span>`).join("");
        return `<tr data-instock="${o.in_stock ? "1" : "0"}" data-tags="${esc((o.tags || []).join("|"))}" data-text="${esc(o.shop_name + " " + o.title)}">
          <td style="width:44px"><span class="rank-badge${idx < 3 && o.in_stock ? " top" : ""}">${String(idx + 1).padStart(2, "0")}</span></td>
          <td style="min-width:140px">
            <div style="font-weight:700">${esc(o.shop_name)}</div>
            <div class="mono" style="font-size:11.5px;color:var(--text-faint)">${shopInfo ? `销量 ${fmtCount(shopInfo.sell_count)}` : ""}</div>
          </td>
          <td style="max-width:420px">
            <div style="font-weight:500;color:var(--text-2)">${esc(o.title)}</div>
            ${tagsHtml ? `<div class="tag-list">${tagsHtml}</div>` : ""}
          </td>
          <td class="mono" style="white-space:nowrap">
            <span style="color:${o.in_stock ? "var(--teal)" : "var(--text-faint)"};font-weight:600">● ${esc(o.stock_label)}</span>
          </td>
          <td class="mono" style="text-align:right;white-space:nowrap">
            <div style="font-size:16px;font-weight:800;color:${o.in_stock ? "var(--brand)" : "var(--text-faint)"}">¥${o.final_price.toFixed(2)}</div>
            <div style="font-size:11px;color:var(--text-faint)">标 ¥${o.list_price.toFixed(2)}${o.buyer_pays_fee ? ` + ${o.fee_rate}%` : " 免手续费"}</div>
          </td>
          <td style="text-align:right">
            <a class="btn-soft${o.in_stock ? "" : " oos"}" href="${esc(o.url)}" target="_blank" rel="nofollow noopener noreferrer">${o.in_stock ? "直达购买 ↗" : "缺货"}</a>
          </td>
        </tr>`;
      })
      .join("");

    const skuBody = `
      <div class="sibling-bar" aria-label="同品类规格切换">
        <a class="sib-pill" href="/">← 全部</a>
        ${catSkus
          .map(
            (s) => `<a class="sib-pill${s.sku === skuData.sku ? " active" : ""}" href="/sku/${esc(s.sku)}/">
              <span>${esc(s.name.replace(/^ChatGPT |^OpenAI /, ""))}</span>
              <span class="sib-p">${s.lowest_price != null ? `¥${Math.round(s.lowest_price)}` : "—"}</span>
            </a>`
          )
          .join("")}
      </div>

      <section class="detail-hero">
        <div class="detail-main-card">
          <div style="margin-bottom:8px"><span class="cat-tag">${esc(skuData.category_name)}</span></div>
          <h1>${esc(skuData.name)}</h1>
          <p>${esc(skuData.desc)}</p>
          <div class="kpi-row">
            <div><div class="kpi-label">中位到手价</div><div class="kpi-val">${medianPrice != null ? `¥${Math.round(medianPrice)}` : "—"}</div></div>
            <div><div class="kpi-label">最高报价</div><div class="kpi-val">${maxPrice != null ? `¥${Math.round(maxPrice)}` : "—"}</div></div>
            <div><div class="kpi-label">有货店铺</div><div class="kpi-val">${skuData.in_stock_shops} / ${skuData.total_shops}</div></div>
            ${skuData.official_cny ? `<div><div class="kpi-label">官方参考价</div><div class="kpi-val">¥${skuData.official_cny}</div></div>` : ""}
          </div>
        </div>

        <div class="best-deal-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="best-label">★ 当前全网最低现货</span>
            ${skuData.save_percent > 0 ? `<span class="save-pill">比官价省 ${skuData.save_percent}%</span>` : ""}
          </div>
          ${
            bestOffer
              ? `<div>
                  <div class="best-price">¥${bestOffer.final_price.toFixed(2)}</div>
                  <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px">${esc(bestOffer.shop_name)} · ${bestOffer.buyer_pays_fee ? `已含 ${bestOffer.fee_rate}% 通道费` : "免手续费"} · ${esc(bestOffer.stock_label)}</div>
                </div>
                <a class="btn-primary" href="${esc(bestOffer.url)}" target="_blank" rel="nofollow noopener noreferrer">立即查看最低价店铺 ↗</a>`
              : `<div style="color:var(--text-muted);font-size:14px">当前监测店铺暂无现货，可稍后刷新查看。</div>`
          }
        </div>
      </section>

      <section class="offer-panel">
        <div class="offer-toolbar">
          <div class="chip-list">
            <button class="fchip active" type="button" data-tag-filter="ALL">全部 (${skuData.offers.length})</button>
            ${[...tagCounts.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([t, cnt]) => `<button class="fchip" type="button" data-tag-filter="${esc(t)}">${esc(t)} (${cnt})</button>`)
              .join("")}
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text-muted);cursor:pointer">
              <input id="filter-instock" type="checkbox" ${skuData.in_stock_offers > 0 ? "checked" : ""} />
              仅看有货
            </label>
            <input id="filter-kw" class="ctrl-input" style="height:32px" type="search" placeholder="筛选店铺或关键词…" />
            <span class="mono" style="font-size:12px;color:var(--text-faint)">共 <strong id="offer-visible-count">${skuData.offers.length}</strong> 条</span>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>排名</th>
                <th>店铺</th>
                <th>商品与保障标签</th>
                <th>库存</th>
                <th style="text-align:right">真实到手价</th>
                <th style="text-align:right">直达</th>
              </tr>
            </thead>
            <tbody id="offer-table-body">
              ${offerRows || '<tr><td colspan="6" style="text-align:center;color:var(--text-faint);padding:32px">当前暂无报价</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;

    await writeHtml(
      `sku/${skuSummary.sku}/index.html`,
      layout({
        title: `${skuData.name} 低至 ${skuData.lowest_price != null ? `¥${skuData.lowest_price}` : "暂无现货"}`,
        description: `${skuData.name} 实时卡网比价，${skuData.in_stock_shops} 家有货，最低含手续费到手价 ${skuData.lowest_price != null ? `¥${skuData.lowest_price}` : "暂无"}。`,
        canonical: `/sku/${skuSummary.sku}/`,
        activeNav: "home",
        meta: indexData,
        body: skuBody,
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
                  <td class="mono" style="text-align:right;color:var(--text-muted)">${s.buyer_pays_fee ? `买家 ${s.fee_rate}%` : "0%"}</td>
                  <td class="mono" style="text-align:right"><strong>${s.in_stock_count}</strong> / ${s.item_count}</td>
                  <td style="text-align:right"><a class="btn-soft" href="${esc(s.url)}" target="_blank" rel="nofollow noopener noreferrer">进店 ↗</a></td>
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
  const avgLatency =
    shopsData.shops.length > 0
      ? Math.round(shopsData.shops.reduce((s, x) => s + (x.latency_ms || 0), 0) / shopsData.shops.length)
      : 0;
  const statusBody = `
    <div class="hero-banner">
      <div>
        <h1>公开采集健康度监控</h1>
        <p>实时公开每轮自动巡检成功率与各店铺接口响应延迟。</p>
      </div>
    </div>
    <section class="spotlight-grid">
      <div class="spotlight-card"><span class="spot-cat">本轮成功率</span><span class="spot-price" style="color:var(--teal)">${indexData.stats.success_rate}%</span><span class="spot-shop">${indexData.stats.shops_ok}/${indexData.stats.shops_configured} 正常</span></div>
      <div class="spotlight-card"><span class="spot-cat">平均单店耗时</span><span class="spot-price">${avgLatency}ms</span><span class="spot-shop">串行限速零干扰</span></div>
      <div class="spotlight-card"><span class="spot-cat">全量采集耗时</span><span class="spot-price">${(indexData.duration_ms / 1000).toFixed(1)}s</span><span class="spot-shop">最近：${esc(indexData.generated_cst)}</span></div>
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
                  <td><span style="color:var(--teal);font-weight:600">● 正常</span></td>
                  <td class="mono" style="text-align:right">${s.item_count} 件 (${s.in_stock_count} 有货)</td>
                  <td class="mono" style="text-align:right;color:var(--text-muted)">${s.latency_ms} ms</td>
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

  // 6. 避坑指南 /guides/index.html
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "ChatGPT Plus 直充、成品号和短效号怎么选？",
        acceptedAnswer: {
          "@type": "Answer",
          text: "长期自用首选自有号直充，保留对话记录；成品号适合即买即用但归属在商家；短效号多仅保首登，只适合临时测试。",
        },
      },
    ],
  };
  const guidesBody = `
    <div class="hero-banner">
      <div><h1>AI 订阅选购与避坑指南</h1><p>下单前花 2 分钟看懂交付形态、质保条款与常见风险。</p></div>
    </div>
    <section class="offer-panel">
      <div class="prose">
        <h2>一、四种常见交付形态对照</h2>
        <div class="table-wrap" style="margin:12px 0">
          <table>
            <thead><tr><th>形态</th><th>归属权</th><th>适用场景</th><th>注意事项</th></tr></thead>
            <tbody>
              <tr><td><strong>自有号直充</strong></td><td>你自己</td><td>长期主力使用</td><td>核对正规渠道，警惕黑卡代付。</td></tr>
              <tr><td><strong>月付成品号</strong></td><td>商家</td><td>即买即用</td><td>看清是否质保 30 天及原邮交付。</td></tr>
              <tr><td><strong>短效 / 日抛号</strong></td><td>商家</td><td>临时测试</td><td>多仅保首登，掉订不赔。</td></tr>
              <tr><td><strong>Team 席位</strong></td><td>商家工作区</td><td>高额度过渡</td><td>管理员可随时移出，确认有效期。</td></tr>
            </tbody>
          </table>
        </div>
        <h2>二、下单前 5 条自查清单</h2>
        <ul>
          <li>看清最终到手价（本站已自动加上通道手续费）。</li>
          <li>勾选「仅看有货」，避开缺货引流标价。</li>
          <li>整月使用认准「质保 30 天」而非「仅保首登」。</li>
          <li>Claude / Gemini 对出口 IP 敏感，尽量使用固定干净节点。</li>
          <li>不要在非官方成品号或拼车号中存放机密与个人隐私。</li>
        </ul>
      </div>
    </section>
  `;
  await writeHtml(
    "guides/index.html",
    layout({
      title: "选购与避坑指南",
      description: "ChatGPT Plus 直充、成品号、短效号与 Team 席位对比及避坑清单。",
      canonical: "/guides/",
      activeNav: "guides",
      meta: indexData,
      body: guidesBody,
      jsonLd: faqLd,
    })
  );

  // 7. 关于与声明 /about/index.html
  const aboutBody = `
    <div class="hero-banner">
      <div><h1>关于 ${SITE_NAME} (wuxian66.com)</h1><p>客观、透明的 AI 会员订阅公开货架行情聚合工具。</p></div>
    </div>
    <section class="offer-panel">
      <div class="prose">
        <h2>价格计算口径</h2>
        <div class="callout"><strong>真实到手价 = 店内标价 × (1 + 买家承担的最低人民币支付手续费率)</strong></div>
        <p>所有自然列表严格按「有货优先、到手价由低到高」排序，商业合作绝不干预自然顺位。</p>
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

  console.log(`[BUILD OK] Rebuilt ${sitemapUrls.length} pages (asset v=${ASSET_VER})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
