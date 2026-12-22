import { buyerFee, catalogItem, catalogResult, fetchCatalog } from "./catalog.mjs";

const ORIGIN = "https://www.16688.com.cn";
const LIMIT = 100;

function shopNumber(cfg) {
  const value = cfg.shop_no ?? cfg.shopNo ?? cfg.token;
  if (value == null || !String(value).trim()) throw new Error("Missing 16688 shop_no");
  return String(value).trim();
}

const shopUrl = no => `${ORIGIN}/shop/${encodeURIComponent(no)}`;

export function normalize16688Shop(detail, goodsList, shopCfg) {
  const no = shopNumber(shopCfg);
  const shop = {
    id: shopCfg.id, platform: "16688", shop_no: no,
    name: detail.shop_name || detail.name || detail.title || shopCfg.note || no,
    url: shopUrl(no),
    sell_count: Number(detail.sales_count ?? detail.sell_count ?? 0),
    deposit_money: Number(detail.deposit_money ?? detail.deposit ?? 0),
    // Platform fees are not a buyer surcharge unless explicitly configured.
    ...buyerFee(shopCfg.fee_rate ?? 0),
  };
  const items = [];
  for (const g of goodsList) {
    const stock = g.stock_available_quantity;
    const item = catalogItem(shop, {
      id: g.goods_no, name: g.name, price: g.price, category: g.category_name,
      stock, unlimited: stock === null || Number(stock) < 0,
      url: `${ORIGIN}/goods/${encodeURIComponent(g.goods_no)}`,
    });
    if (item) items.push({ ...item, goods_category_no: g.goods_category_no });
  }
  return catalogResult(shop, items);
}

export async function scrape16688Shop(shopCfg) {
  const start = Date.now();
  const no = shopNumber(shopCfg);
  async function post(path, params = {}) {
    const json = await fetchCatalog(ORIGIN + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Origin: ORIGIN,
        Referer: shopUrl(no),
      },
      body: JSON.stringify({ shop_no: no, ...params }),
    });
    if (json?.code !== 1 || !json.data || typeof json.data !== "object" || Array.isArray(json.data)) {
      throw new Error(`16688 API error on ${path}: ${json?.msg || "invalid response"}`);
    }
    return json.data;
  }

  const detail = await post("/shopApi/shop/detail");
  const goods = new Map();
  let total;
  for (let page = 1; ; page++) {
    const data = await post("/shopApi/goods/list", { page, limit: LIMIT });
    if (!Array.isArray(data.list)) throw new Error("Invalid 16688 goods list");
    if (data.total != null) total = Number(data.total);
    const before = goods.size;
    for (const g of data.list) {
      if (g.goods_no == null) throw new Error("Missing 16688 goods_no");
      goods.set(String(g.goods_no), g);
    }
    if (Number.isFinite(total) ? goods.size >= total : data.list.length !== LIMIT) break;
    if (goods.size === before) throw new Error("Incomplete or repeated 16688 page");
  }
  const result = normalize16688Shop(detail, goods.values(), shopCfg);
  result.shop.latency_ms = Date.now() - start;
  return result;
}
