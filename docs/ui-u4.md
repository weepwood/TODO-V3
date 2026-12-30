# TODO V3 · U4 日历

2026-12-30，基于 `0cb7184`，承接 [U1 令牌与外壳](ui-u1.md)、[U2 任务行](ui-u2.md) 和 [U3 详情栏](ui-u3.md)。本批限 V3 Web 月历、周历及其年历、当日日程和日历任务栏入口。只用隔离合成数据。浏览器、截图与真机待管理者验收。

## 操作与数据口径

- 日期前后切换、直接跳转、回到今天、规划清单、新建事件和周工具沿用原入口。网格上方只留「日历选项」和独立的当日日程按钮。选项使用共享 `PropertyActionPopover`，内容有原生复选框和子对话框，采用 `aria-haspopup="dialog"`。Radix 维护 `aria-expanded`、打开时的 `aria-controls`、碰撞定位、焦点循环与 Escape 回焦。
- Enter 或空格打开，Tab / Shift+Tab 依次访问年度切换、任务栏显隐、图层折叠、八个图层及显示配置。图层默认展开，修改后保持浮层打开。年度或任务栏切换后收起，年历内可返回原月历或周历。显示配置继续使用原对话框和窄屏面板，关闭后回到「显示配置」。图层写入失败时在选项内显示提示，收起后在日历上方保留。显示保存失败仍保留草稿与旧配置。
- 月、周查询原本就返回同一批次的 `data.boardLists`。通过 `task.listId` 找到清单，调用 U1 的 `sidebarColor`，再通过任务 ID 匹配事件的 `ownerId`。有效六位色优先，缺色按清单 ID 稳定分配。主占位、补充段、已完成和锁定任务的安排都不依赖拖动快照。没有新增查询或读取额度。
- 只有「任务安排」默认随清单。周期、截止、日历事件、完成记录、习惯、专注和重复预测保留 `CALENDAR_LAYER_COLORS`。已有的手动图层色优先于两种默认值，恢复默认可撤销覆盖。设置说明和图例共用同一组跟随清单的图层。历史共享入口仍用原默认集合。
- 全天条、月历定时项、周时间块和更多浮层共用 3px 左色条、浅底和正文色。常态混色比例 Studio 15%、原版 18%，悬停分别 22%、25%。不对整个预测条降透明度。外部、周期、截止与预测的虚线、冲突警示和独立键盘焦点保留。按 sRGB 通道单调性，浅色用纯黑、深色用纯白界定最不利混色，向不利方向取整后，文字对比度下界分别为 **8.69∶1、6.69∶1**。此计算覆盖 U1 两套基础色板及任意六位事件色。浏览器实际混色、材质和系统高对比度仍需复核。
- 今日格有 2px 强调色内描边，周历今日列头有 3px 底线，当前时刻线同色。选中底色及月历选中日下划线可与今日同时显示。保留原 FullCalendar 网格测量和吸顶逻辑。显示密度、全天标题模式和每日上限仍从原偏好读取。月历定时项隐藏重复色点，周历仅为可缩放的结束端绘制手柄。减少动态效果时禁用网格拖回动画。
- 年历保留 12 个月、四档密度、未知月份斜纹与原统计提示。当日日程复用当前批次和启用图层，按原本地时间及不含结束日的规则筛选。保留只读项、可能不完整、空状态、错版与重试文案。短事件仍可通过 44px 高的独立日程行进入。日历任务栏的手动安排与拖放、`touchcancel`、`revert`、手势版本校验、`executeFromView`、事件编辑与任务详情均走已有路径。

## 文件职责

