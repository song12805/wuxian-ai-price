# 无限∞ AI 订阅比价站

零依赖（仅需 Node.js 18+ 内置 `fetch`），直接适配 **GitHub Actions 定时采集 + Cloudflare Pages 静态托管**，无需购买 VPS。

## 本地运行测试

```bash
npm run build  # 仅使用本地配置和快照，生成 dist/
npm test       # 包含本地模拟店铺和隔离构建，无需访问真实店铺
npm run scrape # 联网采集
npm run all    # 先采集，成功后构建
```

采集后会在 `data/` 目录生成：
- `data/api/v1/index.json`：全站比价汇总
- `data/api/v1/shops.json`：店铺采集状态与手续费率
- `data/api/v1/sku/<sku>.json`：每个 SKU 的逐店比价明细（有货优先 + 到手价排序）
- `data/history.json`：按 SKU 记录最近 30 个北京时间自然日，同日覆盖，缺货价格为 null
- `data/llms.txt`：面向大模型 / AI 搜索的实时行情索引

## 推到 GitHub 自动运行

1. 新建一个 GitHub 仓库并推送本项目代码；
2. 进入仓库 **Actions** 页面，开启 Workflow；
3. 点 `Scrape & Build AI Price Site` → `Run workflow` 即可手动触发验证（后续每 3 小时自动跑一次并提交最新数据）。

实际工作流在 `.github/workflows/scrape.yml`，`docs/github-actions-scrape.yml` 是同内容的示例。需要允许 Actions 写入仓库，且分支规则允许机器人推送。工作流只提交 data/，静态托管构建命令为 `npm run build`，输出目录为 `dist`。

缺失历史时，离线构建在内存中用当前快照生成首日基线。未采集的新规格显示待采集，下一次成功采集时才会写入对应 API 文件。

## 添加更多店铺

编辑 `config/shops.json`，追加链动小铺店铺的 `token`（即店铺网址 `/shop/<token>` 末尾那段）即可。

独角数卡示例（仅采集公开首页，支持 Hyper、Unicorn 静态卡片和 Luna 的 goodsMsg 数据）

```json
{
  "id": "demo",
  "platform": "dujiaoka",
  "url": "https://shop.example/",
  "note": "示例店铺",
  "fee_rate": 2,
  "aff_param": "ref=demo"
}
```

- `fee_rate` 单位为百分比，省略时费率待核实。Hyper 缺货商品没有购买链接时只保留首页地址。
- `aff_param` 支持查询字符串或键值对象。`aff_url` 可选，固定网址会替换该店所有目标，也可以用 `https://shop.example/go?to={url}` 保留经编码的目标地址。两项并用时先套用模板再加参数。合作链接在快照中保留 `original_url`，方便离线换参或取消合作。
- `config/sponsors.json` 的三个数组分别投放首页、指定 SKU、API 榜。示例项 `{"title":"示例","note":"活动说明","url":"https://shop.example/","sku":"gpt_plus_topup"}`，只有单品位需要 sku。
- `config/relays.json` 为手工样本，模型单价数组按输入、输出排列，单位为元每百万 Token，已包含倍率。未收录填 null。更新官方模型基准时同步检查 `src/relay.mjs` 的版本、汇率及样本折算。样本不代表实测或官方承诺。
- 攻略内容在 `src/guides.mjs`。新增页面由 `src/build.mjs` 的 pages 列表统一写入页面、搜索、站点地图和 AI 索引。
