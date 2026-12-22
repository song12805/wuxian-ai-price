import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scrapeLdxpShop } from "./adapters/ldxp.mjs";
import { scrapeDujiaokaShop } from "./adapters/dujiaoka.mjs";
import { scrape16688Shop } from "./adapters/s16688.mjs";
import { scrapeAcgfakaShop } from "./adapters/acgfaka.mjs";
import { outbound } from "./outbound.mjs";
import { beijingDay, loadHistory, recordDay, saveHistory } from "./history.mjs";
import { classifyItem } from "./classifier.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "data");
const API_DIR = path.join(OUT_DIR, "api", "v1");
const SKU_DIR = path.join(API_DIR, "sku");

const ADAPTERS = {
  ldxp: scrapeLdxpShop,
  dujiaoka: scrapeDujiaokaShop,
  "16688": scrape16688Shop,
  acgfaka: scrapeAcgfakaShop,
};

const USD_TO_CNY = 7.25;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseOptions(args) {
  let platform, delay = 600, topOnly = false, newOnly = false;
  for (const arg of args) {
    if (arg.startsWith("--platform=")) {
      platform = arg.slice("--platform=".length);
      if (!Object.hasOwn(ADAPTERS, platform)) throw new Error("Unsupported platform: " + platform);
    } else if (/^--delay=\d+$/.test(arg)) {
      delay = Number(arg.slice("--delay=".length));
      if (delay > 2147483647) throw new Error("Delay exceeds timer limit");
    } else if (arg === "--top-only") {
      topOnly = true;
    } else if (arg === "--new-only") {
      newOnly = true;
    } else {
      throw new Error("Invalid scrape option: " + arg);
    }
  }
  return { platform, delay, topOnly, newOnly };
}

/**
 * 低价优先采集规则：
 * 1. 读取上次采集快照，统计每家店在各 SKU 有货报价中进入前 3 名的次数（#1 +10分、#2 +5分、#3 +3分）；
 * 2. 手动标记 priority: "high" 的店铺 +100 分；
 * 3. 按低价权重降序排列采集队列，确保低价源头店铺始终最先刷新；
 * 4. 传入 --top-only 时仅极速复查低价前 3 店铺，其余店铺由保底合并逻辑自动保留。
 */
async function prioritizeTargets(targets, skuRules) {
  const scores = new Map();
  const top1Counts = new Map();
  const top3Counts = new Map();

  for (const rule of skuRules) {
    const snap = await readSnapshot(path.join(SKU_DIR, `${rule.sku}.json`));
    if (!snap || !Array.isArray(snap.offers)) continue;
    const seenShops = [];
    for (const o of snap.offers) {
      if (!o.in_stock || seenShops.includes(o.shop_id)) continue;
      seenShops.push(o.shop_id);
      const rank = seenShops.length;
      const pts = rank === 1 ? 10 : rank === 2 ? 5 : 3;
      scores.set(o.shop_id, (scores.get(o.shop_id) || 0) + pts);
      top3Counts.set(o.shop_id, (top3Counts.get(o.shop_id) || 0) + 1);
      if (rank === 1) top1Counts.set(o.shop_id, (top1Counts.get(o.shop_id) || 0) + 1);
      if (rank >= 3) break;
    }
  }

  const priorShops = await readSnapshot(path.join(API_DIR, "shops.json"));
  const sellMap = new Map((priorShops?.shops || []).map((s) => [s.id, Number(s.sell_count || 0)]));

  const ranked = targets.map((cfg, idx) => {
    const manualBonus = cfg.priority === "high" ? 100 : 0;
    const score = (scores.get(cfg.id) || 0) + manualBonus;
    return {
      cfg,
      idx,
      score,
      top1: top1Counts.get(cfg.id) || 0,
      top3: top3Counts.get(cfg.id) || 0,
      sell: sellMap.get(cfg.id) || 0,
    };
  });

  ranked.sort((a, b) => b.score - a.score || b.sell - a.sell || a.idx - b.idx);
  return ranked;
}