| 文件 | 职责 |
| --- | --- |
| `src/features/tasks/v3/PlanningWorkspace.tsx` | 仅给月历和周历传同批清单。原清单筛选和任务栏参数保留。 |
| `src/features/tasks/v3/CalendarWorkspace.tsx` | 复用选项浮层、图层与设置，连接任务色、图例、当日日程和失败提示。 |
| `src/core/calendar-display.js` | `calendarTaskColors` 建立任务颜色映射，`applyCalendarDisplay` 和 `calendarLegendItems` 兼容原调用。 |
| `src/components/CalendarDisplaySettings.jsx` | 按调用方传入的图层集合显示「跟随清单」或「默认颜色」。 |
| `src/components/CalendarGrid.jsx` | 仅 `rounded` 入口启用 FullCalendar 7 样式钩子和减少动态效果适配。 |
| `src/features/tasks/v3/styles/planning.css`、`planning-agenda.css` | 前者负责日历表面、事件、浮层、年月周与日程状态，后者负责任务栏浮动拖柄。详见 [CSS 所有权](ui-css-ownership.md)。 |
| `tests/u4-calendar.test.js` | 8 项 Node 渲染及静态契约。加载器只跳过 CSS 资源，实际样式用 Vite 已有的 PostCSS 单独解析。 |
| `tests/design-ownership.test.js`、`tests/v3/{planning-ui,demo-build-ui,visual-baseline-matrix-ui}.test.mjs` | 选择器归属和浏览器验收，详见下表。 |
| `DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、`docs/ui-u4.md` | 现行规格、状态、样式边界、预期差异和本批记录。 |

## 断言审计

修改前检索 tests、e2e 和 scripts 中的工具栏名称、图层选项、日程列表、年度视图、网格钩子、事件类型与选中态。以下四个已有测试文件随 U4 更新。

| 路径 | 调整和保留的门槛 |
| --- | --- |
| `tests/design-ownership.test.js` | 原窄屏工具栏整行图层断言迁到 Portal 中的独占整行和两列布局，继续核对单一所有者。拖柄选择器仍只允许出现在任务栏样式。 |
| `tests/v3/planning-ui.test.mjs` | 通过日历按钮打开按名称定位的 Portal。保留任务栏排期与拖放结果、周期开关及持久化、年度月份数、错版重试与取消、网格身份、焦点、滚动误差、更多入口与收起后行高。增加键盘顺序、Escape 回焦、两种写入失败、显示偏好重开、颜色恢复、窄屏边界和 44px 命中检查。 |
| `tests/v3/demo-build-ui.test.mjs` | 仍要求七个列头、选中日期及背景精确匹配、外框 16px 和 Studio 15% 混色。另查周历今日列头的强调色底线及固定日期。 |
| `tests/v3/visual-baseline-matrix-ui.test.mjs` | 保留 80 张、原日期、标题、新建事件、命中与溢出检查。增加选项语义、今日描边、清单色条与桌面侧栏对齐、实际混色和文字 ≥4.5∶1。 |

`calendar-touch-r6` 的短事件中心、列表五点命中、空白格净距，`detail-interaction-ui` 的网格填满、吸顶与弹窗，`scripts/test-ui-studio.mjs` 的列头选择器仍有效。历史 `e2e/ui-calendar-*`、`v09`、视觉与周期脚本走共享兼容入口，保留其常驻按钮和颜色默认值。未改脚本门槛、兼容入口、独立手机用例和 parity 登记。

## 沙箱验证

使用 Node v22.14.0、`LANG=C.UTF-8` 和项目内独立临时目录。下表为终版结果。未监听回环地址、启动浏览器、登录或调用原生和发布流程。

| 检查 | 实测 |
| --- | --- |
| `npm run typecheck`、`npm run check:contracts`、`node scripts/check-v3-ui-parity.mjs` | 均退出 0。普通 parity 为 0/15 complete、15 partial、0 blocked。正式门禁维持 NO-GO。 |
| `npm run check:ui-css`、`git diff --check` | 53 个 CSS 文件、4,636 条规则、13,604 条声明。完整重复 / 同值 / 冲突 **0 / 0 / 46**，空白检查通过。 |
| 相关单测、`node --import=tsx tests/v3/local.test.mjs` | 28 个相关文件逐文件汇总 **167/167**，含 U4 **8/8**。合成 SQLite **349/349**。均无跳过或取消。未运行完整 npm test。 |
| `node --check` 与 esbuild | 3 个修改的浏览器脚本、7 个相关脚本和 Studio 脚本共 11 个语法检查通过。演示与规划两份合成夹具内存打包成功，JS 和 CSS 均含对应钩子。浏览器断言未执行。 |
| `npm run build -- --outDir "$out"` | 3,528 个模块，27.01 秒，产物 4,452,233 B，JS 原始 3,836,681 B，CSS 596,536 B。最大 JS 分块 PlanningWorkspace 415,232 B。 |
| [逐文件 gzip 口径](v3-web-baseline-7814a24.md#构建与包体) | 递归统计全部 71 个 JS，确认含 `sw.js`，逐文件执行 Node `gzipSync` 默认参数后相加。**1,220,782 B**，较 U3 的 1,220,379 B **增加 403 B**，距 1,224,170 B 上限余 **3,388 B**。 |

首轮所有权断言发现任务栏镜像误放在 planning.css，移回 planning-agenda.css 后 16/16 通过。首轮相关测试使用命令行 `--import=tsx`，时区子进程未继承加载器，报 `ERR_UNKNOWN_FILE_EXTENSION`，涉及 `habit-plan.ts`。改用项目单测脚本相同的环境变量后整组复跑通过。复跑相关单测可用 Bash。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" LANG=C.UTF-8 NODE_OPTIONS=--import=tsx
mkdir -p .todo-v3-tmp.local
export TMPDIR="$(mktemp -d "$PWD/.todo-v3-tmp.local/u4.XXXXXX")"
files=(tests/{u1-shell,u2-task-list,u3-detail,u4-calendar,calendar-display,calendar-layers,calendar-projection,design-ownership,disclosure-motion,list-appearance,planning-comparison,planning-projection,planning-quality,phone-calendar,review-calendar,task-list-interaction,task-period,task-schedule,time-invariants,timeline-edit,timeline-view-presets,v15-motion,v3-command-planning,v3-entity-reader,v3-schedule-reader,v3-task-page-request,v3-workspace-ui}.test.js tests/v3-workspace-route.test.ts)
for file in "${files[@]}"; do node "$file" || exit 1; done
```

