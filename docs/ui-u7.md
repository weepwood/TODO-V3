# TODO V3 · U7 设置与弹窗

2026-12-30，基于 `codex/todo-v3-nine-batches` 的 `afdc2ca`（[U6](ui-u6.md)）。沿用 [U1](ui-u1.md) 的 C「活力清单」。使用隔离合成数据。沿用既有组件、路由和 class，JSX 仅为既有危险操作增加样式标记。未改依赖、存储键、偏好写入、数据格式、同步协议、命令执行、焦点处理或计时逻辑。未提交、推送或发布。

## 范围与入口

从 `TaskWorkspace` 的侧栏设置按钮、折叠后工具栏与命令入口追到 `AuthenticatedHost` 和合成入口，再核对 `WorkspaceSettingsShell`、`WorkspaceSettingsContent` 与共享 `SettingsLayout`。V3 账号宿主默认进入账号，合成演示默认进入外观。加载、正文、退出共用一个弹窗。八个分类保持挂载，仅当前分类显示。兼容布局保留按章节滚动的实现。

| 入口 | 真实内容和分组方式 |
| --- | --- |
| 账号与同步 | 当前工作空间卡、同步状态、重试及设备管理。权限、账号操作和平台能力按宿主呈现。合成入口不连接云。 |
| 外观与布局 | 主题和工作台外观分卡，保留跟随系统、浅深、三种材质、Studio / 原版、六色、三档密度和字号、预览、增强焦点与恢复默认。已存偏好优先，暖色原生仍固定琥珀色。 |
| 组件展厅 | 独立展示说明及原链接。兼容入口仍可内嵌公共组件，保留展厅局部尺寸预览。 |
| 快捷键 | 应用和任务快捷键分组，沿用录制、冲突提示、逐项与全部恢复。V3 继续排除尚未迁移的通用撤销、重做。 |
| 任务默认属性 | 新建任务卡内复用 ListDefaults，七行依次为清单、预计分钟、优先级、积分、计划日期、提醒时间和分组。目录分页、缺失分组保护和本机读写不变。 |
| 专注设置 | 计时周期卡内保留专注时长、短休息、长休息、长休息间隔、连续轮数。专注工作台的独立周期弹窗复用相同数值行，仅影响未来显式开始的周期。 |
| 本地数据 | 归档、检查、差异预览、任务复制和所选属性恢复。恢复按钮使用危险色，清除选择、明确确认及版本检查照旧。 |
| 提醒与平台 | 本机平台说明、通知与 CLI 入口，设备、历史及平台弹窗单独适配 Portal。没有执行授权、绑定或真实通知。 |

**其他入口。** 清单状态由选中清单打开 `TaskStatusSettings`，保留草稿、类别、颜色、排序、默认状态和版本保护。V3 详情的自定义属性由 `TaskExtensions` 编辑，沿用原详情卡、表单和共享选择器。日历选项进入 `CalendarDisplaySettings`，分别处理密度、每日上限、标题、图例、图层颜色与预览，保留应用、取消、默认值及 U4 事件配色。规划的工作时段与模板、工作周，习惯节奏及工作流设置沿用现有专业表单、可展开区域和公共控件。

**兼容范围。** 本仓库的 `components/WorkspaceSettings.jsx` 还包含更新、工作台布局、功能管理、任务与清单、专注、展厅、数据交换与备份、平台及提醒等按条件呈现的内容。功能预设、桌面与手机固定项、模块开关、任务能力和后台行为沿用 ModuleSettings。清单字段定义与状态按原能力开关显示，番茄策略和记录偏好沿用 PomodoroPreferences 等既有行。共享样式覆盖上述入口，未在 V3 主设置新增分类。没有访问独立 V2 项目。

## 结构与交互

