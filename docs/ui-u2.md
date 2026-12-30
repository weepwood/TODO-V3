# TODO V3 · U2 任务行与列表

2026-12-30，基于 `c3665a1` 的 [U1 活力清单](ui-u1.md)。本批改动 V3 任务工作区的列表、今天概览和快速录入。验收使用隔离合成数据。浏览器、截图和真机尚未验收。

## 行、分组与录入

- 今天、普通清单、智能清单结果和搜索继续使用同一 `TaskRow`。组卡片使用 `--card`、16px 圆角、1px `--line`、无投影，保留组计数、折叠、菜单、空组落点与外侧拖柄。已完成分组降低标题字重和颜色，历史行保留删除线、完成时间和取消完成操作。
- 未完成环使用 `--muted` 或 U1 低、中、高优先级令牌。辅助说明包含优先级及可用的长按动作。完成时使用 `--accent` 与 `--accent-contrast`，默认朱橙底白勾，其他强调色沿用主题的对比前景。按压 120ms、填色 180ms，退出列表的本机成功完成沿用 150ms 非交互退场层。删除与改期不产生完成反馈。减少动态效果时直接落位，强制颜色使用系统配色。
- 桌面精细指针的视觉圈 / 真实按钮为 20 / 32px，窄屏和粗指针为 22 / 44px。宽屏触控单独预留拖柄区域。精细指针静止时隐藏拖柄和更多，悬停、聚焦及拖动时显现。选中与批选使用 `--accent-soft` 和左侧强调条，选择模式以方形选择按钮替换完成按钮。
- 桌面标题下是清单彩点、名称、自定义图标、计划或完成日期、重复、检查项、扩展列、周期、状态、进度、积分和标签。右边聚合计划逾期、截止、跟进、阻塞、冲突与时长。主区容器 ≤540px 时徽标折到副行下。沿用原字段偏好，单清单默认省去重复的归属，预计时长可从「视图 → 显示字段」开启。清单点复用 U1 按 ID 生成的颜色，已有颜色优先。
- 改期按钮与标题按钮独立，键盘依次访问可用的拖柄、完成或选择、标题、改期和更多操作。原有多选、滑动、原位编辑、命令面板定位、拒绝过期写入及回执路径保留。兼容窄屏保留原双轨与无元数据回退。独立手机只把已完成圆圈映射到强调色和对比色。
- 检查项进度统一写「1/3 检查项」。确知为空时不显示，超读取预算仍提示「检查项待读取」。详情的独立子任务、父子关系及检查清单编辑不变。任务自身的手动进度与检查项数量可以同时显示。
- 快速录入的虚线卡片包住表单、识别预览和回执，空输入时桌面提示 Enter。沿用原有自然语言解析、中文组字、Esc 保留原文、Enter 连续添加、重试同一请求和冲突后明确放弃。下一步行动仍在录入之后。

## 今天概览口径

未筛选的今天页和桌面侧栏共用 `useSidebarCounts` 的一次 `app.taskPage` 读取。折叠侧栏后仍能单独支撑今天概览。读取受工作区实例、视图版本、本地日和时区约束。切换或取消时忽略过期结果，失败不拿当前可见列表补数。当前筛选、折叠和页码不参与聚合，其他视图不显示这张卡。

| 指标 | 统计范围 |
| --- | --- |
| 待办 | `browseMatcher` 的 today 匹配，计划日在今天或之前的待办 |
| 预计时长 | 上述待办的 `durationMinutes` 之和，单位为分钟。若有时长缺失或不满足正整数约束则隐藏此项 |
| 逾期 | 上述待办中匹配 overdue 的子集，计划日早于今天。今天早些时候和仅有独立截止日期的任务不计入 |

日期和浮动时间按自然日，瞬时及带时区时间按视图时区投影。只读所有待办的首个有界页，沿用 `BROWSE_BUDGET` 的 200 上限。有续页代表可能还有未检查行。各正值显示 ≥N，未证实的零值省略。没有已确认的今天匹配时省略整卡。完整空结果为 0、0 分钟、0。没有完成率或完成环。标题或分组中的「本页」数量仍只描述当前页。