async function readSnapshot(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

// Only reuse configured shops without a fresh result. Keep their original SKU assignments.
async function restoreSnapshot(config, shops, buckets, errors) {
  const pending = new Map(config.map(cfg => [cfg.id, cfg.platform]));
  for (const shop of shops) pending.delete(shop.id);
  if (!pending.size) return;
  const prior = await readSnapshot(path.join(API_DIR, "shops.json"));
  if (!prior) return;
  const failed = new Set(errors.map(e => e.shop_id));
  const restored = new Set();
  for (const shop of prior.shops) {
    if (!pending.has(shop.id) || pending.get(shop.id) !== shop.platform) continue;
    shops.push({
      ...shop, status: failed.has(shop.id) ? "fallback" : "skipped",
      last_success_at: shop.last_success_at || prior.generated_at,
    });
    restored.add(shop.id);
    pending.delete(shop.id);
  }
  if (!restored.size) return;
  for (const bucket of buckets.values()) {
    const previous = await readSnapshot(path.join(SKU_DIR, bucket.sku + ".json"));
    if (!previous) continue;
    for (const offer of previous.offers) {
      if (restored.has(offer.shop_id)) bucket.offers.push(offer);
    }
  }
}

async function main() {
  const startedAll = Date.now();
  const { platform, delay, topOnly, newOnly } = parseOptions(process.argv.slice(2));
  const shopsCfg = JSON.parse(
    await fs.readFile(path.join(ROOT, "config", "shops.json"), "utf8")
  );
  const skuRules = JSON.parse(
    await fs.readFile(path.join(ROOT, "config", "skus.json"), "utf8")
  );

  const filtered = shopsCfg.filter(cfg => !platform || cfg.platform === platform);
  if (!filtered.length) throw new Error("No configured shops for " + (platform || "this run"));

  let targets;
  if (newOnly) {
    const prior = await readSnapshot(path.join(API_DIR, "shops.json"));
    const known = new Set((prior?.shops || []).map((s) => s.id));
    targets = filtered.filter((cfg) => !known.has(cfg.id));
    if (!targets.length) throw new Error("No new shops to scrape.");
    console.log(`[NEW-ONLY] 增量采集 ${targets.length} 家新增店铺（其余 ${known.size} 家自动保留最新快照）`);
  } else {
    const ranked = await prioritizeTargets(filtered, skuRules);
    const priorityCount = ranked.filter((r) => r.score > 0).length;
    const selected = topOnly && priorityCount > 0 ? ranked.filter((r) => r.score > 0) : ranked;
    targets = selected.map((r) => r.cfg);
    console.log(
      `[PRIORITY] 低价优先队列已排序：${priorityCount} 家低价源头店置顶（本轮采集 ${targets.length}/${filtered.length} 家${topOnly ? "，仅低价复查模式" : ""}）`
    );
  }
  const shops = [];
  const allItems = [];
  const errors = [];

  for (const [i, cfg] of targets.entries()) {
    if (i && delay) await sleep(delay);
    try {
      if (!Object.hasOwn(ADAPTERS, cfg.platform)) throw new Error("Unsupported platform: " + cfg.platform);
      const adapter = ADAPTERS[cfg.platform];
      const res = await adapter(cfg);
      const items = res.items.map(item => outbound(item, cfg));
      shops.push(outbound(res.shop, cfg));
      for (const item of items) allItems.push(item);
      console.log(
        `[OK] ${res.shop.name} (${cfg.platform}) — ${res.items.length} items (${res.shop.in_stock_count} in stock), fee ${res.shop.fee_rate}%, ${res.shop.latency_ms}ms`
      );
    } catch (err) {
      errors.push({ shop_id: cfg.id, token: cfg.token, platform: cfg.platform, name: cfg.note || cfg.id, error: err.message });
      console.error(`[FAIL] ${cfg.id}: ${err.message}`);
    }
  }

  if (shops.length === 0) {
    throw new Error("All shops failed to scrape; aborting to preserve existing data.");
  }

  const succeeded = shops.length;

  const skuBuckets = new Map();
  for (const rule of skuRules) {
    skuBuckets.set(rule.sku, {
      sku: rule.sku,
      category: rule.category,
      category_name: rule.category_name,
      name: rule.name,
      desc: rule.desc || "",
      official_usd: rule.official_usd,
      official_cny: rule.official_usd ? Number((rule.official_usd * USD_TO_CNY).toFixed(0)) : null,
      offers: [],
    });
  }

  for (const item of allItems) {
    const match = classifyItem(item, skuRules);
    if (!match) continue;
    skuBuckets.get(match.sku).offers.push({
      ...item,
      tags: match.tags,
    });
  }

  await restoreSnapshot(shopsCfg, shops, skuBuckets, errors);
  shops.sort((a, b) => b.sell_count - a.sell_count);
  const rawCount = shops.reduce((sum, shop) => sum + shop.item_count, 0);
  const matchedCount = [...skuBuckets.values()].reduce((sum, bucket) => sum + bucket.offers.length, 0);
  const skuSummaries = [];
  await fs.mkdir(SKU_DIR, { recursive: true });

  const generatedAt = new Date().toISOString();
  const generatedCst = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());

  for (const bucket of skuBuckets.values()) {
    bucket.offers.sort((a, b) => {
      if (a.in_stock !== b.in_stock) return a.in_stock ? -1 : 1;
      return a.final_price - b.final_price;
    });

    const inStockOffers = bucket.offers.filter((o) => o.in_stock);
    const inStockShops = new Set(inStockOffers.map((o) => o.shop_id));
    const totalShops = new Set(bucket.offers.map((o) => o.shop_id));
    const lowest = inStockOffers[0] || null;
    const avgPrice =
      inStockOffers.length > 0
        ? Number(
            (
              inStockOffers.reduce((sum, o) => sum + o.final_price, 0) /
              inStockOffers.length
            ).toFixed(2)
          )
        : null;

    let savePercent = null;
    if (lowest && bucket.official_cny && lowest.final_price < bucket.official_cny) {
      savePercent = Math.round((1 - lowest.final_price / bucket.official_cny) * 100);
    }

    const summary = {
      sku: bucket.sku,
      category: bucket.category,
      category_name: bucket.category_name,
      name: bucket.name,
      desc: bucket.desc,
      official_usd: bucket.official_usd,
      official_cny: bucket.official_cny,
      lowest_price: lowest ? lowest.final_price : null,
      lowest_shop: lowest ? lowest.shop_name : null,
      lowest_url: lowest ? lowest.url : null,
      avg_price: avgPrice,
      save_percent: savePercent,
      in_stock_shops: inStockShops.size,
      total_shops: totalShops.size,
      in_stock_offers: inStockOffers.length,
      total_offers: bucket.offers.length,
    };
    skuSummaries.push(summary);

    await fs.writeFile(
      path.join(SKU_DIR, `${bucket.sku}.json`),
      JSON.stringify(
        {
          generated_at: generatedAt,
          generated_cst: generatedCst,
          ...summary,
          offers: bucket.offers,
        },
        null,
        2
      ),
      "utf8"
    );
  }

  const indexPayload = {
    generated_at: generatedAt,
    generated_cst: generatedCst,
    duration_ms: Date.now() - startedAll,
    stats: {
      shops_configured: shopsCfg.length,
      shops_attempted: targets.length,
      shops_ok: succeeded,
      shops_failed: errors.length,
      shops_available: shops.length,
      shops_fallback: shops.filter(shop => shop.status === "fallback").length,
      success_rate: Number(((succeeded / targets.length) * 100).toFixed(1)),
      raw_items: rawCount,
      matched_items: matchedCount,
      active_skus: skuSummaries.filter((s) => s.in_stock_offers > 0).length,
    },
    skus: skuSummaries,
    errors,
  };

  await fs.writeFile(
    path.join(API_DIR, "index.json"),
    JSON.stringify(indexPayload, null, 2),
    "utf8"
  );
  await fs.writeFile(
    path.join(API_DIR, "shops.json"),
    JSON.stringify({ generated_at: generatedAt, generated_cst: generatedCst, shops, errors }, null, 2),
    "utf8"
  );

  const historyFile = path.join(OUT_DIR, "history.json");
  const history = await loadHistory(historyFile, indexPayload);
  await saveHistory(historyFile, recordDay(history, skuSummaries, beijingDay(generatedAt)));

  // 生成 llms.txt（供大模型 / AI 搜索直接读取）
  const llmsLines = [
    "# 无限 AI 比价 (Wuxian AI Price) - 实时订阅与卡网到手价索引",
    "",
    `> 更新时间：${generatedCst} (北京时间) | 覆盖 ${shops.length} 家在售店铺、${rawCount} 件公开货架商品，统一按「标价 + 最低人民币支付手续费」折算真实到手价，有货优先排序。`,
    "",
    "## 实时最低到手价速查",
    "",
  ];
  for (const s of skuSummaries) {
    if (s.lowest_price != null) {
      const off = s.official_usd ? `；官方月价 $${s.official_usd}（约 ¥${s.official_cny}）` : "";
      llmsLines.push(
        `- **${s.name}** (\`/sku/${s.sku}/\`): 最低到手价 ¥${s.lowest_price}（${s.lowest_shop}），均价 ¥${s.avg_price}，${s.in_stock_shops}/${s.total_shops} 家店有货${off}`
      );
    }
  }
  llmsLines.push(
    "",
    "## 开放数据接口",
    "- 全站汇总：`/api/v1/index.json`",
    "- 店铺目录与采集状态：`/api/v1/shops.json`",
    "- 单品明细：`/api/v1/sku/{sku}.json`",
    ""
  );
  await fs.writeFile(path.join(OUT_DIR, "llms.txt"), llmsLines.join("\n"), "utf8");

  console.log("\n=== 采集汇总 ===");
  console.log(
    `成功店铺: ${succeeded}/${targets.length} (${indexPayload.stats.success_rate}%) | 失败回退: ${indexPayload.stats.shops_fallback} | 合并后店铺: ${shops.length} | 原始商品: ${rawCount} | 归类成功: ${matchedCount} | 耗时: ${indexPayload.duration_ms}ms`
  );
  for (const s of skuSummaries) {
    console.log(
      `  - ${s.name.padEnd(22, " ")} | 最低: ${s.lowest_price != null ? `¥${s.lowest_price} (${s.lowest_shop})` : "暂无现货"} | 有货: ${s.in_stock_shops}/${s.total_shops} 店 (${s.in_stock_offers} 件)`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
