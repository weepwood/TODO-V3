# TODO V3 · U1 令牌与外壳验收

2026-12-30，C「活力清单」。范围仅为设计令牌与外壳。验证使用隔离合成数据，不修改存储格式、迁移、同步协议、依赖、字体或发布配置。此页记录实现与验收依据，浏览器截图仍待管理者复核。

## 默认外观

| 角色 | 浅色 | 深色 |
| --- | --- | --- |
| 主区 `--bg` / 侧栏 `--panel` | #FFFFFF / #FAF9F7 | #1C1B1E / #232124 |
| 卡片 `--card` / 详情 `--detail` | #FFFFFF / #FCFBFA | #29272B / #252327 |
| 正文 `--text` / 辅助 `--muted` | #242120 / #696361 | #F5F1EE / #B7AFAD |
| 边线 `--line` / 悬停 `--hover` | #E9E5E2 / #F1EEEB | #403C40 / #343034 |
| 按钮 `--accent` / 文字与图标 `--accent-text` | #CE341C / #AD2A15 | #D83B21 / #FF997D |
| 白字 `--accent-contrast` / 选中底 `--accent-soft`（映射 `--active`） | #FFFFFF / #FFF0EB | #FFFFFF / #3F2623 |
| 危险与逾期 `--danger` | #961432 | #FF839E |
| 成功 `--success` / 警告 `--warning` | #147351 / #885400 | #79D9AE / #F5C376 |
| 高 / 中 / 低 `--priority-*` | #B12976 / #996000 / #2365B8 | #F68BCD / #F6B94B / #83BAFF |

- 按 WCAG 相对亮度公式计算，朱橙底与白字浅/深为 5.08∶1、4.60∶1。中优先级对白底 5.21∶1。单测同时检查三档优先级在主区、卡片与选中底均 ≥3∶1，强调文字与选中底 ≥4.5∶1。保留逾期、删除、冲突等现有文字、图标和操作标签。浏览器合成颜色与实际触控还需复核。
- 字号从小到大如下。页标题 25/27/29px，字重 700，兼容窄屏 20/22/24px。区块 12/13/15px，字重 650。任务标题 13/14.5/16px，正文 12.5/13.5/15px，辅助 11/12/13px，徽标 11/11.5/12.5px。间距 4/8/12/16/24/32px。卡片和弹窗 16px、控件 10px、徽标全圆。常规表面无投影，浮层使用主题阴影。动效令牌 120–200ms ease-out，减少动态效果时归零。
- 新默认朱橙和原有晴空、松石、鸢尾、蔷薇、石墨共六项。原有已保存强调色优先，包括明确存为蓝色的记录。保留系统主题、Studio 与原版、Glisse、原生固定琥珀色、三档密度和三档字号。设置与展厅共用选项来源。手机独立根仅接令牌及优先级，不改变布局。

## 外壳与数据口径

- 桌面默认侧栏 252px，原存储宽度继续生效。移除模块栏和固定 52px 扣减。主区保留 320px，沿用原中间宽度限制和窄屏抽屉。品牌按钮可返回上一次任务视图，搜索按钮打开原命令面板，显示已配置快捷键，默认 ⌘K。收起后搜索、账号、同步、提醒和设置由顶栏承接。实际登录宿主提供账号菜单与同步文案，合成入口沿用本地说明。
- 常用组依次为收集箱、今天、日历、专注、习惯、所有任务。收集箱沿用原清单身份与归档判断，不伪造清单。我的清单保留收藏、文件夹、归档、分类操作与排序。无颜色时按 ID 稳定分配，重命名和排序不改颜色，显式色及自定义图标优先。
- 视图收录看板、四象限、每日规划和智能清单。更多收录最近七天等筛选、标签、历史、周历、时间线、业务模块、工作台工具及任务模板。日历仍进入月历，日历事件仍在业务模块。复用原路由、未保存保护、按需加载和命令。桌面各材质共用一个焦点顺序，方向键与 Home/End 只移动焦点，Alt+上下键继续排序。Escape 在更多区域收起并返回触发器。
- 计数与列表当前筛选、页码无关。展开桌面侧栏时从 `app.taskPage` 读取同一工作区版本的一页所有待办，沿用 `BROWSE_BUDGET` 上限 200 和 `browseMatcher` 的本地日期、时区规则。今天包含计划日期早于今天的待办。返回续页时显示已确认下界 ≥N，未命中不显示 0。取消、错版、失败不发布该次计数。没有可解释待办数的日历、专注、习惯不显示数字。合成样例预期收集箱 2、今天 6、所有任务 11，其他三张清单 4/3/2。

## 文件与职责

