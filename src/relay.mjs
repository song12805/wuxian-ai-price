import { placements } from "./components.mjs";

export function relayPage(_rows, slots) {
  const name = "AI API 中转站价格与实测榜";
  const sub = "中转站实测榜单正在接入真实测速与计费探针，敬请期待。";
  const html = `<div class="hero-banner">
      <div>
        <h1>${name}</h1>
        <p>${sub}</p>
      </div>
      <a class="btn-soft" href="/submit/">中转站申请入驻 →</a>
    </div>
    ${placements(slots)}
    <section class="bento-box" style="text-align:center;padding:56px 24px">
      <div style="font-size:32px;margin-bottom:10px">⚡</div>
      <h2 style="margin:0 0 8px">实测榜单筹备中</h2>
      <p style="margin:0 auto 20px;max-width:460px;color:var(--text-muted)">
        为保证客观真实，本站不展示未经实测的演示数据。待接入自动化探针（首字延迟、可用率、实扣倍率核验）后正式开放。
      </p>
      <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
        <a class="btn-primary" href="/">先看 AI 订阅比价 →</a>
        <a class="btn-soft" href="/submit/">联系客服申请收录</a>
      </div>
    </section>`;
  return { name, sub, url: "/relay/", html };
}
