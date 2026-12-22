import { recent, beijingDay } from "./history.mjs";
import { webUrl } from "./outbound.mjs";

export const esc = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
export const json = value => JSON.stringify(value).replaceAll("<", "\\u003c");

// A 16688 shop can have both a numeric address and a custom alias. Only
// combine IDs when the name and the complete set of goods for this SKU agree.
export function quoteAliases(offers) {
  const catalogs = new Map();
  for (const o of offers) {
    if (o.platform !== "16688" || !o.shop_name || !o.goods_key) continue;
    if (!catalogs.has(o.shop_id)) catalogs.set(o.shop_id, []);
    catalogs.get(o.shop_id).push([o.shop_name, o.goods_key]);
  }
  const owners = new Map();
  const aliases = new Map();
  for (const [id, catalog] of catalogs) {
    const key = JSON.stringify(catalog.sort());
    if (owners.has(key)) aliases.set(id, owners.get(key));
    else owners.set(key, id);
  }
  return aliases;
}

export function external(entry) {
  const rel = (entry.sponsored ? "sponsored " : "") + "nofollow noopener noreferrer";
  return `href="${esc(entry.url)}" target="_blank" rel="${rel}"`;
}

export function placements(slots, sku) {
  return slots.filter(slot => (!sku || slot.sku === sku) && slot.title && webUrl(slot.url))
    .map(slot => `<aside class="sponsor"><span class="tag warn">${sku ? "置顶 · 赞助" : "赞助"}</span>
      <a ${external({...slot, sponsored:true})}>${esc(slot.title)} ↗</a>
      <span>${esc(slot.note)}</span><a href="/disclosure/">商业披露</a></aside>`).join("");
}

function change(a, b) {
  return a?.min > 0 && b?.min != null ? (b.min / a.min - 1) * 100 : null;
}

function pct(diff) {
  if (diff === 0) return "持平 0%";
  const size = Math.abs(diff);
  return (diff > 0 ? "↑" : "↓") + (size < 0.1 ? "＜0.1" : Number(size.toFixed(1))) + "%";
}

