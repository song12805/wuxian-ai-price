# AI 订阅比价 MVP 采集器

零依赖（仅需 Node.js 18+ 内置 `fetch`），直接适配 **GitHub Actions 定时采集 + Cloudflare Pages 静态托管**，无需购买 VPS。

## 本地运行测试

```bash
npm run scrape
```

运行后会在 `data/` 目录生成：
- `data/api/v1/index.json`：全站比价汇总
- `data/api/v1/shops.json`：店铺采集状态与手续费率
- `data/api/v1/sku/<sku>.json`：每个 SKU 的逐店比价明细（有货优先 + 到手价排序）
- `data/llms.txt`：面向大模型 / AI 搜索的实时行情索引

## 推到 GitHub 自动运行

1. 新建一个 GitHub 仓库并推送本项目代码；
2. 进入仓库 **Actions** 页面，开启 Workflow；
3. 点 `Scrape AI Prices` → `Run workflow` 即可手动触发验证（后续每 3 小时自动跑一次并提交最新数据）。

## 添加更多店铺

编辑 `config/shops.json`，追加链动小铺店铺的 `token`（即店铺网址 `/shop/<token>` 末尾那段）即可。
