import fs from "node:fs/promises";

export const beijingDay = (time = Date.now()) =>
  new Date(new Date(time).getTime() + 8 * 3600000).toISOString().slice(0, 10);

export function recent(points, days, end) {
  const cutoff = Date.parse(end) - (days - 1) * 86400000;
  return points.filter(p => p.date <= end && Date.parse(p.date) >= cutoff)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Keep the last successful snapshot of each Beijing day. A stockout is never a zero price.
export function recordDay(history, skus, date = beijingDay()) {
  for (const s of skus) {
    const prior = (history[s.sku] || []).filter(p => p.date !== date);
    prior.push({ date, min: s.lowest_price, avg: s.avg_price, shops: s.in_stock_shops });
    history[s.sku] = prior;
  }
  for (const sku of Object.keys(history)) {
    history[sku] = recent(history[sku], 30, date);
    if (!history[sku].length) delete history[sku];
  }
  return history;
}

export async function loadHistory(file, snapshot) {
  let history = {};
  try {
    history = JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (!history || Array.isArray(history)) history = {};
  if (!Object.values(history).some(points => points.length)) recordDay(history, snapshot.skus);
  return history;
}

export async function saveHistory(file, history) {
  await fs.writeFile(file + ".tmp", JSON.stringify(history, null, 2) + "\n");
  await fs.rename(file + ".tmp", file);
}
