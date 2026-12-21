const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function fetchCatalog(url, options = {}) {
  const endpoint = new URL(url).pathname;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...options,
      headers: { Accept: "application/json", ...options.headers },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      await res.body?.cancel();
      if ((res.status === 403 || res.status === 429) && attempt < 3) {
        await sleep(3000 * 2 ** attempt);
        continue;
      }
      throw new Error(`HTTP ${res.status} on ${endpoint}`);
    }
    const text = (await res.text()).trimStart();
    if (text.startsWith("<")) throw new Error(`HTML/WAF response on ${endpoint}`);
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Non-JSON response on ${endpoint}`);
    }
  }
}

export function buyerFee(value) {
  const rate = Number(value ?? 0);
  if (!Number.isFinite(rate) || rate < 0) throw new Error("Invalid fee_rate");
  return { fee_rate: rate, fee_unknown: value == null, buyer_pays_fee: rate > 0 };
}

export function catalogItem(shop, { id, name, category, price, stock, unlimited = false, url }) {
  const title = String(name ?? "").trim();
  const amount = Number(price);
  if (id == null || !String(id).trim() || !title || !Number.isFinite(amount) || amount <= 0) return null;
  const quantity = stock == null || stock === "" ? NaN : Number(stock);
  const count = Number.isFinite(quantity) && quantity >= 0 ? quantity : null;
  return {
    shop_id: shop.id, shop_name: shop.name, platform: shop.platform,
    goods_key: String(id), title, category_raw: category || "",
    list_price: amount, fee_rate: shop.fee_rate, fee_unknown: shop.fee_unknown,
    buyer_pays_fee: shop.buyer_pays_fee,
    final_price: Number((amount * (1 + shop.fee_rate / 100)).toFixed(2)), pay_mode: "rmb",
    stock_count: count, in_stock: count === null ? unlimited : count > 0,
    stock_label: count === null ? (unlimited ? "在售" : "库存未知") : count ? "库存 " + count : "缺货",
    url,
  };
}

export function catalogResult(shop, items) {
  return {
    shop: {
      ...shop, item_count: items.length, in_stock_count: items.filter(i => i.in_stock).length,
      status: "ok",
    },
    items,
  };
}
