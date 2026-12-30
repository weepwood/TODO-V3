# TODO V3 · U6 独立手机 Web

2026-12-30，基于 `codex/todo-v3-nine-batches` 的 `f87af3a`（[U5](ui-u5.md)）。采用 C「活力清单」，复用 [U1 令牌](ui-u1.md) 和 [U2 待办统计](ui-u2.md)。本批只改独立手机 Web，保留桌面和兼容窄屏入口。仅使用隔离合成数据。

## 今天概览

`MobileWorkspace` 在今天列表有快照且读取没有失败时挂载 `Today`。它复用 `useSidebarCounts`，对当前工作区、视图版本、本地日和时区读取一次 `app.taskPage`。查询为未筛选的所有待办，首个有界页上限为 `BROWSE_BUDGET` 的 200 条。切换页面取消挂起的读取，过期、错版、失败不发布新读数。同一版本的手机列表每次读取 50 条，「加载更多任务」不改变统计范围。分组数量只描述当前已显示的行。

| 指标 | 范围 |
| --- | --- |
| 待办 | `browseMatcher` 匹配今天的待办，包含计划日在今天之前的任务。未安排、仅设截止、已完成和删除的任务不计入。 |
| 预计时长 | 每个匹配任务的 `durationMinutes` 只加一次，使用分钟。任一估计缺失、非正安全整数或合计不可靠时隐藏此项。占位、分段、手动进度和检查项不参与。 |
| 逾期 | 上述待办中计划日早于今天的任务。日期与浮动时间按自然日，瞬时与带时区时间按视图时区投影。今天较早的时刻和独立截止风险分开处理。 |

完整空结果显示 0、0 分钟、0。有续页时仅显示已确认的正值下界 ≥N，未知零值省略，未确认有今天匹配时整卡省略。不用当前列表补数，不显示完成率。基础合成数据为待办 **6**、预计 **230 分钟**、逾期 **1**。完成「制定本周计划」后应为 **5 / 210 分钟 / 0**。201 项同日待办、每项 25 分钟的单测首屏仅列 50 项，概览显示 ≥200、≥5000 分钟，省略逾期。

## 结构与交互

- 经典浅色使用白底和默认朱橙 #CE341C。渐变从强调色到同色混入 12% 黑色，前景取 `--accent-contrast`。正逾期数单独使用卡片底和 `--danger`。分组与编辑卡片使用 16px 圆角和 1px 描边，控件 10px。字号、密度、双主题、跟随系统和六强调色继承 U1。输入框字号至少 16px。
- 沿用今日安排、此前未完成、逐日、普通清单、已完成和搜索的分组及顺序。任务行左侧为独立的优先级圆勾，标题下是清单、阻塞、截止风险、检查项和重复，右侧为时长与计划日期。清单彩点使用同页清单的已存颜色，无色时用 `--muted`。手机导入边界不允许直接引用旧清单外观工具。读数不全时显示「检查项待读取」。
- 圆圈直径 22px，命中区至少 44px。完成填充强调色，历史标题加删除线。普通完成继续由 `usePhoneCompletion` 发出状态通知，7 秒内可撤销，聚焦暂停计时，撤销前重新核对任务。完成型重复任务仍走原确认。底栏四个带标签入口和 52px 中央添加按钮沿用原 Tab 顺序。预留系统安全区，窄屏重排属性与并发核对，横屏收紧纵向间距，减少动态时即刻落位。
- 详情标题栏下方显示本机内容、未保存、保存中或需核对状态。工作区待同步数和同步异常来自当前工作区快照，不承诺某条任务的云端结果。属性与关联操作、检查清单、独立子任务和备注各自成卡。原手机详情没有子任务区，本批仅增加按需展开的只读标题和状态，复用 `usePhoneCatalog` 与 `taskChildrenPage`。每次最多检查 200 项，空页有续页仍能继续，版本切换从首页读取，不新增写操作。
- 沿用草稿保护、冲突读取、标题和备注逐字段合并与其他并发修改阻止覆盖。检查项仍独立保存。容量、排序和并发提示改用用户可采取的操作，保留错误、同步、只读及重试提示。
- 录入的名称与识别预览同卡，清单、日期、优先级和标签同卡。中文组字、保留原文、选择器往返、Enter 提交、成功进入详情和退回原入口的焦点路径保持原实现。回执仍由 `submitCaptureRequest` 处理。