- 桌面设置上限 960 × 760px，标题固定、导航与正文独立滚动。删除 V3 分类样式将共享卡片变为透明平面的覆盖。正文用 `--detail`，分组用 `--card`、1px 细边与 16px 圆角。480px 及以下键值行上下排列，色板改三列，材质样片与说明同行。860px 及以下保留安全区内全屏外壳和横向分类。手机仅改原设置分组、选中态、时长预设及反馈令牌，原主题切换、专注分钟保存和桌面链接不变。
- 默认朱橙 #CE341C。导航、主题、材质、开关、预设和分段控件沿用选中值，强调底、强调文字和对比前景按主题分开。按钮与输入 10px，开关保留轨道形状、滑块位置和触控区域。桌面密度 32/36/40px，窄屏主要触控不低于 44px。保留增强焦点、指针安静模式、强制颜色与减少动态效果。
- 弹窗使用比菜单更深的阴影。共享菜单和下拉保持碰撞约束和原层级。外圆角 16px 减 1px 边框及 5px 内距得到选项圆角 10px。键盘高亮为内侧 2px 轮廓，与选中底和勾选图标分开。命令面板沿用搜索初焦、范围、独立滚动的结果、固定页脚、输入法和异步执行保护。
- 保留批次 10 的 `useFocusScopeBranch`、最内层 Select 消费 Escape、输入法与长按保护、回焦及指针锁清理。Radix Dialog / DropdownMenu / ContextMenu 的关闭、交接和退出动画未改。删除或覆盖恢复沿用原按钮和禁用条件，危险底用 `--danger`，前景用 `--bg`。系统 `window.confirm` 仍由平台绘制。
- V3 桌面通知在原状态栏或行内显示。兼容 toast 仍居中、底部 42px、层级 80，兼容窄屏保留底栏避让。手机 toast 保留 84px 加安全区及嵌套页位置、7 秒撤销、聚焦暂停和撤销前的版本核对。手机页面与兼容窄屏独立验收。

## 文件职责

下表源文件相对 `src/`。测试和文档相对仓库根目录。

