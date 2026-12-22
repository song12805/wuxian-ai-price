/**
 * 链动小铺（ldxp / wzyp.cn）公开货架采集适配器
 * 遵循平台限频：串行请求 + 礼貌间隔 + 403/429 指数退避重试，无需登录、无需浏览器。
 */

import { webUrl } from "../outbound.mjs";

const API_BASE = "https://wzyp.cn";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function postJson(path, body, token, { timeoutMs = 15000, maxRetries = 3 } = {}) {
  const headers = {
    "Content-Type": "application/json",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    Origin: API_BASE,
    Referer: `${API_BASE}/shop/${token}`,
  };

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if ((res.status === 403 || res.status === 429) && attempt < maxRetries) {
        const waitMs = 3000 * Math.pow(2, attempt);
        await sleep(waitMs);
        continue;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} on ${path}`);
      }
      const ctype = res.headers.get("content-type") || "";
      const rawText = await res.text();
      if (!ctype.includes("json") && rawText.trimStart().startsWith("<")) {
        throw new Error(`Rate-limited / HTML challenge returned on ${path}`);
      }
      const json = JSON.parse(rawText);
      if (json.code !== 1) {
        throw new Error(`API error on ${path}: ${json.msg || "unknown"}`);
      }
      return json.data;
    } catch (err) {
      if (attempt < maxRetries && (err.name === "AbortError" || /fetch failed|ECONNRESET/i.test(err.message))) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * 计算人民币最低支付渠道手续费率（百分比，如 3 表示 3%）
 * custom_status === 1 表示买家承担手续费；0 表示商家承担（买家 0%）
 */
function calcMinFeeRate(channels = []) {
  const enabled = channels.filter((c) => c.status === 1);
  if (enabled.length === 0) return { minRate: 0, buyerPays: false };

  let minRate = Infinity;
  let buyerPays = false;
  for (const ch of enabled) {
    const rate = ch.custom_status === 1 ? Number(ch.rate || 0) : 0;
    if (rate < minRate) {
      minRate = rate;
      buyerPays = ch.custom_status === 1 && rate > 0;
    }
  }
  return {
    minRate: Number.isFinite(minRate) ? minRate : 0,
    buyerPays,
  };
}

export async function scrapeLdxpShop(shopCfg) {
  const startedAt = Date.now();
  const token = shopCfg.token;

  const info = await postJson("/shopApi/Shop/info", { token }, token);
  await sleep(300);
  const channels = await postJson("/shopApi/Shop/getUserChannel", { token }, token);
  const { minRate, buyerPays } = calcMinFeeRate(channels);

  const rawGoods = [];
  const pageSize = 50;
  let current = 1;
  let total = Infinity;

  while (rawGoods.length < total && current <= 20) {
    await sleep(300);
    const page = await postJson(
      "/shopApi/Shop/goodsList",
      {
        token,
        category_id: 0,
        goods_type: "card",
        current,
        pageSize,
      },
      token
    );
    total = Number(page.total || 0);
    const list = page.list;
    if (!Array.isArray(list) || (!list.length && total > rawGoods.length)) {
      throw new Error("Invalid or incomplete ldxp goods list");
    }
    rawGoods.push(...list);
    if (list.length < pageSize) break;
    current += 1;
  }

  const items = rawGoods.map((g) => {
    const listPrice = Number(g.price || 0);
    const finalPrice = Number((listPrice * (1 + minRate / 100)).toFixed(2));
    const stockCount = Number(g.extend?.stock_count ?? 0);
    const showStockType = Number(g.extend?.show_stock_type ?? 1);
    const link = webUrl(g.link);

    return {
      shop_id: shopCfg.id,
      shop_name: info.nickname || token,
      platform: "ldxp",
      goods_key: g.goods_key,
      title: String(g.name || "").trim(),
      category_raw: g.category?.name || "",
      list_price: listPrice,
      fee_rate: minRate,
      buyer_pays_fee: buyerPays,
      final_price: finalPrice,
      pay_mode: "rmb",
      stock_count: stockCount,
      in_stock: stockCount > 0,
      stock_label:
        stockCount <= 0
          ? "缺货"
          : showStockType === 1
            ? `库存 ${stockCount}`
            : "在售",
      url: link && link.pathname !== "/" && !/^\/shop(?:\/|$)/i.test(link.pathname)
        ? link.href
        : `${API_BASE}/item/${encodeURIComponent(g.goods_key)}`,
    };
  });

  return {
    shop: {
      id: shopCfg.id,
      token,
      platform: "ldxp",
      name: info.nickname || token,
      province: info.login_province || "",
      sell_count: Number(info.sell_count || 0),
      deposit_money: Number(info.deposit_money || 0),
      fee_rate: minRate,
      buyer_pays_fee: buyerPays,
      url: info.link || `${API_BASE}/shop/${token}`,
      item_count: items.length,
      in_stock_count: items.filter((i) => i.in_stock).length,
      latency_ms: Date.now() - startedAt,
      status: "ok",
    },
    items,
  };
}
