// Snapshots are ordered by availability and then final price. Always start
// from that order, even after variants have been moved next to their shop.
export function selectOffers(offers, { stockOnly = false, merge = true, tags = [], query = "" } = {}) {
  const rows = new Map();
  const shops = new Map();
  let count = 0;
  for (const offer of offers) {
    if (stockOnly && !offer.in_stock) continue;
    if (!tags.every(tag => offer.tags.includes(tag))) continue;
    if (query && !matches(offer.text, query)) continue;

    count++;
    const first = shops.get(offer.shop_id);
    if (merge && first) {
      first.variants.push(offer);
      continue;
    }
    const entry = { rank: rows.size + 1, variants: [] };
    rows.set(offer, entry);
    shops.set(offer.shop_id, entry);
  }
  return { rows, count, shopCount: shops.size };
}

export function matches(text, query) {
  const haystack = text.toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(term => haystack.includes(term));
}

export function variantLabel(count, open = false) {
  return open ? "收起同店款式 ▴" : `同店还有 ${count} 款 ▾`;
}
