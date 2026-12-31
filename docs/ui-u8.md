# TODO V3 · U8 空状态、深色校准与全量复验

2026-12-30，基于 `codex/todo-v3-nine-batches` 的 `5d173ff`（[U7](ui-u7.md)）。延续 C「活力清单」，默认浅色朱橙 #CE341C。仅用隔离合成数据。未新增依赖，未改存储键、数据格式、同步协议、偏好写入、焦点管理、计时、撤销或版本核对。未提交、推送或发布。

## 范围与入口

| 场景 | 真实条件与主行动 |
| --- | --- |
| 今天 | 桌面未筛选的今天使用太阳图标和「今天没有待办」。添加任务聚焦已有快速录入框，保留原草稿、日期上下文和提交保护。手机复用加号的录入入口。 |
| 清单 | 依据分组中的实际任务判断，空分组和「未分组」标题保留。折叠有内容的组不会触发空态。使用「还没有待办」兼容隐藏已完成的偏好。首次进入没有可用清单时，读取器返回空查询和空任务页，展示「新建清单」进入原目录弹窗。 |
| 搜索与筛选 | 桌面使用放大镜和「清除条件」，与原筛选表单共用清除逻辑，保留当前视图或清单范围。智能清单、已完成可回到所有任务。回收站只提示用途。分批浏览只说明本页结果，继续使用原翻页控件。 |
| 看板 | 完整读取、当前范围内无待办且无已完成时，显示一处看板图标和操作。选定清单可直接打开清单，其余可查看所有任务。保留分组、列头、筛选、统计与原网格。仅部分列空、隐藏已完成、分页及四象限沿用列级提示。 |
| 独立手机 | 今天、清单、未来七天、已完成等复用 PhoneRows，使用「新建待办」。搜索有条件且无结果时提供「清除筛选」，一次清空输入与已应用的关键词、状态、优先级、清单和标签。保留原输入法、等待、禁用、加载更多和返回路径。 |

## 结构与交互

- 桌面及窄屏复用 WorkspaceState，手机沿用 phone-empty。已有 Lucide 图标为 36px，四边各 16px 柔和强调底，图标从辅助技术中隐藏。文字状态与按钮分开。粗指针及手机主行动最小高度 44px。错误的重新读取和加载状态独立。
- 桌面列表完成命令成功后沿用状态栏显示「任务已完成」。原退出视觉层的完成勾改为强调色圆勾，并显示标题删除线。手机保留原回执，成功勾增加衬底，内容可滚动至通知上方。7 秒撤销、聚焦暂停、失败提示与旧版本拒绝均沿用原实现。
- 全局减少动态效果覆盖后载样式、行内排序过渡、Portal、伪元素及背幕。六个时间令牌归零，关闭 CSS 动画、过渡时长、延迟和平滑滚动。月历事件列表保留 min-height 的 0 秒时长、1 毫秒延迟，避免 ResizeObserver 同轮改高。共享日历的两个入口均关闭拖放回弹。逐一核查列表、看板、详情和折叠的 Web Animations 调用、Glisse 导航、Disclosure 及详情关闭的偏好判断。运行时切换仍需双引擎实测。
- 依照本地设计技能的可访问性、布局、文字、色彩与反馈检查项审查 Web。外部 HIG 页面和固定版本参考请求返回 404，本批证据来自项目源码、令牌计算与合成数据。没有根据截图推断对比度。

### 对比度与材质

使用 CSS 实际 sRGB 值线性化，按相对亮度计算 (L亮 + 0.05) / (L暗 + 0.05)。先混色再计算，断言用未舍入数值，正文 ≥4.5∶1，大字及关键控件 ≥3∶1。经典六色和暖色原生琥珀均检查浅、深、跟随系统暗色，覆盖卡片、主区、侧栏、详情、选中与悬停底。以下为抽样，单位为比值。

| 样本 | U7 | U8 | 调整 |
| --- | ---: | ---: | --- |
| 经典深色朱橙控件 / 悬停底 | 2.82 | 3.03 | 保留 #D83B21 和白色文字，悬停底 #343034 改 #2F2B2F。 |
| 经典深色关闭开关滑块 / 轨道 | 2.15 | 7.96 | 深色滑块由白色改为主区底色。 |
| 暖色深色说明 / 悬停底 | 4.26 | 4.99 | 辅助色 #98989F 改 #A5A5AC。 |
| 暖色深色说明 / 选中底 | 4.37 | 5.11 | 与跟随系统暗色共用校准值。 |
| 暖色浅色琥珀控件 / 悬停底、选中底 | 2.92 / 2.96 | 3.05 / 3.09 | 琥珀填色 #B4791F 改 #B0761E，前景 #09090A。 |
| 暖色浅色手机概览渐变末端文字 | 4.10 | 4.73 | 暖色材质端点从 88% 调为 95% 强调色，其余仍为 88%。 |

