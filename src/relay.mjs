import { esc, json, placements, external } from "./components.mjs";

const models = {
  claude: { label: "Claude Sonnet 4.6", usd: [3,15], url: "https://platform.claude.com/docs/en/about-claude/pricing" },
  gpt4o: { label: "GPT-4o", usd: [2.5,10], url: "https://developers.openai.com/api/docs/models/gpt-4o" },
  gemini: { label: "Gemini 2.5 Pro", usd: [1.25,10], url: "https://ai.google.dev/gemini-api/docs/pricing" },
};
const filters = { all: "全部", cn_direct: "国内直连", cn_pay: "支持支付宝/微信", invoice: "可开票" };

function calculator(rows) {
  const numberField = (id, label, value) => `<label>${label}
    <input type="number" required min="0" max="100000000" step="any" id="${id}" value="${value}"></label>`;
  return `<section class="bento-box calc">
    <h2>月度 Token 费用换算器</h2>
    <p>按每百万文本 Token 计价。输入 0.5 代表 50 万，月卡价格可按实际账单修改。</p>
    <div class="calc-fields">
      <label>参考模型<select id="model">${Object.entries(models).map(([key,m]) => `<option value="${key}">${m.label}</option>`).join("")}</select></label>
      ${numberField("input-m", "月输入（百万）", 5)}
      ${numberField("output-m", "月输出（百万）", 1)}
      ${numberField("monthly", "订阅月卡（元）", 145)}
    </div>
    <div id="costs" aria-live="polite"></div>
    <p>按输入量 × 输入价 + 输出量 × 输出价计算，取下方当前筛选中有报价的最低样本。月卡仅供交互使用预算对照，不含通用 API 调用额度。<a href="/guides/relay-vs-subscription/">查看计算示例 →</a></p>
    <script type="application/json" id="relay-data">${json({models,rows,exchange:7.25})}</script>
  </section>`;
}

export function relayPage(rows, slots) {
  const name = "AI API 中转站价格与实测榜";
  const sub = "按模型对比聚合网关、官方平台与自建渠道，换算月度 API 费用和订阅预算。";
  const html = `<div class="hero-banner"><div><h1>${name}</h1>
    <p><span class="tag warn">样本版 · 暂无实测</span> ${rows.length} 个样本的评分、倍率、支付及直连条件均用于演示，不代表服务承诺或实时成交价。</p></div>
    <a class="btn-soft" href="/submit/">中转站入驻 →</a></div>
    ${calculator(rows)}
    ${placements(slots)}
    <section class="offer-panel relay-board">
      <div class="toolbar"><div class="chip-list">${Object.entries(filters).map(([key,label]) =>
        `<button type="button" data-relay="${key}" aria-pressed="${key === "all"}">${label}</button>`).join("")}</div>
        <label class="field"><select id="relay-sort" aria-label="榜单排序">
          <option value="score">综合评分 ↓</option><option value="multiplier">倍率从低到高</option><option value="claude">Claude 输入价 ↑</option>
        </select></label></div>
      <div class="table-wrap"><table aria-label="样本价格，元每百万 Token，输入 / 输出"><thead><tr>
        <th>平台 / 样本条件</th><th>参考分</th><th>折算倍率</th><th>Claude Sonnet</th><th>GPT-4o</th><th>Gemini Pro</th>
        </tr></thead><tbody id="relay-rows">
        ${[...rows].sort((a,b)=>b.score-a.score).map(row => `<tr data-slug="${esc(row.slug)}">
          <td><a ${external(row)}>${esc(row.name)} ↗</a>
            <div class="tag-list">${[...row.tags,...Object.keys(filters).filter(k=>row[k]).map(k=>filters[k])].map(tag=>`<span class="tag">${esc(tag)}</span>`).join("")}</div>
            <small>${esc(row.note)}</small></td><td><b>${row.score}</b></td><td>${row.multiplier}×</td>
          ${Object.keys(models).map(k=>`<td>${row.models[k]?.map(v=>v.toFixed(2)).join(" / ") ?? "—"}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div>
    </section>
    <div class="prose relay-note">
      <h2>如何读这份样本</h2>
      <p>模型列为输入 / 输出，单位为元每百万 Token。横线表示未收录同款价格，不参与费用比较。倍率以各自上游原价为 1×，已经计入表内价格。不同模型的 1× 无法直接比较。参考分为人工设置的演示值，不含赞助权重。</p>
      <p>官方基准按 1 美元约 7.25 元静态折算。采用标准短上下文档，不含缓存、批量、税费或工具调用，历史型号仅作对照。核对价目及可用性　${Object.values(models).map(m=>`<a ${external(m)}>${m.label} ↗</a>`).join("　")}　<a href="https://openrouter.ai/docs/faq">OpenRouter 充值规则 ↗</a></p>
    </div>`;
  return { name, sub, url: "/relay/", html };
}