合成样例在今天显示 **6 项、230 分钟、逾期 1 项**。完成「制定本周计划」后为 **5 项、210 分钟、逾期 0 项**。「检查 V3 索引性能」显示「1/3 检查项」，保留独立日期按钮与截止徽标。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `src/features/tasks/TaskRow.jsx`、`TaskRowParts.jsx` | 复用原控件、字段和事件，分配标题、副行及徽标，修正检查项文案和辅助说明 |
| `src/components/ListIcon.jsx`、`src/core/list-appearance.ts` | 清单彩点和自定义图标，说明稳定配色的共用范围 |
| `src/features/tasks/v3/sidebar-counts.ts`、`TaskEditorialHeader.tsx`、`TaskWorkspace.tsx` | 限额投影及筛选、版本与时区保护，概览、录入容器和成功完成标识 |
| `src/task-list.jsx`、`src/components/useTaskListMotion.js` | 可选 Enter 提示和退出行的装饰勾。保留 dnd-kit、虚拟行测量及回焦路径 |
| `src/features/tasks/v3/styles/task-shell.css`、`editorial-task-canvas.css` | 圆勾和操作目标、卡片、标题与副行栅格、主题及容器适配 |
| `src/features/mobile/v3/phone.css` | 仅已完成勾选颜色 |
| `tests/u2-task-list.test.js` | 8 项组件渲染、令牌、可访问名称、字段开关、统计口径和下界测试 |
| `DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、本文 | 现行规格、验证状态、样式职责及预期差异 |

## 断言审计和浏览器复跑

先检索 tests、e2e 和 scripts 中的任务行、勾选、拖柄、分组、录入、检查项与子任务同类断言。以下路径均在 `tests/v3/`。保留命中、标题宽度、焦点、对齐误差、滚动、拖放结果和溢出门槛，未调整 CSS 基线或截图数量。

| 更新的文件 | 原断言和本次验收 |
| --- | --- |
| `workspace-journey-ui.test.mjs` | 透明平铺组和录入零边框改为实际主题卡面与线色、16px 圆角、1px 实线组和虚线录入、无投影。标题对齐、首行距离、多选槽位和快捷改期照旧 |
| `task-row-geometry-ui.test.mjs` | 原桌面方框按 8px 内缩和 14px 内容测量，改为按 border-box 检查 20px / 6px 或 22px / 11px 圆圈、50% 圆角和两端副行对齐。保留真实按钮和边角命中，新增 1024px 触控、侧栏折叠、时长字段、逾期刷新和计算颜色 |
| `task-grip-ui.test.mjs` | 将桌面常驻可见改为静止隐藏、悬停完全可见、键盘可见且有轮廓，仍要求中心命中、21px 桌面槽、窄屏 ≥44px、键盘取消与跨组落点 |
| `visual-baseline-matrix-ui.test.mjs` | 今天增加三个准确数值，选中行增加「1/3 检查项」且排除「子任务」，沿用原 80 张矩阵 |
| `pg-integration.test.mjs` | 原「0/1 子任务」改为在行副行精确查找「0/1 检查项」并排除旧名称。独立子任务的标签和输入断言保持。此项需要另行授权的隔离 PostgreSQL 环境 |

管理者在沙箱外使用隔离合成数据复跑 Chromium 和 WebKit。按 [视觉基线](ui-visual-baseline.md) 和 [工程环境](v3-web-baseline-7814a24.md) 准备环境和新输出目录。

1. 先跑上表前四个文件和 `demo-build-ui.test.mjs`、`visual-consistency-ui.test.mjs`。对照 U1 逐张登记 80 张差异。核对浅深主题、六色、Studio / 原版、字号和密度三档。抽查 320、390、861、1024 和 1440px，含详情展开、长名称和所有字段。
2. 复跑 `check-hold-ui.test.mjs`、`touch-interaction-ui.test.mjs`、`palette-selection-ui.test.mjs`、`navigation-continuity-ui.test.mjs`、`ui-polish-r6.test.mjs`、`planning-ui.test.mjs`。核对拖动及跨组取消、焦点环、选区、搜索定位和高亮、折叠恢复、分页、加载更多、键盘完成后的回焦。V3 当前列表按页读取，原共享虚拟列表分支仍保留，未为验收强开虚拟化。
3. 复跑 `checklist-capture-ui.test.mjs`、`capture-r702-ui.test.mjs`、`detail-interaction-ui.test.mjs`、`next-action-ui.test.mjs` 和 `mobile-workspace-ui.test.mjs`。确认解析、连续添加、冲突保留和重试，详情「子任务」入口独立。建议按 `web-freeze-browser.txt` 与 r7-browser 完整复核，单列 U1 已记录的备份恢复浏览器用例。

## 沙箱验证记录

- 重启后在 Node v22.14.0 下执行 `node --import=tsx tests/u2-task-list.test.js`，**8/8** 通过。5 个修改的浏览器测试文件均通过 `node --check`。未启动监听或浏览器。
- `npm run check:ui-css` 检查 53 个文件，完整重复 / 同值 / 冲突 **0 / 0 / 46**。`npm run check:contracts`、`node scripts/check-v3-ui-parity.mjs` 和 `git diff --check` 退出 0。普通 parity 仍为 0/15 complete、15 partial、0 blocked。
- `npm run build` 指定独立临时输出目录，3528 模块，产物 4,440,815 B。按 [工程基线](v3-web-baseline-7814a24.md#构建与包体) 对 71 个 JS 文件含 `sw.js` 逐个用 Node zlib 默认参数 gzip 求和，**1,219,379 B**，比 U1 增加 697 B，距 1,224,170 B 上限余 4,791 B。
- 服务重启前 `TODO_WEB_FREEZE_SERIAL=1 npm test` 的 pretest 类型检查通过，测试退出 1，按文件 175/177。逐文件统计 **900/903**，无跳过或取消。`activitywatch-summary.test.js` 的夏令时和 `release-gate.test.js` 的两项拒绝检查均报 `spawnSync … EPERM`。独立调用纽约时区日期计算得到 23 和 25 小时，原失败项仍需复跑。
- 重启前 local 349/349、series-epoch3 6/6、date 2/2。r7-local 已完成 7 个文件共 30 项，全部通过。请复跑完整 r7-local 和 scale，重启时两组均未完成。

## U3 衔接

后续若处理详情区，请沿用 `data-row-id`、`data-task-id`、行标题按钮和改期按钮的独立焦点路径，验证关闭详情后回到原任务。继续区分检查项计数、手动进度与独立子任务。概览只有一页待办的统计，不能作为完成率分母。本批未改详情内部、日历、规划、看板、四象限或独立手机布局，也未改存储、协议、依赖、字体和发布配置。
