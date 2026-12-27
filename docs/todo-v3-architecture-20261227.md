# TODO V3 架构检查与首轮优化

基线 `db60d78`，代码提交依次为 `2a780d0`（任务历史）、`27a741d`（回顾）、`6a7e2ee`（工作台）。范围为独立 Web 工作台、本地合成数据与临时 SQLite。没有修改 V2、生产配置、数据库结构、同步协议或旧快照。

## 入口与职责

- `v3-entry.jsx` 按需加载 `platform/v3/AccountRoot.tsx`。工作台由 React 驱动，Vite 构建。阅读代码应从 V3 入口跟进，避免把旧入口的功能当作当前路径。
- `features/tasks/v3/TaskWorkspace.tsx` 负责导航、未保存编辑提示和异步结果生效条件。分类表单移至 `EditCatalog.tsx`，`catalog-edit.ts` 将创建、改名、移动和外观编辑转成命令。表单仍使用原控件，登记在 UI 清单中。新清单与首个任务共用一次事务及同一组 ID。只有写入成功且仍挂载时才进入新清单。
- `features/tasks/v3/workspace-request.ts` 同时生成任务分页的读取参数和发布标识。读取只传尾游标，判断返回路径时仍比较完整游标栈。目录、文件夹、标签的翻页锚点与刷新版本参与请求标识，但不会单独触发任务选择重置。React 按依赖缓存请求对象，相同引用直接匹配，跨引用仍做结构比较。
- `services/v3/application.ts` 负责协调写入和通知。仓储维持确认数据、可见投影、待同步意图和版本的一致性。`observed-task-activity.ts` 复用调用方事务，统一字段差异、键编码、游标检查、墓碑清理及最近 30 条保留策略。只存字段名、时间、修订号与游标。
- `core/v3/review.ts` 生成完整报告。其图表计算在 `core/review-visual.js` 共用一次任务遍历和一次专注遍历。每日及清单按报告区间，半年趋势保留区间之前的月份。不同维度均先累计秒再取整。效率分析与目标计算仍独立。
- `core/task-review.js` 负责实时与冻结报告的 Markdown。新周报和月报含逐日明细，快照时间直接写入说明，避免全文替换误改任务标题。旧快照沿用保存时正文。分区结果仍不能代替完整报告导出。

## 验证与限制

对照基线与新实现的 makeVisual 返回值，30 组不同日期范围的合成样本及一组 2 万任务、3 万专注记录的闰月样本均一致。大样本交替执行各 12 次，中位数 174.85 → 107.32 ms，范围分别为 120.53–423.57 和 67.05–309.96 ms。单机样本波动明显，不代表端到端交互时延。

| 检查 | 本轮结果 |
| --- | --- |
| npm test（含类型检查） | 583 通过 |
| tests/v3/local.test.mjs | 284 通过 |
| 统计回顾、目标、分区、详情交互、模板弹窗 | 5 个浏览器测试通过，覆盖 Chromium、WebKit |
| Web 构建 | 通过，输出到独立临时目录 |
| 依赖方向、CSS、常规 UI 清单 | 通过。15 个模块仍为 partial |

测试分阶段运行，未运行全部规模、浏览器、正式发布、真实云端与原生验收。普通 UI 清单只核对登记和复用情况。

### 回归入口

在项目根目录运行，使用隔离合成数据。根单元套件已包含类型检查，浏览器组按文件串行。

```sh
npm test
node --import=tsx --test tests/v3/local.test.mjs
node --test --test-concurrency=1 tests/v3/analysis-workspaces-ui.test.mjs tests/v3/detail-interaction-ui.test.mjs tests/v3/review-goal-polish-ui.test.mjs tests/v3/review-partitions-ui.test.mjs tests/v3/template-presence-ui.test.mjs
npm run check:contracts
npm run check:ui-css
node scripts/check-v3-ui-parity.mjs
npm run build -- --outDir "$(mktemp -d)/web"
```

分页回归见 `tests/workspace-request.test.js`。通过观察历史游标字段的读取次数，验证同一引用连续 100 次匹配和解析不会再次读取历史项。另一组测试验证相同尾游标、不同历史路径不能误判为同页。

## 下一轮优先级

1. 复查任务详情切换、草稿保护和异步关闭的交互。覆盖旧请求晚到、连续切换、撤销与焦点归还后，再评估是否将状态机从主工作台拆出。
2. 为完整回顾和分区回顾建立相同样本下的跨时区与月底差分测试，再决定是否合并更多时间计算。
3. 继续拆分仓储前，先为待同步意图回放记录事务内读取量和冲突场景，保留版本与事务约束。