## 管理者沙箱外复跑清单

1. 按[工程环境](v3-web-baseline-7814a24.md#环境前置清单)准备 Chromium、WebKit、中文字体与全新输出目录。只用隔离合成夹具。先跑以下专项，再按[矩阵步骤](ui-visual-baseline.md#复跑与比较)采集两轮各 80 张，与 U3 对照逐张归类。预期 8 张月历差异，其他 72 张逐项排查。构建演示与常规 Web 入口分别检查。

```bash
node --test --test-concurrency=1 tests/v3/{planning-ui,calendar-touch-r6,detail-interaction-ui,demo-build-ui}.test.mjs
node --test --test-concurrency=1 tests/v3/{navigation-continuity-ui,secondary-workspaces-ui,entry-loading-ui,visual-consistency-ui,mobile-calendar-ui}.test.mjs
```

2. 抽查 320、390、861、1024 触控及 1440px，含详情打开和侧栏折叠。覆盖浅深与跟随系统、六色、三档字号、三档密度、Studio 和原版、可选材质、强制颜色和减少动态效果。确认浮层不溢出、子对话框位于选项之上、键盘往返、图层读写失败和重开恢复。切换年度、日期、任务栏与周视图，核对选中日和今日重合、分离的视觉反馈。
3. 核对全天、定时及补充段、外部与周期事件、长标题、冲突标志、密集更多浮层、当前时刻线和年历未知月份。检查拖动及缩放、跨日、触控取消、任务栏拖放和键盘替代、错版回滚、点击开详情与编辑、新建、保存失败及无效提交。另做实体触屏验收。完整 Web 回归可沿用 `tests/v3/web-freeze-browser.txt` 和 r7-browser，既有备份恢复数量差异单列。

## U5 衔接

后续规划、看板、四象限仍通过现有外壳和共享详情打开任务。保留同版清单资料、日历的独立 `rounded` 钩子、任务栏拖动和手动安排双入口。日历的图层覆盖只属于日历偏好。每日规划时间轴、看板和四象限不继承这组样式。本批未启动 U5，未改独立手机布局、数据结构、同步协议、依赖及发布配置。
