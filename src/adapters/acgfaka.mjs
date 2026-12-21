import { buyerFee, catalogItem, catalogResult, fetchCatalog } from "./catalog.mjs";

function shopInfo(cfg) {
  const base = new URL(cfg.url ?? cfg.baseUrl ?? cfg.base_url);
  if (!["https:", "http:"].includes(base.protocol) || base.search || base.hash) {
    throw new Error("Invalid ACG Faka base URL");
  }
  return {
    id: cfg.id, platform: "acgfaka", name: cfg.note || cfg.name || base.hostname,
    url: base.href.replace(/\/+$/, ""), sell_count: null, ...buyerFee(cfg.fee_rate),
  };
}

export function normalizeAcgfakaItems(categories, goodsByCat, shopCfg) {
  const shop = shopInfo(shopCfg);
  const items = [];
  for (const cat of categories) {
    const goods = goodsByCat instanceof Map ? goodsByCat.get(cat.id) : goodsByCat[cat.id];
    for (const g of goods ?? []) {
      const item = catalogItem(shop, {
        id: g.id, name: g.name, price: g.price, category: cat.name,
        stock: g.card_count ?? g.stock,
        url: `${shop.url}/?cid=${encodeURIComponent(cat.id)}&mid=${encodeURIComponent(g.id)}`,
      });
      if (item) items.push({ ...item, delivery_way: g.delivery_way });
    }
  }
  return items;
}

export async function scrapeAcgfakaShop(shopCfg) {
  const start = Date.now();
  const shop = shopInfo(shopCfg);
  async function list(path) {
    const json = await fetchCatalog(`${shop.url}/user/api/index/${path}`, { method: "GET" });
    const rows = json?.data?.list ?? json?.data;
    if (!Array.isArray(rows) || (json.code != null && ![1, 200].includes(Number(json.code)))) {
      throw new Error(`ACG Faka API error on ${path}: ${json?.msg || "invalid response"}`);
    }
    return rows;
  }

  const categories = await list("data");
  const goodsByCat = new Map();
  for (const cat of categories) {
    if (cat.id == null) throw new Error("Missing ACG Faka category id");
    goodsByCat.set(cat.id, await list("commodity?classificationId=" + encodeURIComponent(cat.id)));
  }
  const items = normalizeAcgfakaItems(categories, goodsByCat, shopCfg);
  return catalogResult({ ...shop, latency_ms: Date.now() - start }, items);
}