- 经典深色正文 / 卡片 **13.17**，说明 / 卡片 **6.87**，选中文字 / 选中底 **6.68**，强调文字 / 悬停底 **6.70**，白字 / 主按钮 **4.60**，选中边框 / 选中底 **3.02**。深色青绿选中底上的说明 **4.53**。经典浅色默认按钮白字 **5.08**。危险按钮使用主区色文字与危险底，浅色 **8.60**、深色 **7.34**，深色危险菜单文字 / 悬停底 **5.97**。保留原禁用和确认条件。
- 设置长说明控制行长、行距与断行。经典样片增加强调色块，三种样片的内部小面板都加内描边。桌面和手机的共享深色遮罩黑色不透明度由 56% 调为 64%。样片本身不承载文字，选中信息仍由标签、描边和按下状态传达。把白色底图、64% 黑遮罩和 96% 深色主区底按顺序合成，Glisse 弹窗的说明和危险文字分别为 **7.74** 与 **7.14**。Glisse 透过不同底图的实际合成色、强制颜色及实机差异需复验。

### CSS 冲突收敛

审计 53 个文件。完整重复 / 同值 / 冲突从 **0 / 0 / 45** 到 **0 / 0 / 1**。对照共享导入顺序，删除同一上下文、相同选择器和属性下已被后置声明覆盖的 48 条早期声明。保留 `[data-disclosure-moving]` 的 `overflow:hidden` 到 `overflow:clip` 回退，未改审计脚本或门槛。详见 [CSS 所有权](ui-css-ownership.md)。静态审计不覆盖所有权重、简写、媒体条件或渲染差异。

### R7 备份恢复根因与证据

U1 干净基线已有 `records 29 !== 28`。追溯 `c6bd474`，目标历史加入后，`repository.ts` 的 `saveProjectGoal` 一次创建写入 `project-goals` 和 `project-goals:history`。注册表把两者都映射到 goals。浏览器夹具通过当前仓库创建目标，却仍按引入历史前的单条目标计数。恢复遍历 fullBackupSections 的行为正确。

| 夹具 | confirmed | visible | metadata | goals | preferences | attachment-metadata | attachment-binary | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 历史引入前 | 8 | 8 | 1 | 1 | 3 | 2 | 5 | 28 |
| 当前创建 | 8 | 8 | 1 | 2 | 3 | 2 | 5 | 29 |

- 初始旧版合成工作区只写当时存在的目标键。当前夹具使用真实创建命令和固定时间。两者均保留主题、置顶、长备注草稿和两份附件，分块为 2 + 3。没有从现代备份或恢复结果中删记录，产品代码未改。
- 同一套种子经 SQLite 实际导出、分段恢复、重新打开，逐节比较源记录与恢复记录，验证上表和草稿。浏览器测试将两套种子放在独立上下文，保留原 28 条断言，单独验证新版、源文件总数、两个目标键及创建历史内容，同时核对中断、根发布、索引、附件、只读和源空间不变。IndexedDB 两引擎尚未运行。

## 文件职责

下表源码路径相对 `src/`，其余相对仓库根目录。

