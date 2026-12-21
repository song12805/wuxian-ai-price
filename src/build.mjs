import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const DIST_DIR = path.join(ROOT, "dist");
const SITE_URL = "https://wuxian66.com";
const SITE_NAME = "无限 AI 比价";

const CATEGORIES = [
  { id: "gpt", name: "ChatGPT", full: "ChatGPT / OpenAI" },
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

function fmtPrice(p) {
  if (p == null) return "—";
  return `¥${Number(p).toFixed(2)}`;
}

function fmtCount(n) {
  if (!n) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return String(n);
}

function tagClass(tag) {
  if (tag.includes("质保30天") || tag.includes("自有号直充")) return "badge-green";
  if (tag.includes("仅保首登") || tag.includes("无质保")) return "badge-amber";
  if (tag.includes("拼车")) return "badge-red";
  return "badge-blue";
}

function layout({ title, description, canonical, activeNav, meta, body, jsonLd }) {
  const navItems = [
    { href: "/", label: "全部行情", key: "home" },
    ...CATEGORIES.map((c) => ({ href: `/c/${c.id}/`, label: c.name, key: `cat-${c.id}` })),
    { href: "/shops/", label: "全部店铺", key: "shops" },
    { href: "/status/", label: "采集状态", key: "status" },
    { href: "/guides/", label: "选购指南", key: "guides" },
    { href: "/about/", label: "关于与声明", key: "about" },
  ];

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
  <link rel="stylesheet" href="/assets/styles.css" />
  ${ldScript}
</head>
<body>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="/">
        <span class="brand-mark">∞</span>
        <span>${SITE_NAME}</span>
        <span class="brand-sub">wuxian66.com</span>
      </a>
      <div class="header-actions">
        <a class="status-pill" href="/status/" title="查看采集健康度与延迟">
          <span class="status-dot"></span>
          <span>${meta.stats.shops_ok} 家店铺 · ${esc(meta.generated_cst)} 更新</span>
        </a>
        <button id="search-open" class="btn-icon" type="button">
          <span>搜索</span>
          <span class="kbd">⌘K</span>
        </button>
        <button id="theme-toggle" class="btn-icon" type="button">🌙 暗色</button>
      </div>
    </div>
    <nav class="sub-nav" aria-label="全站导航">
      <div class="sub-nav-inner">
        ${navItems
          .map(
            (n) =>
              `<a class="nav-link${activeNav === n.key ? " active" : ""}" href="${n.href}">${esc(n.label)}</a>`
          )
          .join("")}
      </div>
    </nav>
  </header>

  <main class="container">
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
        <a href="/about/">关于与免责</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/api/v1/index.json">JSON API</a>
      </div>
    </div>
  </footer>

  <div id="search-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="站内搜索">
    <div class="modal-box">
      <input id="search-input" class="modal-input" type="search" placeholder="搜索 SKU（如 Plus 直充、Pro 200、Gemini）或店铺名…" autocomplete="off" />
      <div id="search-results" class="modal-results"></div>
    </div>
  </div>

  <script src="/assets/app.js" defer></script>
</body>
</html>`;
}

function renderSkuRow(s) {
  const saveBadge =
    s.save_percent && s.save_percent > 0
      ? `<span class="badge badge-green">省 ${s.save_percent}%</span>`
      : `<span class="price-sub">—</span>`;
  const stockBadge =
    s.in_stock_shops > 0
      ? `<span class="num"><strong>${s.in_stock_shops}</strong> / ${s.total_shops} 店</span>`
      : `<span class="badge badge-gray">暂无现货</span>`;

  return `<tr class="row-link" onclick="location.href='/sku/${esc(s.sku)}/'">
    <td>
      <a class="sku-name-link" href="/sku/${esc(s.sku)}/">${esc(s.name)}</a>
      <div class="sku-desc">${esc(s.desc)}</div>
    </td>
    <td class="num">
      <div class="price-main">${fmtPrice(s.lowest_price)}</div>
      ${s.official_cny ? `<div class="price-sub">官价 ≈ ¥${s.official_cny}</div>` : ""}
    </td>
    <td class="num">${s.avg_price != null ? `¥${Math.round(s.avg_price)}` : "—"}</td>
    <td>${saveBadge}</td>
    <td style="white-space:nowrap">${stockBadge}</td>
    <td>${s.lowest_shop ? esc(s.lowest_shop) : "—"}</td>
    <td style="text-align:right">
      <a class="btn-buy" href="/sku/${esc(s.sku)}/">比价 →</a>
    </td>
  </tr>`;
}

function renderSkuTableCard(title, skus) {
  if (skus.length === 0) return "";
  return `<section class="card">
    <div class="card-header">
      <h2 class="card-title">${esc(title)} <span class="count-badge">${skus.length} 种规格</span></h2>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>规格 / 商品</th>
            <th>最低到手价</th>
            <th>有货均价</th>
            <th>比官价</th>
            <th>有货店铺</th>
            <th>最低价店铺</th>
            <th style="text-align:right">操作</th>
          </tr>
        </thead>
        <tbody>
          ${skus.map(renderSkuRow).join("")}
        </tbody>
      </table>
    </div>
  </section>`;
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
    if (e.isDirectory()) {
      await copyDir(s, d);
    } else {
      await fs.copyFile(s, d);
    }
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

  // 清空并重建 dist
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(DIST_DIR, { recursive: true });

  // 复制静态资源、API JSON 与 llms.txt
  await copyDir(path.join(ROOT, "src", "assets"), path.join(DIST_DIR, "assets"));
  await copyDir(path.join(DATA_DIR, "api"), path.join(DIST_DIR, "api"));
  await fs.copyFile(path.join(DATA_DIR, "llms.txt"), path.join(DIST_DIR, "llms.txt"));

  const sitemapUrls = ["/", "/shops/", "/status/", "/guides/", "/about/"];

  // 1. 首页 index.html
  const homeBody = `
    <div class="hero">
      <div>
        <h1>AI 会员订阅与发卡网实时比价</h1>
        <p>自动采集公开货架标价、实时库存与支付手续费，统一按<strong>人民币实际到手价</strong>排序，滤除缺货与虚假引流标价。</p>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">在线监测店铺</div>
        <div class="stat-value num">${indexData.stats.shops_ok} <span style="font-size:14px;font-weight:500;color:var(--text-faint)">家</span></div>
        <div class="stat-sub">采集成功率 ${indexData.stats.success_rate}%</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">公开货架商品</div>
        <div class="stat-value num">${indexData.stats.raw_items}</div>
        <div class="stat-sub">已归类 ${indexData.stats.matched_items} 条标准报价</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">现货覆盖规格</div>
        <div class="stat-value num">${indexData.stats.active_skus} / ${indexData.skus.length}</div>
        <div class="stat-sub">GPT · Gemini · Claude · Grok</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">最近更新 (北京时间)</div>
        <div class="stat-value num" style="font-size:19px;padding-top:4px">${esc(indexData.generated_cst)}</div>
        <div class="stat-sub">GitHub Actions 每 3 小时同步</div>
      </div>
    </div>

    ${CATEGORIES.map((cat) =>
      renderSkuTableCard(
        cat.full,
        indexData.skus.filter((s) => s.category === cat.id)
      )
    ).join("")}

    <section class="card">
      <div class="prose">
        <h2>下单前必看 3 条避坑要点</h2>
        <ul>
          <li><strong>看清交付形态</strong>：长期自用优先选「自有号直充」，聊天记录与账号控制权在自己手里；成品号与 Team 车位归属权在商家，下单前核对质保天数。</li>
          <li><strong>区分「质保 30 天」与「仅保首登」</strong>：几元到十几元的短效号大多仅保首次登录，掉订不赔，仅适合临时测试。</li>
          <li><strong>核对最终到手价</strong>：本站报价已自动加上各店最低支付通道手续费（多数链动店铺为 3% 买家承担），与结账实付一致。</li>
        </ul>
      </div>
    </section>
  `;

  await writeHtml(
    "index.html",
    layout({
      title: "ChatGPT / Claude / Gemini / Grok 实时卡网比价",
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
      <div class="hero">
        <div>
          <h1>${esc(cat.full)} 实时比价</h1>
          <p>共 ${catSkus.length} 种细分规格，统一按含手续费真实到手价排序。</p>
        </div>
      </div>
      <div class="layout-sidebar">
        <aside class="sidebar">
          <div class="sidebar-title">${esc(cat.name)} 规格目录</div>
          ${catSkus
            .map(
              (s) =>
                `<a class="sidebar-link" href="/sku/${esc(s.sku)}/">
                  <span>${esc(s.name)}</span>
                  <span class="num" style="color:var(--accent);font-weight:600">${s.lowest_price != null ? `¥${Math.round(s.lowest_price)}` : "—"}</span>
                </a>`
            )
            .join("")}
        </aside>
        <div>
          ${renderSkuTableCard(cat.full, catSkus)}
        </div>
      </div>
    `;
    await writeHtml(
      `c/${cat.id}/index.html`,
      layout({
        title: `${cat.full} 卡网比价`,
        description: `${cat.full} 实时卡网比价：覆盖 ${catSkus.map((s) => s.name).join("、")}，按含手续费真实到手价排序。`,
        canonical: `/c/${cat.id}/`,
        activeNav: `cat-${cat.id}`,
        meta: indexData,
        body: catBody,
      })
    );
  }

  // 3. 单品比价页 /sku/<sku>/index.html
  for (const skuSummary of indexData.skus) {
    sitemapUrls.push(`/sku/${skuSummary.sku}/`);
    const skuData = JSON.parse(
      await fs.readFile(path.join(DATA_DIR, "api", "v1", "sku", `${skuSummary.sku}.json`), "utf8")
    );
    const allTags = [...new Set(skuData.offers.flatMap((o) => o.tags || []))];

    const offerRows = skuData.offers
      .map((o, idx) => {
        const shopInfo = shopMap.get(o.shop_id);
        const sellBadge =
          shopInfo && shopInfo.sell_count >= 10000
            ? `<span class="badge badge-blue">销量 ${fmtCount(shopInfo.sell_count)}</span>`
            : shopInfo && shopInfo.sell_count >= 1000
              ? `<span class="badge badge-gray">销量 ${fmtCount(shopInfo.sell_count)}</span>`
              : "";
        const tagHtml = (o.tags || [])
          .map((t) => `<span class="badge ${tagClass(t)}">${esc(t)}</span>`)
          .join("");

        return `<tr data-instock="${o.in_stock ? "1" : "0"}" data-tags="${esc((o.tags || []).join("|"))}" data-text="${esc(o.shop_name + " " + o.title)}">
          <td class="num" style="color:var(--text-faint);font-weight:600">#${idx + 1}</td>
          <td>
            <div style="font-weight:650">${esc(o.shop_name)}</div>
            <div class="tags">${sellBadge} <span class="badge badge-gray">${o.platform.toUpperCase()}</span></div>
          </td>
          <td style="max-width:380px">
            <div style="font-weight:500">${esc(o.title)}</div>
            ${tagHtml ? `<div class="tags">${tagHtml}</div>` : ""}
          </td>
          <td class="num">
            <div class="price-main">${fmtPrice(o.final_price)}</div>
            <div class="price-sub">标价 ¥${o.list_price.toFixed(2)}${o.buyer_pays_fee ? ` + ${o.fee_rate}% 费` : " (免手续费)"}</div>
          </td>
          <td>
            <span class="badge ${o.in_stock ? "badge-green" : "badge-gray"}">${esc(o.stock_label)}</span>
          </td>
          <td style="text-align:right">
            <a class="btn-buy${o.in_stock ? "" : " disabled"}" href="${esc(o.url)}" target="_blank" rel="nofollow noopener noreferrer">${o.in_stock ? "前往店铺 ↗" : "缺货查看"}</a>
          </td>
        </tr>`;
      })
      .join("");

    const skuBody = `
      <div style="margin-bottom:14px;font-size:13px;color:var(--text-faint)">
        <a href="/">首页</a> / <a href="/c/${esc(skuData.category)}/">${esc(skuData.category_name)}</a> / <span style="color:var(--text)">${esc(skuData.name)}</span>
      </div>
      <div class="hero">
        <div>
          <h1>${esc(skuData.name)} 实时比价</h1>
          <p>${esc(skuData.desc)}</p>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">当前最低到手价</div>
          <div class="stat-value num" style="color:var(--accent)">${fmtPrice(skuData.lowest_price)}</div>
          <div class="stat-sub">${skuData.lowest_shop ? esc(skuData.lowest_shop) : "暂无现货"}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">有货均价</div>
          <div class="stat-value num">${fmtPrice(skuData.avg_price)}</div>
          <div class="stat-sub">${skuData.official_cny ? `官方月价 $${skuData.official_usd} ≈ ¥${skuData.official_cny}` : "渠道弹性定价"}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">有货店铺 / 总店铺</div>
          <div class="stat-value num">${skuData.in_stock_shops} / ${skuData.total_shops}</div>
          <div class="stat-sub">共 ${skuData.in_stock_offers} 条在售报价</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">数据更新时间</div>
          <div class="stat-value num" style="font-size:18px;padding-top:5px">${esc(skuData.generated_cst)}</div>
          <div class="stat-sub">到手价 = 标价 + 最低通道费</div>
        </div>
      </div>

      <section class="card">
        <div class="filter-bar">
          <div class="pill-group">
            <button class="pill active" type="button" data-tag-filter="ALL">全部 (${skuData.offers.length})</button>
            ${allTags
              .map(
                (t) =>
                  `<button class="pill" type="button" data-tag-filter="${esc(t)}">${esc(t)}</button>`
              )
              .join("")}
          </div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--text-muted);cursor:pointer">
              <input id="filter-instock" type="checkbox" ${skuData.in_stock_offers > 0 ? "checked" : ""} />
              仅看有货
            </label>
            <input id="filter-kw" class="input-inline" type="search" placeholder="筛选店铺或标题关键词…" />
            <span style="font-size:12.5px;color:var(--text-faint)">显示 <strong id="offer-visible-count">${skuData.offers.length}</strong> 条</span>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>店铺</th>
                <th>商品标题与标签</th>
                <th>真实到手价</th>
                <th>库存</th>
                <th style="text-align:right">直达</th>
              </tr>
            </thead>
            <tbody id="offer-table-body">
              ${offerRows || '<tr><td colspan="6" style="text-align:center;color:var(--text-faint);padding:32px">当前暂无报价数据</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;

    await writeHtml(
      `sku/${skuSummary.sku}/index.html`,
      layout({
        title: `${skuData.name} 比价：最低 ${skuData.lowest_price != null ? `¥${skuData.lowest_price}` : "暂无现货"}`,
        description: `${skuData.name} 全网发卡店铺实时比价，当前 ${skuData.in_stock_shops} 家有货，最低含手续费到手价 ${fmtPrice(skuData.lowest_price)}。`,
        canonical: `/sku/${skuSummary.sku}/`,
        activeNav: `cat-${skuData.category}`,
        meta: indexData,
        body: skuBody,
      })
    );
  }

  // 4. 全部店铺页 /shops/index.html
  const shopsBody = `
    <div class="hero">
      <div>
        <h1>已收录全部店铺 (${shopsData.shops.length} 家)</h1>
        <p>按店铺历史累计销量排序，公开展示所在平台、保证金、支付通道手续费与当前在售商品数。</p>
      </div>
    </div>
    <section class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>店铺名称</th>
              <th>平台</th>
              <th>累计销量</th>
              <th>支付手续费</th>
              <th>有货 / 总商品</th>
              <th style="text-align:right">店铺主页</th>
            </tr>
          </thead>
          <tbody>
            ${shopsData.shops
              .map(
                (s, i) => `<tr>
                  <td class="num" style="color:var(--text-faint)">${i + 1}</td>
                  <td>
                    <div style="font-weight:650">${esc(s.name)}</div>
                    ${s.province ? `<div class="price-sub">${esc(s.province)} · 保证金 ¥${s.deposit_money}</div>` : ""}
                  </td>
                  <td><span class="badge badge-gray">${esc(s.platform.toUpperCase())}</span></td>
                  <td class="num"><strong>${fmtCount(s.sell_count)}</strong></td>
                  <td class="num">${s.buyer_pays_fee ? `买家付 ${s.fee_rate}%` : `<span class="badge badge-green">商家承担 (0%)</span>`}</td>
                  <td class="num"><strong>${s.in_stock_count}</strong> / ${s.item_count}</td>
                  <td style="text-align:right"><a class="btn-buy" href="${esc(s.url)}" target="_blank" rel="nofollow noopener noreferrer">进店 ↗</a></td>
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
      title: `全部收录店铺 (${shopsData.shops.length} 家)`,
      description: `已收录 ${shopsData.shops.length} 家 AI 会员订阅与账号发卡店铺，公开展示销量、手续费与在售商品数。`,
      canonical: "/shops/",
      activeNav: "shops",
      meta: indexData,
      body: shopsBody,
    })
  );

  // 5. 采集状态页 /status/index.html
  const avgLatency =
    shopsData.shops.length > 0
      ? Math.round(
          shopsData.shops.reduce((s, x) => s + (x.latency_ms || 0), 0) / shopsData.shops.length
        )
      : 0;
  const statusBody = `
    <div class="hero">
      <div>
        <h1>公开采集状态</h1>
        <p>透明展示最近一轮自动化巡检的成功率、各店铺响应耗时与异常记录，确保报价真实可核验。</p>
      </div>
    </div>
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">本轮采集成功率</div>
        <div class="stat-value num" style="color:var(--green)">${indexData.stats.success_rate}%</div>
        <div class="stat-sub">${indexData.stats.shops_ok} / ${indexData.stats.shops_configured} 家店铺正常</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">平均单店响应</div>
        <div class="stat-value num">${avgLatency} ms</div>
        <div class="stat-sub">串行礼貌限速，零干扰商户</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">全量巡检耗时</div>
        <div class="stat-value num">${(indexData.duration_ms / 1000).toFixed(1)} s</div>
        <div class="stat-sub">GitHub Actions 自动运行</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">异常店铺数</div>
        <div class="stat-value num">${indexData.stats.shops_failed}</div>
        <div class="stat-sub">连续失败店铺将自动隐藏</div>
      </div>
    </div>
    <section class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>店铺</th>
              <th>平台</th>
              <th>状态</th>
              <th>采集商品数</th>
              <th>响应耗时</th>
            </tr>
          </thead>
          <tbody>
            ${shopsData.shops
              .map(
                (s) => `<tr>
                  <td style="font-weight:600">${esc(s.name)}</td>
                  <td><span class="badge badge-gray">${esc(s.platform.toUpperCase())}</span></td>
                  <td><span class="badge badge-green">正常</span></td>
                  <td class="num">${s.item_count} 件 (${s.in_stock_count} 有货)</td>
                  <td class="num">${s.latency_ms} ms</td>
                </tr>`
              )
              .join("")}
            ${(shopsData.errors || [])
              .map(
                (e) => `<tr>
                  <td style="font-weight:600">${esc(e.name || e.shop_id)}</td>
                  <td><span class="badge badge-gray">${esc((e.platform || "").toUpperCase())}</span></td>
                  <td><span class="badge badge-red">异常</span></td>
                  <td colspan="2" style="color:var(--red);font-size:12.5px">${esc(e.error)}</td>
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
      description: `最近一轮自动化采集成功率 ${indexData.stats.success_rate}%，公开各店铺货架抓取延迟与健康度。`,
      canonical: "/status/",
      activeNav: "status",
      meta: indexData,
      body: statusBody,
    })
  );

  // 6. 选购指南页 /guides/index.html（含 FAQPage JSON-LD 利于 SEO）
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "ChatGPT Plus 直充、成品号和短效号有什么区别？",
        acceptedAnswer: {
          "@type": "Answer",
          text: "直充是开通在你自己的账号上，保留历史对话与账号控制权，最适合长期自用；成品号是商家已开通会员的现成账号，即买即用但归属权在商家；短效号仅几小时到几天有效，多为仅保首登，只适合临时测试。",
        },
      },
      {
        "@type": "Question",
        name: "本站的真实到手价是怎么计算的？",
        acceptedAnswer: {
          "@type": "Answer",
          text: "统一按店内标价加上该店最低人民币支付渠道手续费折算（例如标价 100 元、买家承担 3% 手续费，则到手价为 103.00 元），消除不同店铺手续费承担方式带来的差价假象。",
        },
      },
    ],
  };

  const guidesBody = `
    <div class="hero">
      <div>
        <h1>AI 会员订阅选购与避坑指南</h1>
        <p>买前花 2 分钟看懂交付形态、质保口径与常见翻车点，少交学费。</p>
      </div>
    </div>
    <section class="card">
      <div class="prose">
        <h2>一、四种常见交付方式对照</h2>
        <div class="table-wrap" style="margin:14px 0">
          <table>
            <thead>
              <tr>
                <th>类型</th>
                <th>账号归属</th>
                <th>适合人群</th>
                <th>主要风险与注意项</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>自有号直充</strong></td>
                <td>归你自己</td>
                <td>长期主力使用、需要保留历史记录</td>
                <td>确认商家使用正规支付渠道，避免黑卡代付导致封号或掉订。</td>
              </tr>
              <tr>
                <td><strong>月付成品号</strong></td>
                <td>商家注册</td>
                <td>不想折腾注册、即买即用</td>
                <td>下单前核对是否质保 30 天、是否交付原始邮箱与 2FA 密钥。</td>
              </tr>
              <tr>
                <td><strong>短效 / 日抛号</strong></td>
                <td>商家注册</td>
                <td>临时应急、一次性轻量测试</td>
                <td>绝大多数仅保「首次登录」，后续掉订阅不赔，切勿存放重要资料。</td>
              </tr>
              <tr>
                <td><strong>Team 席位 / 车位</strong></td>
                <td>商家工作区</td>
                <td>需要更高额度、暂不升级 Pro</td>
                <td>管理员随时可移出成员；轮换车位按小时或天切换，注意看清规则。</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2>二、下单前 5 条核对清单</h2>
        <ul>
          <li><strong>看清最终到手价</strong>：部分发卡网结账时会额外加收 2.5%–3% 通道费，本站已自动帮你算进「真实到手价」。</li>
          <li><strong>别被「¥1 引流价」误导</strong>：很多店把缺货或低价测试项挂在首页拉低展示价，比价时请开启「仅看有货」。</li>
          <li><strong>核对质保期限</strong>：整月使用务必选明确标注「质保 30 天 / 翻车按天退」的规格。</li>
          <li><strong>注意账号使用环境</strong>：Claude、Gemini 对代理 IP 纯净度要求较高，尽量使用固定、干净的住宅或低风控节点，避免频繁切换国家。</li>
          <li><strong>不要存放敏感隐私</strong>：任何第三方非官方渠道获取的成品号与拼车号，都不建议上传公司机密或个人敏感信息。</li>
        </ul>

        <div class="callout">
          <strong>客观提示：</strong>OpenAI、Anthropic、Google 等官方服务条款均禁止共享或转售账号。如有条件，通过官方渠道使用本人合规支付方式直接订阅始终是最安全的选择。
        </div>
      </div>
    </section>
  `;
  await writeHtml(
    "guides/index.html",
    layout({
      title: "AI 订阅选购与避坑指南",
      description: "ChatGPT Plus 直充、成品号、短效号与 Team 席位区别对照，及下单前 5 条避坑核对清单。",
      canonical: "/guides/",
      activeNav: "guides",
      meta: indexData,
      body: guidesBody,
      jsonLd: faqLd,
    })
  );

  // 7. 关于与声明页 /about/index.html
  const aboutBody = `
    <div class="hero">
      <div>
        <h1>关于 ${SITE_NAME} (wuxian66.com)</h1>
        <p>专注于客观、透明的 AI 会员订阅与发卡网公开货架比价。</p>
      </div>
    </div>
    <section class="card">
      <div class="prose">
        <h2>排序与价格口径</h2>
        <p>本站通过自动化程序定时读取各公开在售店铺的货架标价、实时库存与支付通道费率，统一按以下公式计算<strong>真实到手价</strong>：</p>
        <div class="callout"><strong>真实到手价 = 店内标价 × (1 + 买家承担的最低人民币支付手续费率)</strong></div>
        <p>比价列表严格遵循<strong>「有货优先、到手价由低到高」</strong>原则。任何商业合作、推广返佣均不参与自然排名计算。</p>

        <h2>开放数据与 AI 友好</h2>
        <ul>
          <li>大模型实时行情索引：<a href="/llms.txt" style="color:var(--accent)">/llms.txt</a></li>
          <li>全站 JSON 汇总接口：<a href="/api/v1/index.json" style="color:var(--accent)">/api/v1/index.json</a></li>
          <li>店铺目录接口：<a href="/api/v1/shops.json" style="color:var(--accent)">/api/v1/shops.json</a></li>
        </ul>

        <h2>免责声明</h2>
        <p>本站仅提供第三方公开货架信息的聚合展示与价格参考，不直接销售任何账号、卡密或充值服务，不介入任何交易资金流，亦不对任何第三方店铺的履约能力、账号稳定性或售后服务作出担保。请在下单前自行核实商家信誉与售后条款，并遵守相关 AI 服务商的使用条款。</p>
      </div>
    </section>
  `;
  await writeHtml(
    "about/index.html",
    layout({
      title: "关于与免责声明",
      description: "无限 AI 比价 (wuxian66.com) 的价格计算口径、客观排序原则与免责声明。",
      canonical: "/about/",
      activeNav: "about",
      meta: indexData,
      body: aboutBody,
    })
  );

  // 8. 生成 search-index.json（供 ⌘K 站内搜索）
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
      sub: `${s.platform.toUpperCase()} · 销量 ${fmtCount(s.sell_count)} · ${s.in_stock_count} 件有货`,
      price: "",
      url: s.url,
    })),
  ];
  await fs.writeFile(
    path.join(DIST_DIR, "search-index.json"),
    JSON.stringify(searchIndex),
    "utf8"
  );

  // 9. 生成 robots.txt 与 sitemap.xml
  await fs.writeFile(
    path.join(DIST_DIR, "robots.txt"),
    `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`,
    "utf8"
  );
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (u) =>
      `  <url><loc>${SITE_URL}${u}</loc><lastmod>${indexData.generated_at.slice(0, 10)}</lastmod></url>`
  )
  .join("\n")}
</urlset>
`;
  await fs.writeFile(path.join(DIST_DIR, "sitemap.xml"), sitemapXml, "utf8");

  console.log(
    `[BUILD OK] Generated ${sitemapUrls.length} HTML pages + search-index.json + sitemap.xml + llms.txt + API JSON into dist/`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
