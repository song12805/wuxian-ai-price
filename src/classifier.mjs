/**
 * 商品标题 -> 标准 SKU 归类器 + 跨品牌防串台校验 + 风险/质保标签提取
 */

const BRAND_PATTERNS = {
  gpt: /\b(?:chat\s*gpt|gpt|openai|codex)\b|奥特曼/i,
  claude: /\bclaude(?:code)?\b/i,
  gemini: /\bgemini\b|反重力|antigravity/i,
  grok: /\b(?:super)?g[-./\s]?r[-./\s]?[o0][-./\s]?k\b|\bgro\s+(?:plus|super|heavy|premium)\b/i,
  muse: /\bmuse\b/i,
  cursor: /\bcursor\b/i,
  runway: /\brunway(?:ml|gen)?\b/i,
  elevenlabs: /\b(?:eleven|11)\s*labs\b/i,
  heygen: /\bheygen\b/i,
  figma: /\bfigma\b/i,
  capcut: /\bcapcut\b|剪映\s*国际版/i,
  kling: /\bkling(?:\b|ai\b)|可灵/i,
  jimeng: /即梦|\bdreamina\b/i,
  seedance: /\bseedance(?![a-z])/i,
  duolingo: /多邻国|\bduolingo\b/i,
  leonardo: /\bleonardo(?:\b|ai\b)/i,
  adobe: /\b(?:adobe(?:express|firefly)?|firefly)\b/i,
  telegram: /\b(?:telegram|tg)\b|电报|纸飞机|飞机\s*(?:大?会员|成品|账号|直登|协议号|号)/i,
  twitter: /推特|\btwitter\b|(?<!\d\s*)\bx\b(?=\s*(?:账号|帐号|蓝|号|成品|直登|新|老|独享|美区|海外|小号|白号))/i,
  apple: /\b(?:apple(?:id|giftcard)?|itunes)\b(?!\s*pay\b)|苹果\s*(?:美区|日区|成品)?\s*(?:ID|账号|帐号|礼品卡|礼物卡|充值卡)|(?:美区|日区|港区|海外)\s*(?:成品\s*)?ID\b|美区\s*礼品卡|小火箭/i,
};

const SKU_BRAND_GROUP = {
  gpt: "gpt",
  claude: "claude",
  gemini: "gemini",
  grok: "grok",
  muse: "muse",
  cursor_pro: "cursor",
  gpt_otp: "gpt",
  claude_otp: "claude",
  google_otp: "gemini",
  runway: "runway",
  elevenlabs: "elevenlabs",
  heygen: "heygen",
  figma: "figma",
  capcut_pro: "capcut",
  kling_ai: "kling",
  jimeng_ai: "jimeng",
  seedance: "seedance",
  duolingo_super: "duolingo",
  leonardo: "leonardo",
  adobe_firefly: "adobe",
  adobe_express: "adobe",
  tg_account: "telegram",
  tg_premium: "telegram",
  x_account: "twitter",
  apple_id: "apple",
  apple_gift_card: "apple",
};

function detectBrands(text) {
  const hits = [];
  for (const [brand, re] of Object.entries(BRAND_PATTERNS)) {
    if (re.test(text)) hits.push(brand);
  }
  return hits;
}

// 拆开 FigmaPro100、ClaudeMax5X 等连写形式，保留数字与 X 的连接。
function splitPlanNames(text) {
  return String(text || "").replace(/([a-z])(?=\d|(?:pro|plus|premium|team|free|max|ultra|super|unlimited|heavy)(?![a-z]))/gi, "$1 ");
}

function matchesTitle(rule, title) {
  return !rule.title_pattern || new RegExp(rule.title_pattern, "iu").test(title);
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

  if (/菲区|菲律宾/.test(t)) tags.push("菲区");
  if (/美区|美国/.test(t)) tags.push("美区");
  if (/日区|日本/.test(t)) tags.push("日区");
  if (/卡密|cdk|兑换码/.test(t)) tags.push("卡密/CDK");
  if (/ios|苹果内购|苹果原生/.test(t)) tags.push("iOS渠道");
  if (/账单|invoice/.test(t)) tags.push("带官方账单");
  if (/自动发|秒发|24小时自动/.test(t)) tags.push("自动发货");
  if (/开票|发票/.test(t)) tags.push("可开票");

  return tags;
}

export function classifyItem(item, skuRules) {
  const title = splitPlanNames(item.title);
  const catRaw = splitPlanNames(item.category_raw);
  const titleBrands = detectBrands(title);
  const catBrands = detectBrands(catRaw);

  // 即梦标题明确标注 Seedance 时归入具体模型。其他跨品牌组合不参与单品比价。
  const seedance = titleBrands.length === 2 && titleBrands.includes("seedance") && titleBrands.includes("jimeng");
  if (titleBrands.length > 1 && !seedance) return null;

  // 住宅 IP、虚拟卡、教育邮箱、提链没有品牌，用各自的标题规则隔离店铺分类。
  const service = !titleBrands.length && skuRules.find(rule =>
    rule.category === "other" && !SKU_BRAND_GROUP[rule.sku] && rule.title_pattern && matchesTitle(rule, title)
  );
  // 忽略多品牌店铺分类和与标题冲突的分类，避免分类中的套餐名污染标题。
  const catBrand = catBrands.length === 1 ? catBrands[0] : null;
  const brand = seedance ? "seedance" : titleBrands[0] || service?.sku || catBrand;
  const safeCat = catBrands.length > 1 || (catBrand && catBrand !== brand) ? "" : catRaw;
  const lowerTitle = title.toLowerCase();
  const haystack = `${lowerTitle} ${safeCat.toLowerCase()}`;

  for (const rule of skuRules) {
    // 0. 通用接码服务可跨平台，其余商品不能借其他品牌的套餐词或邮箱信息命中。
    const ruleBrand = SKU_BRAND_GROUP[rule.sku] || SKU_BRAND_GROUP[rule.category] || rule.sku;
    if (brand && ruleBrand !== brand && rule.sku !== "ai_otp") continue;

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
    if (!matchesTitle(rule, title)) continue;
    if (rule.title_exclude?.some((kw) => lowerTitle.includes(kw.toLowerCase()))) continue;

    return {
      sku: rule.sku,
      category: rule.category,
      sku_name: rule.name,
      tags: extractTags(title),
    };
  }

  return null;
}
