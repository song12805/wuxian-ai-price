export function webUrl(raw) {
  try {
    const url = new URL(raw);
    if (["https:", "http:"].includes(url.protocol)) return url;
  } catch { /* Invalid links must not become executable markup. */ }
  return null;
}

// Retain the unmodified destination so a later offline build can change/remove a campaign.
export function outbound(entry, config = {}) {
  const original = entry.original_url || entry.url;
  const template = config.aff_url?.trim();
  const target = webUrl(template ? template.replaceAll("{url}", encodeURIComponent(original)) : original);
  if (!target) throw new Error("Invalid outbound URL: " + original);
  const params = new URLSearchParams(typeof config.aff_param === "string"
    ? config.aff_param.trim().replace(/^[?&]/, "") : config.aff_param);
  for (const [key, value] of params) target.searchParams.set(key, value);
  const { original_url, sponsored, ...base } = entry;
  if (template || params.toString()) {
    return { ...base, original_url: original, url: target.href, sponsored: true };
  }
  return { ...base, url: original };
}
