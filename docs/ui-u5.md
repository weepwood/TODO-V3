# TODO V3 · U5 每日规划、看板与四象限

2026-12-30，基于 `f10ccda` 的 [U4 日历](ui-u4.md)，沿用 [U1 令牌](ui-u1.md)、[U2 圆勾和统计](ui-u2.md) 与 [U3 共享详情](ui-u3.md)。只用隔离合成数据。本批没有启动回环服务、浏览器、独立手机或原生应用。

## 任务与日期

每日规划把三张时间块指标卡合为一条概览。选定日只写一次，清单筛选继续作用于任务。习惯和日历事件不参与待办统计。选未来日期不会让今天的任务提前逾期，选择过去日期时仍按当前待办状态计算。

| 指标 | 依据 |
| --- | --- |
| 待办 | 当前清单范围内，计划日在选定日或之前且仍为待办的任务。沿用 `browseMatcher` 的 today 匹配。未定计划日或仅有独立截止日期的任务不计入。 |
| 预计时长 | 以上每个任务的 `durationMinutes` 只计一次。拆段、跨日、计划占位和时间重叠不重复计数。缺失或非正整数时省略该指标。 |
| 逾期 | 在上述集合内，计划日早于实际今天。浮动时间按自然日，瞬时与带时区时间按视图时区投影。截止提醒单独处理。 |

侧栏可见、选今天且未筛清单时复用侧栏读数。其他范围通过同一个 hook 读取对应清单首个有界待办页，额度最多 200。独立于规划和待安排栏的页码、搜索与时间轴密度。有续页时正值显示 ≥N，未确认的零不显示，无法确认任何待办时省略整条。完整空结果为 0、0 分钟、0。切换期间隐藏概览，校验工作区、版本、时区、清单、日期和中止信号。读取失败不借用可见行补数，不计算完成率。

## 卡面与操作

- 时间轴和待安排栏使用主题卡面。时间块左边沿用清单色，缺色按 ID 稳定分配。短块保留单行，跨日标识、冲突轮廓、移动预览、原位移动和缩放手柄均保留。列表模式和当日任务与事件仍可打开详情或事件编辑。手动安排、拖入时间轴、方向键及工作时段偏好保留。
- 看板与四象限共用原有列、分页和任务卡。列头靠近标题显示计数，重要且紧急、重要不紧急、紧急不重要和不紧急不重要只在小圆点上区分颜色。自定义状态色优先。拖动中的落点反馈使用用户强调色。
- 任务卡和当日任务列表的圆勾、标题为相邻按钮。复用 U2 的 20/32px 和 22/44px 视觉圈与按钮，完成填充使用强调色与对比色，标题加删除线。标题继续进入共享详情。看板字段开关、积分和手动进度保留。四象限补充截止与预计分钟数。计划逾期和截止警示沿用任务行的独立语义。
- 卡片清单资料以同版 `boardLists` 为准，保留 `boardTags`、自定义状态、单列与全部筛选。拖放和选择器继续使用原有看板、象限快照与移动命令。圆勾通过共享 `run` 和 `executeFromView` 提交原任务修订与页面版本。成功后仅恢复键盘操作的焦点，优先原任务，移出视图时回到筛选或时间轴工具。标签分组和自定义象限保持只读，按完成时间重复的任务继续由详情推进。
- 移除浮动时间投影、批次容量、远端拉取等版面说明。保留用户需要的加载失败、上次结果、范围不完整、时间块无法显示、只读和已有设置暂不可用等提示。

## 文件职责

| 路径 | 变更 |
| --- | --- |
| `src/features/tasks/v3/TaskWorkspace.tsx`、`sidebar-counts.ts`、`TaskEditorialHeader.tsx` | 共享同日读数、按日期和清单约束读数，复用概览结构和可访问名称。 |
| 同目录 `PlanningWorkspace.tsx`、`planning-day.ts`、`PlanningAgenda.tsx`、`PlannedHabits.tsx` | 进度带、当天任务行、日期与排期提示。共用的任务栏和分页提示也采用页码用语。 |
| 同目录 `BoardWorkspace.tsx`、`usePlanningCheck.ts` | 复用行展示资料，提供完成与撤销属性、写入保护及键盘回焦。 |
| `src/components/BoardView.jsx`、`BoardParts.jsx`、`MatrixRules.jsx`、`src/time-blocks.jsx` | 共用卡片、徽标与规则摘要，每日规划按需启用清单色。 |
| `src/design-system/tokens.css`、`src/features/tasks/v3/styles/{foundation,task-shell,planning,planning-agenda}.css` | 令牌、共用圆勾、规划与看板视觉，详见 [CSS 所有权](ui-css-ownership.md)。 |
| `tests/u5-planning.test.js`、`tests/design-ownership.test.js`、`tests/planning-projection.test.js` | 组件渲染、离线事务、统计下界、投影标签和样式隔离。 |
| `tests/v3/{planning-ui,demo-build-ui,secondary-workspaces-ui,visual-baseline-matrix-ui}.test.mjs` | 日期边界改为单日期断言，保留原日期与按钮门槛。增加概览、卡片、键盘与跨列跨象限拖放验证。 |
| `DESIGN.md`、`docs/{ACTIVE,ui-css-ownership,ui-visual-baseline,ui-u5}.md` | 当前规格、状态、所有权、预期差异与验收记录。 |