| 文件 | 职责 |
| --- | --- |
| `design-system/tokens.css`、`design-system/controls.css`、`design-system/overlays.css` | 遮罩和阴影、尺寸与文字、共享按钮和选择器、菜单与弹窗、键盘高亮、兼容 toast。 |
| `design-system/glisse-theme.css`、`design-system/native-appearance.css` | 材质样片的双主题颜色、Glisse 弹窗和危险按钮例外。 |
| `components/settings-layout.css`、`layouts/desktop-workbench.css`、`clean-rows.css` | 设置入口、导航和分组、外观及模块选项、快捷键。 |
| `features/tasks/v3/styles/` 下的 `settings-workflows.css`、`workspace-controls.css`、`foundation.css`、`task-shell.css` | 删除分类卡片重置，工作流分段、Portal 内表单与历史行、行内通知和状态栏。 |
| `calendar-productivity.css`、`business-views.css`、`command-points.css`、`detail-sections.css` | 日历显示配置、清单状态与预设、命令面板和属性浮层。 |
| `styles.css`、`workbench.css`、`workbench-interactions.css` | 移出旧主题选项、toast 与弹窗说明声明，归档摘要和差异值复用令牌。 |
| `selection-detail.css`、`refined-ui.css`、`layouts/mobile/android.css` | 任务菜单、字段表单与窄屏 Web 底部面板圆角。保留平台适配和手势。 |
| `features/mobile/v3/phone-settings.css`、`features/mobile/v3/phone.css` | 独立手机的设置、通知与遮罩。 |
| `features/tasks/v3/TaskWorkspace.tsx`、`platform/v3/ArchiveRestoreFields.tsx` | 迁移任务并删除分组、恢复所选属性的危险标记。 |
| `main.jsx` 及 `components/` 下的 `BackupSelection.jsx`、`KnowledgeTools.jsx`、`BoardPresetControls.jsx`、`TaskViewMenu.jsx`、`TemplateManager.jsx`、`TimelineViewPresets.jsx` | 恢复工作空间、所选内容或所示变更，删除预设和模板。仅改类名，保留保存与删除的区别。 |
| `tests/u7-settings-overlays.test.js` | 9 项单测，含真实组件服务端渲染、样式所有权、危险色对比度及焦点和通知契约。 |
| `tests/v3/` 下的 `preferences-goals-workflow-ui.test.mjs`、`visual-baseline-matrix-ui.test.mjs`、`palette-selection-ui.test.mjs`、`planning-ui.test.mjs`、`mobile-settings-ui.test.mjs`、`mobile-workspace-ui.test.mjs` | 增加八分类、卡片与高亮、搜索结果、危险菜单和确认、手机设置与撤销的计算样式断言。 |
| `DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、`docs/v3-ui-parity.json`、`docs/ui-u7.md` | 现行规格、状态与证据。parity 仅登记关联文件，保留原缺口和 partial 状态。 |

## 沙箱验证

使用 Node v22.14.0，`LANG=C.UTF-8`，`TMPDIR=$PWD/.todo-v3-tmp.local/u7`。开发与验证均在当前仓库完成。没有启动浏览器、监听回环、接入云、操作真实数据、运行原生端、安装或部署。

- 修改前相关单测按文件 **19/19**。修改后 20 个文件 **122/122**，含 U7 **9/9**。按 `scripts/test-unit.mjs` 文件范围使用 `NODE_OPTIONS=--import=tsx` 逐文件执行，合并最终相关用例复跑结果，182 个文件 **943/946**，无跳过或取消。现有 `activitywatch-summary.test.js` 夏令时 1 项、`release-gate.test.js` 预检与隔离拒绝 2 项为 `spawnSync …/node EPERM`，与 U6 沙箱记录一致。两个文件的沙箱外重试审批返回 `approval request failed`，不计通过。
- 逐文件使用 Node 与 tsx 执行，local **349/349**、series-epoch3 **6/6**、scale **9/9**、日期 **2/2**、r7-local 12 个文件 **60/60**。r7-local 的本地备份测试与既有 r7 浏览器 backup-restore `records 29 ≠ 28` 分开。该浏览器失败本批未运行、未修复、未修改断言。
- `npm run typecheck`、`npm run check:contracts`、`npm run check:ui-css`、`node scripts/check-v3-ui-parity.mjs` 与 `git diff --check` 退出 0。另与 HEAD 比对 parity JSON，仅向 sources 和 evidence 追加文件路径。CSS 53 个文件，完整重复 / 同值 / 冲突 **0 / 0 / 46 → 0 / 0 / 45**，门槛未改。附加使用 PostCSS 解析 24 个改动样式文件，包括清单外的桌面入口和日历配置。普通 parity 仍为 **0/15 complete、15 partial、0 blocked**。正式发布 NO-GO。
- 最终 `npm run build -- --outDir "$TMPDIR/build-final"` 通过，3530 个模块，总产物 4,479,614 B，CSS 原始 618,959 B。递归读取 **71 个 JS 文件，含 1 个 sw.js**。原始 3,841,639 B，逐文件采用 Node `node:zlib` 默认参数 `gzipSync` 后求和 **1,222,531 B**。对比 U6 的 1,222,526 B 增加 **5 B**，距 1,224,170 B 上限余 **1,639 B**。采用本批最后一轮的构建目录，未相加 Vite 输出的四舍五入数值。
- 审计了 settings、dialog、command、toast、SmartSelect、视觉矩阵、设计所有权、e2e 与 UI 脚本的硬编码颜色、半径、焦点、滚动、触控与文案。保留原菜单内外圆角公式、2px 选项间距要求、选中、危险操作、长列表滚动、命中和回焦断言。无文案替换或阈值放宽。`node --check` 通过 V3 测试 88 个、e2e 脚本 165 个与 UI 脚本 2 个，共 **255** 个文件。浏览器断言与截图尚未执行。

## 管理者沙箱外复跑清单

1. 按[工程环境](v3-web-baseline-7814a24.md)准备中文字体、子进程权限、Chromium 与 WebKit，仅使用隔离合成数据。复跑 core 与以下双引擎专项，检查三项受限单测的原始断言。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" LANG=C.UTF-8
mkdir -p .todo-v3-tmp.local
export TMPDIR="$(mktemp -d "$PWD/.todo-v3-tmp.local/u7.XXXXXX")"
export TODO_WEB_FREEZE_LOG_DIR="$TMPDIR/core"
sh tests/v3/check-web-freeze.sh core serial
node --test --test-concurrency=1 tests/v3/{preferences-goals-workflow,smart-select-modal,palette-selection,phone-commands,entry-loading,visual-consistency,demo-build}-ui.test.mjs
node --test --test-concurrency=1 tests/v3/{mobile-settings,mobile-workspace,planning,organization,template-presence,detail-interaction,focus-habit-binding}-ui.test.mjs
node --test --test-concurrency=1 tests/v3/{navigation-continuity,usability-continuity,workspace-journey,secondary-workspaces,touch-interaction}-ui.test.mjs tests/v3/ui-polish-r6.test.mjs
```

