/**
 * 商品标题 -> 标准 SKU 归类器 + 风险/质保标签提取
 */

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
  const haystack = `${item.title} ${item.category_raw}`.toLowerCase();

  for (const rule of skuRules) {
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
    if (rule.title_pattern && !new RegExp(rule.title_pattern, "iu").test(item.title)) continue;
    if (rule.title_exclude?.some(kw => item.title.toLowerCase().includes(kw.toLowerCase()))) continue;

    return {
      sku: rule.sku,
      category: rule.category,
      sku_name: rule.name,
      tags: extractTags(item.title),
    };
  }

  return null;
}
