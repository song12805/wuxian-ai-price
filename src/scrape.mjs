import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scrapeLdxpShop } from "./adapters/ldxp.mjs";
import { scrapeDujiaokaShop } from "./adapters/dujiaoka.mjs";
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
};

const USD_TO_CNY = 7.25;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const startedAll = Date.now();
  const shopsCfg = JSON.parse(
    await fs.readFile(path.join(ROOT, "config", "shops.json"), "utf8")
  );
  const skuRules = JSON.parse(
    await fs.readFile(path.join(ROOT, "config", "skus.json"), "utf8")
  );

  const shops = [];
  const allItems = [];
  const errors = [];

  for (const cfg of shopsCfg) {
    const adapter = ADAPTERS[cfg.platform];
    if (!adapter) {
      errors.push({ shop_id: cfg.id, platform: cfg.platform, error: `Unsupported platform: ${cfg.platform}` });
      continue;
    }
    try {
      const res = await adapter(cfg);
      const items = res.items.map(item => outbound(item, cfg));
      shops.push(outbound(res.shop, cfg));
      allItems.push(...items);
      console.log(
        `[OK] ${res.shop.name} (${cfg.platform}) — ${res.items.length} items (${res.shop.in_stock_count} in stock), fee ${res.shop.fee_rate}%, ${res.shop.latency_ms}ms`
      );
    } catch (err) {
      errors.push({ shop_id: cfg.id, token: cfg.token, platform: cfg.platform, name: cfg.note || cfg.id, error: err.message });
      console.error(`[FAIL] ${cfg.id}: ${err.message}`);
    }
    await sleep(600);
  }

  if (shops.length === 0) {
    throw new Error("All shops failed to scrape; aborting to preserve existing data.");
  }

  // 按销量降序排列店铺
  shops.sort((a, b) => b.sell_count - a.sell_count);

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

  let matchedCount = 0;
  for (const item of allItems) {
    const match = classifyItem(item, skuRules);
    if (!match) continue;
    matchedCount += 1;
    skuBuckets.get(match.sku).offers.push({
      ...item,
      tags: match.tags,
    });
  }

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
      shops_ok: shops.length,
      shops_failed: errors.length,
      success_rate: Number(((shops.length / Math.max(1, shopsCfg.length)) * 100).toFixed(1)),
      raw_items: allItems.length,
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
    `> 更新时间：${generatedCst} (北京时间) | 覆盖 ${shops.length} 家在售店铺、${allItems.length} 件公开货架商品，统一按「标价 + 最低人民币支付手续费」折算真实到手价，有货优先排序。`,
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

  console.log("\n=== 全量采集汇总 ===");
  console.log(
    `成功店铺: ${shops.length}/${shopsCfg.length} (${indexPayload.stats.success_rate}%) | 原始商品: ${allItems.length} | 归类成功: ${matchedCount} | 耗时: ${indexPayload.duration_ms}ms`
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
