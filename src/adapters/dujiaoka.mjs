/**
 * 仅请求公开静态首页，不执行脚本。config/shops.json 示例
 * {"id":"demo","platform":"dujiaoka","url":"https://shop.example/","note":"示例店","fee_rate":0}
 * fee_rate 为已核实的买家最低手续费百分比，省略时仅按标价估算。
 */
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", yen: "¥" };
const decode = value => value.replace(/&(#[xX][\da-f]+|#\d+|\w+);/gi, (raw, name) => {
  if (!name.startsWith("#")) return entities[name] ?? raw;
  const cp = Number(name.slice(1).replace(/^x/i, "0x"));
  return cp <= 0x10ffff ? String.fromCodePoint(cp) : raw;
});

// Keep nesting so a buy button can use sibling fields without borrowing another card's price.
function parseTree(html) {
  const root = { children: [] };
  const stack = [root];
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style|del|s)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  for (const [token, close, tag, attrs] of clean.matchAll(/<(\/?)([\w-]+)((?:[^"'<>]|"[^"]*"|'[^']*')*)>|[^<]+/g)) {
    const parent = stack.at(-1);
    if (!tag) {
      parent.children.push(decode(token));
      continue;
    }
    const name = tag.toLowerCase();
    if (close) {
      const i = stack.map(n => n.tag).lastIndexOf(name);
      if (i > 0) stack.length = i;
      continue;
    }
    const a = Object.create(null);
    for (const [, key, d, s, bare] of attrs.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      a[key.toLowerCase()] = decode(d ?? s ?? bare);
    }
    const node = { tag: name, a, children: [] };
    parent.children.push(node);
    if (!/^(img|br|hr|meta|link|input|source|wbr)$/.test(name) && !attrs.endsWith("/")) stack.push(node);
  }
  return root;
}

export function parseDujiaoka(html, cfg) {
  const base = new URL(cfg.url);
  const items = new Map();
  const rate = Number(cfg.fee_rate ?? 0);
  if (!Number.isFinite(rate) || rate < 0) throw new Error("Invalid fee_rate");

  function add(id, title, price, count, available, url, category = "") {
    if (!title || !(Number.isFinite(price) && price > 0)) return;
    const previous = items.get(id);
    if (previous && previous.stock_label !== "库存未知") return;
    items.set(id, {
      shop_id: cfg.id, shop_name: cfg.note || cfg.name || base.hostname,
      platform: "dujiaoka", goods_key: id, title, category_raw: category,
      list_price: price, fee_rate: rate, fee_unknown: cfg.fee_rate == null, buyer_pays_fee: rate > 0,
      final_price: Number((price * (1 + rate / 100)).toFixed(2)), pay_mode: "rmb",
      stock_count: count, in_stock: available,
      stock_label: count === null ? (available ? "在售" : "库存未知") : count ? "库存 " + count : "缺货",
      url,
    });
  }

  // Luna embeds a JSON array in goodsMsg and constructs the DOM client-side.
  const embedded = html.match(/\bgoodsMsg\s*=\s*(\[[\s\S]*?\])\s*;/);
  if (embedded) {
    const groups = JSON.parse(embedded[1]);
    for (const group of groups) {
      for (const g of group.goods || []) {
        if (!/^\d+$/.test(g.id)) continue;
        const count = Number(g.in_stock);
        add(String(g.id), g.gd_name?.trim(), Number(g.actual_price), Number.isFinite(count) ? count : null,
          count > 0, new URL("/buy/" + g.id, base).href, group.gp_name || "");
      }
    }
    if (items.size) return [...items.values()];
  }

  function visit(node) {
    if (typeof node === "string") return { text: node };
    const fields = {};
    const links = new Set();
    const a = node.a || {};
    const classes = a.class || "";
    const href = a.href || a["data-url"] || a.onclick?.match(/['"]([^'"]*\/buy\/\d+[^'"]*)['"]/)?.[1];
    if (href) {
      try {
        const u = new URL(href, base);
        if (u.origin === base.origin && /\/buy\/\d+\/?$/.test(u.pathname)) links.add(u.href);
      } catch { /* Ignore invalid navigation links. */ }
    }
    const text = node.children.map(child => {
      const part = visit(child);
      for (const link of part.links || []) links.add(link);
      Object.assign(fields, part.fields);
      return part.text;
    }).join(" ").replace(/\s+/g, " ").trim();
    const title = a["data-name"] || a["data-title"] || a.title ||
      (/(?:^|\s)(?:(?:goods?|gd|product|card|item)[-_])?(?:name|title)(?:\s|$)/i.test(classes) || (/^h[1-6]$/.test(node.tag) && !/库存|stock|[¥￥]/i.test(text)) ? text : "");
    if (title && !/^(购买|立即购买|去购买|购买商品)$/.test(title)) fields.title = title;
    if (node.tag === "a" && text && !/购买|下单|库存|[¥￥]/.test(text)) fields.linkText = text;
    if (node.tag === "img" && a.alt) fields.alt = a.alt;
    if (a["data-price"] || /price/i.test(classes)) fields.price = a["data-price"] || text;
    if (a["data-stock"] || /stock|inventory/i.test(classes)) fields.stock = a["data-stock"] || text;
    if (node.tag === "button" && /btn-outline-success/.test(classes)) fields.price = text;
    // Hyper renders two copies (all and per category). Sold-out cards have no product URL.
    const hyper = node.tag === "a" && /\bhome-card\b/.test(classes);
    if (hyper && /sell_out_tip/.test(a.onclick)) {
      const price = Number(fields.price?.match(/[\d.]+/)?.[0]);
      add("sold:" + fields.title + ":" + price, fields.title, price, 0, false, base.href);
    }
    if (links.size !== 1) return { text, links, fields };

    const [url] = links;
    const id = new URL(url).pathname.match(/\/buy\/(\d+)/)[1];
    const amount = fields.price?.match(/[\d,]+(?:\.\d+)?/)?.[0] ??
      text.match(/[¥￥]\s*([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*元/)?.slice(1).find(Boolean);
    const price = Number(amount?.replaceAll(",", ""));
    const stock = fields.stock?.match(/\d+/)?.[0] ?? text.match(/(?:库存|剩余|余量|余货|剩下|stock)\s*[:：]?\s*(\d+)/i)?.[1];
    const sold = /售[罄完]|缺货|无货|已售空|sold out|out of stock/i.test(text);
    const count = sold ? 0 : stock == null ? null : Number(stock);
    const available = count === null ? hyper || /有货|充足|无限|现货|在售|in stock/i.test(text) : count > 0;
    const label = fields.title || fields.linkText || fields.alt ||
      text.split(/库存|剩余|[¥￥]|已售|售罄|缺货|(?:\d+\.)?\d+元/)[0].replace(/^(自动发货|手动发货|自动|手动)\s*/, "").trim();
    add(id, label, price, count, available, url);
    return { text, links, fields };
  }
  visit(parseTree(html));
  return [...items.values()];
}

export async function scrapeDujiaokaShop(cfg) {
  const start = Date.now();
  const response = await fetch(cfg.url, { signal: AbortSignal.timeout(15000), headers: { Accept: "text/html" } });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const items = parseDujiaoka(await response.text(), { ...cfg, url: response.url || cfg.url });
  if (!items.length) throw new Error("未识别独角数卡静态商品，请核对首页模板");
  const first = items[0];
  return {
    shop: {
      id: cfg.id, platform: "dujiaoka", name: first.shop_name, url: cfg.url,
      sell_count: null, fee_rate: first.fee_rate, fee_unknown: first.fee_unknown, buyer_pays_fee: first.buyer_pays_fee,
      item_count: items.length, in_stock_count: items.filter(i => i.in_stock).length,
      latency_ms: Date.now() - start, status: "ok",
    },
    items,
  };
}