## 沙箱验证

使用 Node v22.14.0、`LANG=C.UTF-8` 和 `.todo-v3-tmp.local` 下独立大临时目录。所有检查均使用合成数据。

管理者沙箱外验收（2026-12-30，Node v22.14.0、Chromium/WebKit 双引擎）：串行 core 全绿——typecheck/contracts/parity 退出 0，unit **928/928**（919+9），local **349/349**，series-epoch3 6/6，scale 9/9，date 2/2，r7-local **60/60**，build 通过。check:ui-css **0/0/46**，git diff --check 通过。浏览器专项 planning-ui **6/6**（含 U5 每日规划/看板/四象限拖放、键盘勾选与重开，双引擎）、secondary-workspaces-ui 与 demo-build-ui 通过；planning-ui 首两轮各有 1 项不同位置的时序失败（详情进出动画等待、分组拖放 sortKey），隔离复跑全过，属既有时序抖动，未放宽断言。验收中修正 1 处文案断言：任务栏读取失败提示由「任务列表版本已变化，请重新读取」改为产品语言「任务已更新，请重新读取」，同步更新 planning-ui 断言。80 张截图矩阵一轮完整生成并通过（`V3_VISUAL_MATRIX_OK 80`），daily-plan 4 张为预期改版（进度带待办 6/预计 230 分钟/逾期 1、时间轴与待安排卡片），其余场景无回归类差异。JS gzip **1,221,638 B**（71 个 JS 含 sw.js 逐文件口径），较 U4 增加 856 B，距上限 1,224,170 B 余 **2,532 B**。既有失败 r7 backup-restore records 29≠28 未在本批复现处理。PostgreSQL、真实云、原生端、真机未验；parity 仍 0/15 complete、正式发布 NO-GO。

## 管理者沙箱外复跑清单

1. 按[工程环境](v3-web-baseline-7814a24.md)准备 Node 22、中文字体、Chromium、WebKit 和全新输出目录。先在可用 Node 子进程的隔离环境复跑全量 core，再跑下列 Web 专项。使用本地合成夹具，不登录，不使用原 TODO 云服务。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" LANG=C.UTF-8
mkdir -p .todo-v3-tmp.local
export TMPDIR="$(mktemp -d "$PWD/.todo-v3-tmp.local/u5.XXXXXX")"
export TODO_WEB_FREEZE_LOG_DIR="$TMPDIR/core"
sh tests/v3/check-web-freeze.sh core serial
node --test --test-concurrency=1 tests/v3/{planning-ui,ui-polish-r6,secondary-workspaces-ui,demo-build-ui}.test.mjs
node --test --test-concurrency=1 tests/v3/{detail-interaction-ui,navigation-continuity-ui,visual-consistency-ui,calendar-touch-r6}.test.mjs
```

2. 按[视觉基线](ui-visual-baseline.md)生成两轮各 80 张，逐张与 U4 对照。每日规划预期 4 张变化，其余 76 张单列差异。额外采集看板与四象限。覆盖浅深与跟随系统、六强调色、三档密度与字号、Studio / 原版、材质、减少动态和强制颜色。抽查 320、390、861、1024 触控、1440px、侧栏折叠、长清单名及详情打开。
3. 合成今天应为 6 项、230 分钟、逾期 1 项。工作项目 2 项、105 分钟、逾期 0 项。后天全部清单 9 项、340 分钟、逾期 1 项。核对错版切换、续页下界、跨日与补充段，空时间轴和高密度重叠，56/80/112 三档、全天与列表，拖入与手动安排、方向键移动与缩放、取消、锁定及共享详情。
4. 核对状态、优先级、清单和自定义列的拖放和菜单替代，空列、只读标签、超限与分页。四象限核对默认规则移动的优先级和计划日映射、非默认规则只读、重复任务、锁定计划、失败回执、回焦及未保存草稿。月周历回归图层、`rounded` 和任务栏。完整 Web 回归可继续使用 `web-freeze-browser.txt` 与 r7-browser。PostgreSQL 与真机另行授权。

## U6 衔接

下一批为独立手机端。复用可靠的待办、预计时长、逾期口径与不完整结果保护，保持手动进度和检查项含义独立。触控按钮至少 44px，复核底部导航、详情面板和录入回焦。不要把桌面卡片布局或日历图层钩子直接套到手机。未改独立手机布局、设置弹窗、存储格式、同步协议、依赖、字体、发布配置或正式数据。