| 录入结果 | 现有行为 |
| --- | --- |
| `saved` | 清除离开保护，用已确认的任务 ID 替换录入层，打开详情。 |
| `retryable` | 保留输入，刷新后允许核对并重新提交。 |
| `unknown` | 保留原请求，锁定输入，重试同一身份并核对结果。 |
| `conflict` | 保留原文和冲突提示，禁用再次提交，离开仍需确认。 |
| `mismatch` | 不把其他输入、操作或回执当成功，保留原请求和提示。 |

## 文件职责

下表手机文件相对 `src/features/mobile/v3/`。

| 文件 | 职责 |
| --- | --- |
| `MobileWorkspace.tsx`、`PhoneRows.tsx` | 统计生命周期、手机概览、分组和任务元数据、撤销提示图标及详情上下文。 |
| `PhoneDetail.tsx`、`PhoneChecklist.tsx`、新增 `PhoneSubtasks.tsx` | 状态、属性、备注、检查清单和按需读取的独立子任务。 |
| `PhoneCapture.tsx` | 两个录入容器，保持原表单和回执分支。 |
| `phone.css` | 手机局部令牌、分组与行、底栏、弹层、详情、录入、安全区、焦点和动态效果。 |
| `phone-advance.css`、`phone-capture.css`、`phone-checklist.css`、`phone-move.css`、`phone-reminders.css`、`phone-tags.css` | 重复、日期、检查项、移动、提醒、标签的控件与间距。 |
| `phone-calendar.css`、`phone-search.css`、`phone-habit.css`、`phone-focus.css`、`phone-settings.css` | 日历、搜索、习惯、专注及设置的局部样式。手机设置页只接令牌。 |
| `tests/u6-mobile.test.js` | 9 项单测，覆盖统计、真实离线读取、行与属性渲染、子任务初态、触控与样式隔离、渐变对比度。 |
| `tests/v3/mobile-workspace-ui.test.mjs`、`mobile-context-ui.test.mjs`、`mobile-capture-ui.test.mjs`、`visual-baseline-matrix-ui.test.mjs` | 概览、卡面、触控、偏好、只读子任务、回焦与矩阵断言。 |
| `docs/v3-ui-parity.json`、`DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、本文 | 入口登记、现行规格、状态、样式职责、预期差异和验收清单。parity 仅新增手机文件登记。 |

## 沙箱验证

使用 Node v22.14.0、`LANG=C.UTF-8` 和 `.todo-v3-tmp.local/u6` 临时目录。未启动回环监听、浏览器、真实云或原生应用，未安装、迁移、部署、提交或推送。

- 修改前 `tests/phone-*.test.js` 和 `tests/u[125]-*.test.js` 共 **30/30**。修改后连同 U6、任务草稿、录入回执、检查项录入与导入门禁逐文件执行，**66/66**。U6 **9/9** 包含 12 组主题与强调色的渐变两端对比度 ≥4.5∶1，实际渲染待复核。
- 按 `scripts/test-unit.mjs` 文件范围，设置 `NODE_OPTIONS=--import=tsx` 逐文件统计，更新复跑结果后 181 个文件共 **934/937**，无跳过或取消。既有 `activitywatch-summary.test.js` 夏令时 1 项及 `release-gate.test.js` 预检拒绝 2 项报 `spawnSync …/node EPERM`。申请沙箱外复跑时返回 `approval request failed`。保留原断言，需在允许子进程的环境重跑。
- local **349/349**、series-epoch3 **6/6**、日期 **2/2**、r7-local 12 个文件共 **60/60**。另跑 `node --import=tsx --test tests/v3/scale.test.mjs` 退出 0，当前环境仅输出文件级 1/1，未单列各子项。本批未运行或处理既有 r7 浏览器备份恢复 `records 29 ≠ 28`。
- `npm run typecheck`、`npm run check:contracts`、`npm run check:ui-css`、`node scripts/check-v3-ui-parity.mjs` 和 `git diff --check` 退出 0。CSS 审计 53 个文件，完整重复 / 同值 / 冲突 **0 / 0 / 46**。普通 parity 仍为 0/15 complete、15 partial、0 blocked，正式发布保持 NO-GO。
- `npm run build -- --outDir "$TMPDIR/build-u6"` 通过，3530 个模块，产物 4,473,124 B。按[工程基线](v3-web-baseline-7814a24.md#构建与包体)递归读取输出目录，**71 个 JS 含 sw.js**，原始 3,841,529 B，逐文件用 Node `node:zlib` 默认参数 `gzipSync` 求和 **1,222,526 B**。相比 U5 的 1,221,638 B 增加 **888 B**，距 1,224,170 B 上限余 **1,644 B**。CSS 原始 612,579 B。
- 审计了手机测试、命令面板、矩阵、e2e 和脚本的同类断言。原「6 项待办 / 预计 3 小时 50 分钟」改为逐项核对待办 6、预计 230 分钟、逾期 1。原行内「2/4」改为精确匹配「2/4 检查项」。保留原触控、焦点、回执、并发和溢出门槛。13 个 `mobile-*-ui`、`phone-commands-ui` 与矩阵共 15 个浏览器测试只通过 `node --check`。

管理者沙箱外验收（2026-12-30，Node v22.14.0、Chromium/WebKit 双引擎）：串行 core 全绿——typecheck/contracts/parity 退出 0，unit **937/937**（928+9，沙箱内 3 项 spawnSync EPERM 沙箱外均通过），local **349/349**，series-epoch3 6/6，scale 9/9，date 2/2，r7-local **60/60**（首跑被服务重启打断于 r7-local，整组复跑通过），build 通过。check:ui-css **0/0/46**，git diff --check 通过。手机浏览器套件 mobile-*-ui 13 文件 + phone-commands-ui 双引擎 **79/79**。80 张截图矩阵完整生成并通过（`V3_VISUAL_MATRIX_OK 80`），与 U5 矩阵逐张哈希比对：mobile 32 张为预期改版，desktop/narrow 42 张一致，另 6 张 Chromium（capture-preview、daily-plan、detail-long-notes、narrow-calendar）为时刻线等时段相关非确定性差异，无回归类差异。JS gzip **1,222,526 B** 同口径复核一致，距上限余 **1,644 B**。既有 r7 backup-restore records 29≠28 未在本批处理。PostgreSQL、真实云、原生端、真机未验；parity 仍 0/15 complete、正式发布 NO-GO。

## 管理者沙箱外复跑清单

1. 按[工程环境](v3-web-baseline-7814a24.md)准备中文字体、Chromium 和 WebKit。仅用隔离合成数据。以下命令供管理者在沙箱外执行。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" LANG=C.UTF-8
mkdir -p .todo-v3-tmp.local
export TMPDIR="$(mktemp -d "$PWD/.todo-v3-tmp.local/u6.XXXXXX")"
export TODO_WEB_FREEZE_LOG_DIR="$TMPDIR/core"
sh tests/v3/check-web-freeze.sh core serial
node --test --test-concurrency=1 tests/v3/mobile-*-ui.test.mjs tests/v3/phone-commands-ui.test.mjs
node --test --test-concurrency=1 tests/v3/{demo-build-ui,visual-consistency-ui,task-row-geometry-ui}.test.mjs
```

