/**
 * 商品标题 -> 标准 SKU 归类器 + 跨品牌防串台校验 + 风险/质保标签提取
 */

const BRAND_PATTERNS = {
  gpt: /\b(?:chatgpt|gpt|openai|codex)\b|奥特曼/i,
  claude: /\bclaude\b/i,
  gemini: /\bgemini\b|反重力|antigravity/i,
  grok: /\b(?:supergrok|grok)\b/i,
  muse: /\bmuse\b/i,
  cursor: /\bcursor\b/i,
};

const SKU_BRAND_GROUP = {
  gpt: "gpt",
  claude: "claude",
  gemini: "gemini",
  grok: "grok",
  muse: "muse",
  cursor_pro: "cursor",
};

function detectBrands(text) {
  const hits = [];
  for (const [brand, re] of Object.entries(BRAND_PATTERNS)) {
    if (re.test(text)) hits.push(brand);
  }
  return hits;
}

export function extractTags(title) {
  const t = title.toLowerCase();
  const tags = [];

  if (t.includes("质保30") || t.includes("30天") || t.includes("包月") || t.includes("满月")) {
    tags.push("质保30天");
  } else if (t.includes("首登") || t.includes("日抛") || t.includes("短效")) {
    tags.push("仅保首登/短效");
  } else if (t.includes("无质保") || t.includes("不售后")) {
    tags.push("无质保");
  }

  if (t.includes("直充") || t.includes("代充") || t.includes("官方订阅")) {
    tags.push("自有号直充");
  } else if (t.includes("独享")) {
    tags.push("独享成品号");
  } else if (t.includes("拼车") || t.includes("共享") || t.includes("轮换")) {
    tags.push("拼车/共享");
  }

  if (t.includes("原生邮箱") || t.includes("带邮箱") || t.includes("原始邮箱")) {
    tags.push("带邮箱");
  }

  return tags;
}

export function classifyItem(item, skuRules) {
  const title = String(item.title || "");
  const catRaw = String(item.category_raw || "");
  const titleBrands = detectBrands(title);
  const catBrands = detectBrands(catRaw);

  // 如果店铺分类名同时列了多个品牌（如“GPT/Claude/Gemini 充值专区”），分类名不可信，仅用商品标题匹配！
  const safeCat = catBrands.length <= 1 ? catRaw : "";
  const haystack = `${title} ${safeCat}`.toLowerCase();

  for (const rule of skuRules) {
    // 0. 跨品牌强隔离：如果标题明确写明了品牌，绝不允许串台到其他品牌 SKU
    const ruleBrand = SKU_BRAND_GROUP[rule.sku] || SKU_BRAND_GROUP[rule.category] || null;
    if (ruleBrand && titleBrands.length > 0 && !titleBrands.includes(ruleBrand)) {
      continue;
    }

    // 1. 过滤明显虚假引流价或异常高价
    if (rule.min_valid_price != null && item.final_price < rule.min_valid_price) continue;
    if (rule.max_valid_price != null && item.final_price > rule.max_valid_price) continue;

    // 2. 必须包含全部 include 关键词
    const hasAllInclude = (rule.include || []).every((kw) =>
      haystack.includes(kw.toLowerCase())
    );
    if (!hasAllInclude) continue;

    // 3. 不能命中任何 exclude 关键词
    const hasExclude = (rule.exclude || []).some((kw) =>
      haystack.includes(kw.toLowerCase())
    );
    if (hasExclude) continue;

    // 4. 命中任一 any_of 关键词（若配置了）
    if (rule.any_of && rule.any_of.length > 0) {
      const hasAny = rule.any_of.some((kw) => haystack.includes(kw.toLowerCase()));
      if (!hasAny) continue;
    }

    // Additional conditions apply to the title only (shop category names may list other tiers).
    if (rule.title_pattern && !new RegExp(rule.title_pattern, "iu").test(title)) continue;
    if (rule.title_exclude?.some((kw) => title.toLowerCase().includes(kw.toLowerCase()))) continue;

    return {
      sku: rule.sku,
      category: rule.category,
      sku_name: rule.name,
      tags: extractTags(title),
    };
  }

  return null;
}