| 路径 | 变更 |
| --- | --- |
| `src/design-system/tokens.css`、`src/appearance.jsx`、`src/component-gallery-entry.jsx`、`src/components/settings-layout.css` | 令牌、normalizeAppearance 缺省色、展厅、色板列数 |
| `src/styles.css`、`src/workbench.css`、`src/product-ui.css`、`src/features/mobile/v3/phone.css` | 共享、紧凑和手机优先级映射 |
| `src/features/tasks/v3/styles/` 下的 `foundation.css`、`task-shell.css`、`editorial-task-canvas.css`、`navigation-motion.css`、`workspace-controls.css` | 标题阶梯、优先级、工具栏容器及旧模块栏样式清理 |
| `src/features/tasks/v3/TaskWorkspace.tsx`、`src/features/tasks/v3/sidebar-counts.ts` | V3TaskWorkspace 入口编排、useSidebarCounts 版本保护 |
| `src/core/list-appearance.ts`、`src/components/SidebarRow.jsx` | sidebarColor、清单点和计数的可访问名称 |
| `src/layouts/` 下的 `WorkspaceSidebar.jsx`、`DesktopNav.jsx`、`WorkspaceFrame.tsx`、`desktop-nav-focus.js`、`desktop-workbench.css` | 单侧栏、旧兼容入口保留、工具归位、焦点与桌面样式 |
| `src/shell-design.css`、`src/panel-layout.jsx` | 三列栅格、clampPanel 和面板缺省值 |
| `src/design-system/GlisseNavigationLens.jsx`、`src/design-system/glisse-theme.css` | 可选玻璃选中层跟踪新侧栏 |
| `tests/u1-shell.test.js`、`tests/v3/fixtures/sidebar.mjs`、`scripts/test-ui-studio.mjs` | 七项单测、公共展开路径、独立 Studio 检查脚本的跳转路径 |
| `DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、本文 | 现行规格、状态、审计边界、矩阵预期及验收清单 |

## 浏览器复跑清单

先审计了旧 `.rail`、按钮名称和分组、菜单项、搜索触发器、焦点顺序、蓝色初值、标题与控件尺寸、圆角、字号极值和展厅选项。旧九项工作台菜单的对齐改为核对展开后十三个入口的完整键序及几何。旧指示器检查改为任务和模块共享同一节点，继续检查切换、焦点返回和减少动效。新增计数、调宽、收起后的入口及矩阵双根计算令牌断言。保留原对比度、溢出、键盘和触控门槛。

以下路径均在 `tests/v3/` 下。前四组为本批更新的 Web 用例。管理者使用隔离合成数据按 [视觉基线](ui-visual-baseline.md) 与 [工程基线](v3-web-baseline-7814a24.md) 复跑 Chromium、WebKit，并逐张分类 80 张截图。

1. 导航和偏好覆盖 `navigation-continuity-ui.test.mjs`、`usability-continuity-ui.test.mjs`、`workspace-journey-ui.test.mjs`、`entry-loading-ui.test.mjs`、`smart-select-modal-ui.test.mjs`、`preferences-goals-workflow-ui.test.mjs`。
2. 视觉与构建覆盖 `visual-baseline-matrix-ui.test.mjs`、`visual-consistency-ui.test.mjs`、`demo-build-ui.test.mjs`、`ui-polish-r6.test.mjs`。
3. 清单与规划覆盖 `detail-interaction-ui.test.mjs`、`organization-ui.test.mjs`、`calendar-touch-r6.test.mjs`、`planning-ui.test.mjs`、`project-archive-ui.test.mjs`、`project-forecast-ui.test.mjs`、`project-goals-ui.test.mjs`、`r705-tail-ui.test.mjs`。
4. 低频入口和模块覆盖 `analysis-workspaces-ui.test.mjs`、`bundle-template-ui.test.mjs`、`focus-habit-binding-ui.test.mjs`、`plan-baseline-ui.test.mjs`、`review-goal-polish-ui.test.mjs`、`review-partitions-ui.test.mjs`、`running-recovery-ui.test.mjs`、`secondary-workspaces-ui.test.mjs`、`statistics-evidence-ui.test.mjs`、`template-presence-ui.test.mjs`。
5. 直接相关的既有回归包括 `task-row-geometry-ui.test.mjs`、`touch-interaction-ui.test.mjs`、`palette-selection-ui.test.mjs`、`detail-lifecycle-ui.test.mjs`、`mobile-workspace-ui.test.mjs`、`mobile-search-ui.test.mjs`。全局令牌影响其他页面，宜复跑 `web-freeze-browser.txt` 中全套 Web 检查。
6. 同步更新了 `pg-integration.test.mjs` 的导航路径。它不在纯 Web 清单内，仍需单独具备隔离 PostgreSQL 验收环境，不作为本批运行项。

## U2 衔接

优先接入圆形勾选与完成反馈、分组卡片、标题下元数据和清单色。保留本批优先级令牌、拖柄和命中区。区分检查项与独立子任务。今天待办数包含逾期计划，存在续页时只有下界，不能用作完成率分母。详情、日历内部工具栏、规划与独立手机布局按后续批次验收。