2. 按[视觉基线](ui-visual-baseline.md)生成两轮各 80 张。与 U5 对照，手机 32 张预期变化，桌面 32 张与兼容窄屏 16 张无计划内变化。核对浅深、系统、六强调色、三档字号与密度、Studio / 原版、减少动态与强制颜色。抽查 320、390、844 横屏、平板和宽窗，确认 44px 目标、键盘回焦、长文字、软键盘、滚动和底部安全区。
3. 核对今天、续页与未知零值、过期请求、清单翻页、搜索筛选与定位，日历、专注、习惯、更多与手机设置。检查完成、重开、7 秒撤销、焦点暂停及更新后拒绝撤销。核对详情检查项独立保存、子任务空页与继续查找、草稿逐字段合并、已删除与其他并发修改保护、离线与同步状态。
4. 核对录入选择器往返、中文组字、键盘添加、五种回执与重复提交保护。必要时复跑完整 Web 清单和 r7-browser，既有备份恢复记录数问题单列。PostgreSQL、真机、原生和正式云均未验证。

## U7 衔接

本批未进入 U7。共享设置弹窗、菜单及其焦点管理留待下一批。手机设置保留原路由与偏好写入方式。未改存储键、数据格式、同步协议、依赖、字体、日历图层或发布配置。继续以 1,224,170 B 为 JS gzip 上限，保留手机与兼容窄屏的独立验收。