| 文件 | 职责 |
| --- | --- |
| `features/tasks/v3/WorkspaceState.tsx`、`TaskWorkspace.tsx`、`styles/secondary-workspaces.css` | 共享状态、任务空态与操作、空清单回退、筛选复用、成功状态与图标。 |
| `features/tasks/v3/PlanningWorkspace.tsx`、`BoardWorkspace.tsx`、`components/BoardView.jsx` | 规划入口传入空态，适配器仍只渲染原 BoardView，按范围和完整性显示一次。 |
| `features/mobile/v3/MobileWorkspace.tsx`、`PhoneRows.tsx`、`phone.css`、`phone-settings.css` | 手机录入、清除条件、说明、渐变、回执与底部避让。 |
| `design-system/tokens.css`、`glisse-theme.css`、`native-appearance.css`、`components/settings-layout.css` | 明暗色、开关、全局动效、遮罩、材质样片、长说明和悬停。 |
| `components/CalendarGrid.jsx`、`features/tasks/v3/styles/planning.css` | 共享日历回弹与月历零时长布局例外。 |
| `workbench.css`、`workbench-interactions.css`、`refined-ui.css`、`shell-design.css` | 外壳、详情、日期面板、统计标题的覆盖清理及完成退出反馈。 |
| `business-views.css`、`visual-system.css`、`business-design.css`、`detail-sections.css`、`components/quantity-habit.css`、`design-system/controls.css` | 看板、习惯、历史、计划说明与组件展厅覆盖清理。 |
| `tests/u8-empty-contrast-motion.test.js`、`tests/u4-calendar.test.js`、`tests/u6-mobile.test.js` | 合成渲染、对比度、减少动态效果、日历双入口和新引导文案。 |
| `tests/v3/mobile-search-ui.test.mjs`、`tests/v3/mobile-workspace-ui.test.mjs` | 补充手机清除条件、触控和动效、窄屏清单聚焦与手机新建待办回归。 |
| `tests/v3/fixtures/backup-source.ts`、`backup-gates.ts`、`backup-restore.ts`、`tests/v3/backup-restore.test.mjs`、`tests/v3/backup-restore-browser.test.mjs` | 共用种子、旧版与当前备份的完整性证据、浏览器恢复断言。 |
| `DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、`docs/v3-ui-parity.json`、`docs/ui-u8.md` | 当前规格、收官记录、复跑与关联证据。 |

## 沙箱验证

Node v22.14.0，`LANG=C.UTF-8`，`TMPDIR=$PWD/.todo-v3-tmp.local/u8`。未运行浏览器或监听回环。未操作真实数据、云端、凭据、CLI 绑定、迁移、原生应用、打包或发布。

- 相关 9 个文件 **83/83**，含 U8 **10/10**。初次检查发现 BoardWorkspace 只允许渲染原 BoardView，已将空态渲染交回规划入口。U4 禁止在规划样式新增重要声明，U6 限制手机文件只用手机选择器，已分别改用月历局部变量及原生材质文件。三个原门禁均保留，相关文件复验通过。
- 最终代码逐文件复跑 unit **953/956**（183 个文件），剩余 3 项为下述 `spawnSync EPERM` 沙箱限制。
- 沙箱内 `activitywatch-summary.test.js` 夏令时 1 项和 `release-gate.test.js` 门禁 2 项报告 `spawnSync …/node EPERM`。两个文件的隔离复跑审批返回 `approval request failed`。另在隔离环境直接检查，纽约时区春秋日长为 [23, 25]，无签名预检和原生隔离检查分别以 `TODO_UPDATER_PUBLIC_KEY is not configured`、`native launch/build disabled` 退出 1。补充证据不计入这 3 项通过数。
- `npm run typecheck`、`npm run check:contracts`、`npm run check:ui-css`、`node scripts/check-v3-ui-parity.mjs`、`git diff --check` 通过。parity 与 HEAD 比较只有 sources、evidence 追加共 28 个路径。CSS 审计 53 文件、558,602 B、4,736 条规则和 13,927 条声明。另用 PostCSS 解析 src 下全部 68 份样式。按应用与 esbuild 合成夹具实际样式导入次序分别核对原 45 组，末次声明的值与重要性保持一致。
- 审计 U4 日历、U6 手机、U7 设置、矩阵、e2e 和 UI 脚本的硬编码值。保留两端朱橙、选中底、危险按钮、变体色、键盘与触控阈值。更新了兼容日历减少动效、手机提示和空清单标题的对应断言。Babel 静态解析 255 个 JS 测试与脚本，改动的 3 个浏览器测试文件通过 `node --check`。合成工作区和两个备份夹具通过 esbuild 静态打包。未运行浏览器断言和截图矩阵。
- 最终 `npm run build -- --outDir "$TMPDIR/build-verified"` 通过，3,530 个模块，90 个产物共 4,482,880 B，其中 CSS 原始 620,325 B。递归读取 71 个 JS，包含一个 sw.js，原始 3,843,539 B，逐文件 `node:zlib.gzipSync` 默认参数求和 **1,223,273 B**。相比 U7 增加 **742 B**，距 1,224,170 B 上限余 **897 B**。

## 管理者沙箱外复跑清单

1. 按[工程基线](v3-web-baseline-7814a24.md)准备 Node 22、中文字体、子进程权限、Chromium 与 WebKit。仅使用本仓库隔离合成数据。先跑 core，再依次跑全部 Web 分组，记录每组退出码。若单独定位 R7，执行 `node --test tests/v3/backup-restore-browser.test.mjs`，逐一核对两引擎 × 两种目标记录 × 五条恢复路径。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" LANG=C.UTF-8
mkdir -p .todo-v3-tmp.local
export TMPDIR="$(mktemp -d "$PWD/.todo-v3-tmp.local/u8.XXXXXX")"
export TODO_WEB_FREEZE_LOG_DIR="$TMPDIR/freeze"
sh tests/v3/check-web-freeze.sh core serial
sh tests/v3/check-web-freeze.sh browser1 serial
sh tests/v3/check-web-freeze.sh browser2 serial
sh tests/v3/check-web-freeze.sh browser3 serial
sh tests/v3/check-web-freeze.sh r7-browser serial
```