2. 按[视觉基线](ui-visual-baseline.md)生成两轮各 80 张并逐张对照 U6。复核 320、390、横屏、平板与宽窗，已存强调色与初始朱橙、双主题及跟随系统、六强调色、字号与密度极值、Studio / 原版、Glisse、暖色材质、强制颜色和减少动态效果。检查文字换行、深色卡面、标题层级、触控与安全区。
3. 分别从桌面侧栏、折叠工具栏、命令面板和手机入口进入设置。切遍八分类，核对重载后偏好、快捷键恢复与冲突、默认属性、专注轮次、日历显示、清单字段与状态。核对只读、失败、取消、版本失效和危险确认。使用合成宿主，真实账号、设备、通知和 CLI 授权不在复跑范围内。
4. 核对 Tab 顺序、方向键、Home/End、Enter、滚轮、输入法、长按 Escape、嵌套弹层卸载、父弹窗保留、回焦及 `body` 指针锁释放。检查命令搜索与执行、菜单及子菜单、手机完成后 7 秒内撤销、聚焦暂停及并发变更后拒绝旧撤销。按风险补跑 Web 清单。兼容入口可在独立合成夹具中核对 `e2e/ui-settings-layout.spec.js`、`ui-focus-appearance.spec.js`、`ui-overlay-*-stability.spec.js` 和 `ui-popover-motion.spec.js`，不启动独立 V2。
5. 按工程基线复核 JS 文件清单和 gzip 总量，保留既有 r7 浏览器记录数差异的独立报告。PostgreSQL、真实云、原生应用和真机未验。

管理者沙箱外验收（2026-12-30，Node v22.14.0、Chromium/WebKit 双引擎）：串行 core 全绿——typecheck/contracts/parity 退出 0，unit **946/946**（937+9，沙箱内 3 项 spawnSync EPERM 沙箱外均通过），local **349/349**，series-epoch3 6/6，scale 9/9，date 2/2，r7-local **60/60**，build 通过。check:ui-css **0/0/45**，git diff --check 通过。设置/弹窗相关浏览器七文件（preferences-goals-workflow、smart-select-modal、palette-selection、phone-commands、mobile-settings、mobile-workspace、planning）双引擎首轮 39 项通过后被服务重启打断（WebKit 系统库丢失，系统回放补齐后复跑 planning+visual-consistency 6/7，唯一失败为 planning 首项详情等待超时，该项首轮已通过、隔离复跑通过，按时序不稳定登记）。80 张截图矩阵完整生成并通过（`V3_VISUAL_MATRIX_OK 80`），settings-overlay 抽查为预期改版（分组卡、朱橙选中、SmartSelect 浮层圆角阴影）；无 U6 矩阵产物留存，未做逐张哈希对照。JS gzip **1,222,531 B** 同口径复核一致，距上限余 **1,639 B**。既有 r7 backup-restore records 29≠28 未在本批处理。PostgreSQL、真实云、原生端、真机未验；parity 仍 0/15 complete、正式发布 NO-GO。

## U8 衔接

空状态与深色逐屏校准留给 U8。优先复核设置的长说明、深色材质样片、选中及悬停对比度、危险按钮和半透明遮罩。保留 SmartSelect 的跨 Portal 焦点修复与当前浏览器门槛。手机独立路由、兼容窄屏和桌面分别验收，继续守住 JS gzip **1,224,170 B** 上限。