export function trend(s, days) {
  const points = recent(s.history, days, beijingDay()).filter(p => p.min != null);
  const prices = points.map(p => p.min);
  if (!points.length) return `<small class="trend">${s.pending ? "待采集" : "暂无价格记录"}</small>`;
  const low = Math.min(...prices), high = Math.max(...prices);
  const first = points[0], last = points.at(-1);
  const span = Date.parse(last.date) - Date.parse(first.date);
  const coords = span ? points.map(p => {
    const x = 2 + 76 * (Date.parse(p.date) - Date.parse(first.date)) / span;
    const y = low === high ? 11 : 19 - 16 * (p.min - low) / (high - low);
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ") : "2,11 78,11";
  const diff = span ? change(first, last) : null;
  const title = points.map(p => `${p.date} ¥${p.min} · ${p.shops} 家有货`).join(" / ");
  return `<span class="trend ${diff > 0 ? "rise" : diff < 0 ? "fall" : ""}" title="${esc(title)}">
    <svg viewBox="0 0 80 22" role="img" aria-label="近 ${days} 天最低价，${esc(title)}">
      <polyline points="${coords}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" ${span ? "" : 'stroke-dasharray="4 3"'}/>
      <circle cx="78" cy="${coords.split(",").at(-1)}" r="2" fill="currentColor"/>
    </svg>${diff == null ? (span ? "暂无涨幅" : "首日建档") : pct(diff)}</span>`;
}

export function highlights(skus) {
  const today = beijingDay();
  const available = skus.filter(s => s.lowest_price != null);
  const drops = available.map(s => {
    const pair = recent(s.history, 2, today);
    return { s, diff: pair.length === 2 ? change(...pair) : null };
  }).filter(x => x.diff < 0).sort((a,b) => a.diff - b.diff);
  const picks = drops.length ? drops : available.map(s => ({
    s, diff: s.avg_price > 0 ? 100 * (s.lowest_price / s.avg_price - 1) : 0
  })).sort((a,b) => a.diff - b.diff);
  if (!picks.length) return "";
  return `<div class="ticker"><strong>📉 ${drops.length ? "今日降价 · 较昨日" : "性价比 Top 3 · 较均价"}</strong>
    ${picks.slice(0,3).map(({s,diff}) => `<a href="/sku/${s.sku}/">${esc(s.name)} <b>${pct(diff)}</b></a>`).join("")}</div>`;
}

export const infoPages = [
  {
    url: "/submit/", name: "收录申请与商务合作", sub: "免费收录、返佣合作、单品置顶与 API 中转站入驻说明。",
    body: `<div class="callout"><strong>微信客服：Sssaaa510</strong>　<a href="https://wuxian-ai.top/">访问主站 wuxian-ai.top ↗</a></div>
      <h2>免费收录店铺</h2>
      <p>请发店名、公开首页、平台、两条代表性商品链接和售后联系方式。商品须可免登录查看，标明规格、有效期、库存、支付费率和退款条件。请确认允许定时读取公开价格，勿发送后台账号、密钥或订单隐私。</p>
      <p>我们会核对标价与结算金额、检查是否能稳定识别库存。通过后进入自然比价，缺货时保留记录。虚假低价、冒用官方身份或无法核实的报价可能暂停展示。</p>
      <h2>返佣合作</h2><p>请附公开推广规则、链接格式、结算周期及退款扣回规则。返佣链接会标记 sponsored，合作金额不影响报价名次。</p>
      <h2>首页赞助与单品置顶</h2><p>请提供目标规格链接、投放日期、文案和落地页。审核后单独标明「赞助」或「置顶」，不进入最低价统计，不承诺销量。</p>
      <h2>API 中转站入驻</h2><p>请提供运营主体、公开价目表、模型版本、充值倍率、输入输出单价、日志保留政策、直连范围和开票条件。付费展示与参考榜分开。<a href="/disclosure/">阅读排序原则 →</a></p>`,
  },
  {
    url: "/disclosure/", name: "商业披露与排序原则", sub: "了解到手价计算、价格历史、自然排名及返佣链接的识别方法。",
    body: `<div class="callout"><strong>到手价 = 标价 ×（1 + 买家承担的最低人民币支付手续费率）</strong></div>
      <p>例如标价 100 元，可用通道分别收 3% 和 1%，则展示 101 元，保留到分。商家承担时按零计算。未公开费率的独立站按标价估算并提示待核实，优惠券、限量折扣及临时附加费用以结算页为准。</p>
      <h2>自然排名与广告分开</h2><p>同规格先排有货，再按到手价升序。展开低价只取每家店首个现货。均价按全部有货商品计算，店数按店铺去重。首页默认按规格展示，店铺库按累计销量排列。返佣和赞助均不改变自然顺序、统计、趋势或中转站参考分。</p>
      <p>北京时间每天保留最后一次成功采集，最多 30 天。首页近 7 天、详情近 14 天的涨跌幅比较窗口内首末有效最低价，缺货日跳过。今日降价只比较今昨两日。无降价时按最低价低于同规格均价的比例取前三，不能据此推断质保相同。</p>
      <h2>如何识别返佣外链</h2><p>点击返佣链接并成交后，本站可能获得佣金。右键购买按钮选「检查」，在对应的 a 元素上查找 <code>rel="sponsored nofollow noopener noreferrer"</code>。普通外链也可能带 nofollow，请以 sponsored 为准。付费卡片另有可见标识。</p>
      <h2>核对与纠错</h2><p>可查看<a href="/api/v1/index.json">公开快照</a>和<a href="/status/">采集时间</a>。发现价格或标识异常，请通过<a href="/submit/">合作与反馈入口</a>附上商品链接、时间和已遮挡隐私的结算截图。</p>`,
  },
];