2. 按[视觉基线](ui-visual-baseline.md)另生成两轮各 80 张并逐张核对。保留既有场景，另验无清单、空分组、隐藏完成、搜索无结果和续页、完整空看板与部分空列。检查主行动、Tab、回焦、输入法、320/390px、横屏、安全区与长说明。核对桌面完成状态和手机 7 秒内撤销、暂停、并发拒绝。
3. 六强调色与暖色琥珀、浅深与系统、Studio 与原版、密度字号极值、Glisse 与强制颜色逐项验收。实测选中、悬停、危险确认、半透明表面和样片。启用减少动态效果后核对菜单、Dialog 退出、排序、分组、日历回弹与月历布局稳定性。核对 CSS 清理前后的计算样式和命中区域。
4. 复核构建目录的 JS 清单和逐文件 gzip 总量。PostgreSQL、真实云、原生与真机均未验，继续遵守隔离和发布门禁。

## UI 改版收官总结 U1–U8

| 批次 | 沿用的成果 |
| --- | --- |
| [U1](ui-u1.md) | 经典白底、朱橙强调、语义令牌和单侧栏，已存偏好优先。 |
| [U2](ui-u2.md) | 今天概览、任务分组、优先级圆勾、批选与快速录入。 |
| [U3](ui-u3.md) | 详情层次、保存状态、属性与检查项进度，保留事务边界。 |
| [U4](ui-u4.md) | 日历图层、清单色、全天与定时事件和窄屏可达性。 |
| [U5](ui-u5.md) | 每日规划、看板和四象限共用任务语义及拖放保护。 |
| [U6](ui-u6.md) | 独立手机今天、清单、录入和详情，保留手机导航与撤销。 |
| [U7](ui-u7.md) | 设置八分类、弹窗、菜单、选择器与危险确认，保留跨层焦点处理。 |
| U8 | 空态接入原操作，完成回执、明暗对比和减少动态效果收尾，定位备份夹具差异。 |

本轮实现以管理者复验为收官门禁。原版迁移仍 **0/15 complete，15 partial，0 blocked**，没有关闭任何既有缺口。正式发布 **NO-GO**。

管理者沙箱外全量复验（2026-12-31，Node v22.14.0、Chromium/WebKit 双引擎）：串行 core 全绿——typecheck/contracts/parity 退出 0，unit **956/956**（946+10，沙箱内 3 项 spawnSync EPERM 沙箱外均通过），local **349/349**，series-epoch3 6/6，scale 9/9，date 2/2，r7-local **61/61**（+1 备份种子完整性），build 通过。浏览器整套 browser1–3 + r7-browser 共 67 文件 **192 项，首轮 191 通过**，唯一失败 analysis-workspaces-ui 为 WebKit 等待超时（既有时序不稳定），隔离复跑通过；r7-browser 5/5，backup-restore 双引擎旧版 28 条与当前 29 条均通过，根因修复确认。80 张截图矩阵完整生成并留存于 `.todo-v3-tmp.local/u8-verify/todo-v3-visual-uELM7o`（不入库），桌面/手机深色今天页抽查为预期改版。check:ui-css **0/0/1**，JS gzip **1,223,273 B** 同口径复核一致，距上限余 **897 B**。PostgreSQL、真实云、原生端、真机未验。
