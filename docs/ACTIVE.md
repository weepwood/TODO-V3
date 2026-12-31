# TODO V3 当前开发状态 · 2026-12-30

## 2026-12-30 · UI 改版 U8「空状态、深色校准与全量复验」

- 基于 `5d173ff`。今天、清单、搜索、看板和独立手机空态接入原操作，强化完成反馈，补齐减少动态效果与深色对比度。详见 [U8 收官记录与管理者复跑清单](ui-u8.md)。CSS 完整重复 / 同值 / 冲突 **0 / 0 / 45 → 0 / 0 / 1**，保留 overflow 兼容回退。
- R7 记录数差异定位至 `c6bd474` 新增目标历史。旧版 28 条、当前 29 条分别核对，合成 SQLite 逐节导出恢复一致。浏览器 IndexedDB 与 80 张矩阵待沙箱外实测。原有 parity 仍 15 partial、0 complete，正式发布 NO-GO。
<!-- U8_STATUS -->
## 2026-12-30 · UI 改版 U7「设置与弹窗」

- 基于 `afdc2ca`，详见 [U7 文件职责、验证和管理者复跑清单](ui-u7.md)。设置中心 8 分类、兼容设置与独立配置面板复用分组卡和键值行。统一弹窗、菜单、命令面板、危险确认及通知。SmartSelect 保留批次 10 的焦点分支、Escape 与回焦。手机只调整原有界面的令牌样式，未改路由、偏好、存储、同步、计时或依赖。
- 沙箱相关单测 **122/122**，含 U7 **9/9**。全量逐文件统计 **943/946**，3 项与 U6 相同的 `spawnSync … EPERM`，沙箱外复跑审批失败。local **349/349**、series-epoch3 **6/6**、scale **9/9**、日期 **2/2**、r7-local **60/60**。typecheck、contracts、普通 parity、CSS、diff 与构建通过，CSS **0/0/45**。71 个 JS 文件含 `sw.js` 逐文件 gzip **1,222,531 B**，增加 5 B，余 **1,639 B**。
- 255 个测试及脚本文件通过语法检查。Chromium / WebKit 和两轮各 80 张[矩阵](ui-visual-baseline.md)待管理者验收。未处理既有 r7 浏览器 backup-restore `records 29 ≠ 28`。parity **0/15 complete、15 partial、0 blocked**，正式发布 NO-GO。U8 继续空状态与深色逐屏校准。

## 2026-12-30 · UI 改版 U6「手机端」

- 基于 `f87af3a`，详见 [U6 记录与管理者复跑清单](ui-u6.md)。独立手机 Web 的今天概览复用 U2/U5 有界读数，分组、详情和录入采用卡片，圆勾与底部导航接入主题令牌。新增按需读取的只读子任务，保留草稿冲突恢复、回执、搜索、回焦与 7 秒撤销。手机设置只接令牌。未进入 U7，未改桌面、兼容窄屏、数据与同步协议、依赖或字体。
- 沙箱相关单测 **66/66**，含 U6 **9/9**。全量 unit 逐文件统计 **934/937**，3 项既有子进程测试报 `spawnSync … EPERM`。local **349/349**、r7-local **60/60**，scale 文件级通过。typecheck、contracts、普通 parity、CSS 和构建通过，CSS **0/0/46**。71 个 JS 含 `sw.js` 逐文件 gzip **1,222,526 B**，较 U5 增加 888 B，距上限余 **1,644 B**。
- 管理者沙箱外验收通过。串行 core 全绿：unit **937/937**、local **349/349**、r7-local **60/60**、scale 9/9、build 通过；check:ui-css **0/0/46**。手机浏览器套件双引擎 **79/79**，80 张[截图矩阵](ui-visual-baseline.md)完整生成（mobile 32 张预期改版，6 张 Chromium 时段相关非确定性差异）。既有 r7 浏览器备份恢复记录数问题未处理。parity 保持 **0/15 complete、15 partial、0 blocked**，正式发布 NO-GO。PostgreSQL、真实云、原生端和真机未验。

## 2026-12-30 · UI 改版 U5「每日规划+看板+四象限」

- 基于 `f10ccda`，详见 [U5 验收记录](ui-u5.md)。每日规划进度带（待办/预计时长/逾期可靠口径）与时间块卡片化；看板列卡片化（列头计数、圆勾选与徽标与 U2 一致）；四象限卡片化、象限色仅小圆点；三视图工程说明文案改为产品语言。保留同版清单资料、共享详情、拖拽跨列/跨象限、键盘与双主题/密度/字号/Studio；日历图层样式未外溢。未启动 U6，未改独立手机布局、存储、同步或依赖。
- 管理者沙箱外验收通过。串行 core 全绿：unit **928/928**、local **349/349**、r7-local **60/60**、scale 9/9、build 通过。check:ui-css **0/0/46**。planning-ui **6/6**（首两轮时序抖动隔离复跑全过）、secondary-workspaces-ui、demo-build-ui 通过，80 张截图矩阵完整生成（daily-plan 4 张预期改版）。71 个 JS 含 `sw.js` 逐文件 gzip **1,221,638 B**，较 U4 增加 856 B，距上限余 2,532 B。parity 仍为 **0/15 complete、15 partial、0 blocked**，正式发布保持 NO-GO。PostgreSQL、真实云、原生端、真机未验。

## 2026-12-30 · UI 改版 U4「日历」

- 基于 `0cb7184`，详见 [U4 验收记录](ui-u4.md)。月历和周历使用「日历选项」收纳年度、任务栏、图层和显示配置。任务安排沿用同批清单色，其余图层与图例保持一致，日历自定义色优先。今日描边、周列头、时间刻度、更多浮层、拖动反馈、年历和当日日程接入 U1 令牌。未启动 U5，未改独立手机布局、存储、同步或依赖。
- 沙箱 Node v22.14.0 合成验收通过。typecheck、contracts、普通 parity、check:ui-css 和 Web build 退出 0。28 个相关单测文件 **167/167**（含 U4 **8/8**），local **349/349**。53 个 CSS 文件 **0/0/46**。71 个 JS 含 `sw.js`，Node zlib 逐文件 gzip **1,220,782 B**，较 U3 增加 403 B，距上限余 3,388 B。
- 11 个脚本语法检查和两份浏览器夹具内存打包完成。Chromium / WebKit 交互、[80 张截图矩阵](ui-visual-baseline.md)和真机仍待管理者在沙箱外复核。未运行全量 npm test、PostgreSQL、真实云或原生端。parity 仍为 **0/15 complete、15 partial、0 blocked**，正式发布保持 NO-GO。

## 2026-12-30 · UI 改版 U3「详情栏卡片化」

- 基于 `cc87d7c`，结构、断言审计和复跑命令见 [U3 验收记录](ui-u3.md)。Studio 详情按属性、备注、检查项、独立子任务、专注和附件分组。固定栏分别显示本机保存状态与同版工作区待同步数。检查项只使用详情全量汇总。专注复用原工作台和绑定，计时须显式开始。原版保留八区顺序、折叠与拖柄。
- 沙箱 Node v22.14.0 合成验收通过。typecheck、contracts、普通 parity、check:ui-css、独立目录 Web build 退出 0。相关单测 **176/176**（含 U3 **8/8**），local **349/349**。CSS **0/0/46**。71 个 JS 含 `sw.js` 逐文件 gzip **1,220,379 B**，较 U2 增加 1,032 B，距上限余 3,791 B。
- 管理者沙箱外复验（Node v22.14.0、Chromium/WebKit 双引擎）：core 全绿（unit **911/911**、local 349/349、r7-local 60/60、scale 9/9、date 2/2、series-epoch3 6/6、build 通过）；浏览器 browser1–3 全套通过（中途服务重启丢失 WebKit 系统库，补齐后整组重跑剩余文件；template-presence、organization、backup-gates 首轮超时/下载断言隔离复跑均通过，按时序不稳定登记）；r7-browser 仅既有 backup-restore records 29≠28 一项失败，非本批回归。80 张截图矩阵通过，与 U2 Chromium 40 张逐张哈希比对：30 张一致，详情三场景 6 张为预期卡片化差异，另 4 张（daily-plan/settings-overlay/mobile-add/mobile-today）为时段相关非确定性差异。未验 PostgreSQL、真实云、原生端或真机。parity 仍为 **0/15 complete、15 partial、0 blocked**，正式发布保持 NO-GO。

## 2026-12-30 · UI 改版 U2「任务行与列表」

- 基于 `c3665a1`，实现与复跑清单见 [U2 验收记录](ui-u2.md)。V3 共用任务行改用优先级圆勾、分组卡片、标题下副行、右侧徽标和选中竖条，快速录入用虚线卡片。检查项与独立子任务分开表述。独立手机仅调整已完成勾选色。
- 未筛选的今天页复用 U1 侧栏同版本的有界读取，待办包含逾期计划，时长按预计分钟求和，逾期按计划日早于今天计。续页显示已确认下界，无可靠数字时省略。不显示完成率。
- 管理者沙箱外验收（Node v22.14.0、合成数据）：串行 core 全绿（typecheck/contracts/parity 退出 0，unit **903/903**、local **349/349**、r7-local **60/60**、scale 9/9、date 2/2、series-epoch3 6/6、build 通过）；浏览器 browser1–3 + r7-browser 双引擎 177 项通过、5 项失败，其中 running-recovery、focus-habit-binding、secondary-workspaces 三文件同因窄屏抽屉「专注/习惯」核心入口与业务模块重复（U1 遗留），管理者修复去重后隔离复跑全过（3/3、1/1、2/2，navigation-continuity 7/7 无回归）；r7 backup-restore-browser 1 项失败（records 29≠28）为既有失败、非 U2 回归，仍在。80 张截图矩阵通过（修复后 Chromium 40/40 复跑一致，WebKit 因服务重启丢失系统库未能复跑修复后矩阵）。check:ui-css **0/0/46** 不回退；71 个 JS 含 `sw.js` 逐文件 gzip **1,219,347 B**（较 U1 +665，距上限 1,224,170 余 4,823）。
- 未验证：PostgreSQL 集成、真实云、原生端、真机；parity 仍为 **0/15 complete、15 partial、0 blocked**，正式发布仍为 NO-GO。

## 2026-12-30 · UI 改版 U1「C 方向令牌与外壳」

- Star 选定风格 C「Todoist 活力清单风」。令牌与外壳见 [ui-u1.md](ui-u1.md)：白底、朱橙品牌 `#CE341C`（白字对比度 5.08∶1）、危险深红与品牌色分离、中优先级对比度修复至 5.21∶1、字体阶梯拉开、卡片 16/控件 10 圆角；默认强调色改为朱橙，已存偏好不覆盖，双主题/六强调色/密度/字号/Studio 保留；手机根接同一令牌、布局留 U6。
- 外壳：取消 52px 模块栏，单侧栏 252px（品牌+搜索、常用、我的清单彩点+计数、视图、更多收纳低频入口、底部账号/同步/设置）；panel-layout 去除 52px 扣减，键盘导航合并为单一焦点顺序；窄屏抽屉与桌面共用核心入口。侧栏计数为同一工作区版本一页有界读取（上限 200），续页时显示下界 ≥N，不作完成率分母。
- 管理者沙箱外验收：串行 core 全绿（typecheck/contracts/parity 退出 0，unit **895/895**、local **349/349**、r7-local **60/60**、scale 9/9、date 2/2、series-epoch3 6/6、build 通过）；浏览器 browser1–3 + r7-browser 双引擎首轮 176 项通过、5 项失败，其中 phone-commands（搜索触发器移入侧栏头，更新选择器）、inspector-targets（详情行顶对齐）、planning（窄屏核心入口）、organization（计数徽标拦截行操作）修复后隔离复跑全过；r7 backup-restore-browser 1 项失败（records 29≠28）在基线 HEAD `afb42d8` 同样复现，为既有失败、非 U1 回归。80 张截图矩阵通过，与批次 2 基线逐张比对 80/80 变化，均为令牌/外壳预期改版。check:ui-css **0/0/46** 不回退；JS gzip **1,218,682 B**（+810，距上限 1,224,170 余 5,488）。
- 未验证：PostgreSQL 集成、真实云、原生端、真机；parity 仍 0/15 complete、正式发布 NO-GO。U2 进展见上文。

## 2026-12-30 · 批次 17「逐模块补证据 · templates」

- 基线 `b622359`。对照[模板与快速录入清单](v3-ui-parity.json)和[支持矩阵](v3-web-support-matrix.md)，逐项核对证据 **7 → 28** 个文件。原 2 条混合缺口拆为 **11** 条。仅改 templates 的 remaining 与 evidence，其他 14 个模块、顶层字段及门禁规则未改，templates 保持 **partial**。
- **a 类**补齐[组合模板单份 JSON 交换](../src/features/tasks/v3/BundleTemplates.tsx)。已有[定义校验、依赖排序及容量限制](../src/core/v3/bundle-template.ts)可直接复用。导出一份明文定义，导入分配新模板 ID，保留组内节点键、父子、依赖、相对日期、变量和检查项。先在原编辑器核对，明确保存才写入副本。无标签可跨空间，带标签仅限原空间。沿用 `bundle-templates`、视图版本和[保存事务](../src/services/v3/repository.ts)，未新增键或变更存储格式、同步协议。
- 另有 6 项本地缺口。三处录入尚不能跨重启恢复请求。单条可识别「明天下午三点核对」，批量仍保留在标题，完整语法未齐。单任务模板可编辑名称、归档和恢复，仍缺原版管理树、跨页搜索和删除确认。组合实例只选一个清单，缺实例来源和定义历史。本批未扩展跨重启状态、持久化关联或恢复策略。
- **b 类**补登[单条解析](../tests/v3-capture-clock.test.js)、[应用提交时固定内容](../tests/v3-application-submission.test.js)、[日期覆盖](../tests/phone-calendar.test.js)、[主栏到详情](../tests/v3/workspace-journey-ui.test.mjs)、[默认分组修正](../tests/v3/organization-ui.test.mjs)、[另存模板与批量录入](../tests/v3/planning-ui.test.mjs)、备份及原版语义对照。三处界面共享[会话内重试](../src/features/tasks/v3/capture-result.ts)，调用方保留请求时可跨 SQLite 重开复核身份和命令。V3 复用 TemplateCreate 实例表单和 BatchCapture 弹窗，未整体复用 TemplateManager。
- **c 类**修正组合面板说明，区分本机定义、整组入队和服务端确认，注明明文文件及副本语义。**d 类**保留 5 项外部缺口，分别为原生热键和独立窗口交接、外部请求管理界面与服务、定义跨设备同步与冲突处理、批量创建及组合实例化的独立服务端事务。[原生权限](../tests/capture-acl.test.js)只检查静态声明，[组合 SQL](../tests/v3/bundle-template.sql)和[集成场景](../tests/v3/pg-integration.test.mjs)仅作已有用例登记。
- 沙箱内 Node v22.14.0 先测后改。[文件单测](../tests/v3-bundle-file.test.js) 5 条和[本机事务](../tests/v3/local.test.mjs) 2 条合计 **0/7 → 6/7 → 7/7**。SQLite 在写入非法 JSON 夹具时即报 `CHECK constraint failed: json_valid(body)`，按此断言存储层拒绝。另核对缺键兼容、已存 `null` 和损坏定义拒绝读写、失效标签、写失败回滚、并发版本与重开。相关单测首跑 **69/70**，时区子进程未继承 TS 加载器，按仓库方式设置 `NODE_OPTIONS=--import=tsx` 后 **70/70**。完整 local **349/349**。
- 另用合成 SQLite 工作区经应用层验证 40 份与总计恰好 1 MiB 两个边界。超额导入和保存均拒绝，目录原文、视图版本和通知次数不变，待同步数为零。
- 完整 r7-local 12 个文件 **60/60**（新增 1 条），含备份与合并专项 **3/3**。[完整备份](../tests/v3/backup-restore.test.mjs)从 `bundles` 分区恢复导入副本和标签，内容归档不含组合定义。[隔离合并](../tests/v3/isolated-merge-r705.test.mjs)保留基底同 ID 定义和来件原文，二次备份无重放，缺失标签拒绝恢复。复跑命令见[支持矩阵](v3-web-support-matrix.md)。
- `TODO_WEB_FREEZE_SERIAL=1 npm test` 退出 1，按文件 **173/175**。逐文件复跑按用例汇总 **885/888**，无跳过或取消。`activitywatch-summary` **7/8**、`release-gate` **4/6**，夏令时、空签名配置拒绝和原生隔离拒绝均遇到 `spawnSync … EPERM`，未放宽断言，待管理者沙箱外复跑。
- `typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity 和 `git diff --check` 通过。Web 构建使用隔离输出目录，3528 模块，dist **4,434,467 B**。按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 `sw.js`）逐文件使用 `node:zlib` 默认参数 gzip，**1,216,907 → 1,217,872 B**，增加 **965 B**，距 1,224,170 B 还余 **6,298 B**。
- 沙箱内未运行浏览器。8 个相关浏览器文件、截图矩阵、视觉一致性和 PostgreSQL 集成文件仅通过 `node --check`。待管理者沙箱外复跑 Chromium / WebKit 的[组合文件下载、损坏版本拒绝、取消、重选和保存副本](../tests/v3/bundle-template-ui.test.mjs)、单模板与录入交互、双主题 80 张截图矩阵、视觉一致性及串行 core。未运行 PostgreSQL、真实云、原生端或真机。parity **0/15 complete、15 partial、0 blocked**，11 个页面根 6 个复用、5 个仅共享布局，`--release` 与 `--original-ui` 均退出 1，正式发布仍为 **NO-GO**。
- 管理者沙箱外复验（Node v22.14.0、Chromium/WebKit 双引擎）：templates 相关浏览器四文件（bundle-template、template-presence、capture-r702、mobile-capture）**11/11**，含组合文件下载、损坏版本拒绝、取消重选与保存副本；80 张截图矩阵与视觉一致性 **2/2**。串行 core 中 typecheck/contracts/parity 退出 0，unit **888/888**（883+5，沙箱内 3 项 spawnSync EPERM 在沙箱外均通过）、local **349/349**、series-epoch3 6/6、scale 9/9、date 2/2；r7-local 首跑被服务重启打断于 11 项通过、0 失败，整组复跑 **60/60**；build 通过，包体同口径复核 JS gzip **1,217,872 B** 与上文一致，check:ui-css 0/0/46，普通 parity 退出 0、`--release`/`--original-ui` 退出 1。浏览器全套件未整套复跑，parity 与 NO-GO 结论不变。

## 2026-12-30 · 批次 16「逐模块补证据 · organization」

- 基线 `1ed6140`。对照[组织清单](v3-ui-parity.json)与[支持矩阵](v3-web-support-matrix.md)，证据 **5 → 24** 个测试文件，逐一核对路径和对应行为。原 3 条混合缺口细化为 **8** 条。其余 14 个模块、顶层字段和门禁规则未改，organization 保持 **partial**。
- **a 类**补齐[移动清单](../src/features/tasks/v3/EditCatalog.tsx)的跨页文件夹选择。沿用 SmartSelect 和[目录读取](../src/features/tasks/v3/move-catalog.ts)，每次取 100 项并探测下一项，上限 10000 项。关闭取消读取，失败可重试，版本变化不允许保存。沿用 `list.organize` 和 `executeFromView`。直接导入原版 EntityDialog 未通过现有导入边界，已撤回该尝试，保留原弹窗分工。
- [默认属性](../src/components/ListDefaults.jsx)区分无分组和失效分组，可明确解除或改选。保留 `todo-v3-task-defaults-v1`，修改前比较目标清单当前值，保留其他清单与未知字段。损坏的顶层数据、超额目录、读取失败和已检测到的过期编辑均拒绝覆盖。[首次录入](../src/features/tasks/v3/capture-result.ts)遇到明确的分组拒绝时保留可编辑草稿，回执丢失后的重试仍核对同一请求。未增加存储键、修改同步协议或放宽备份校验。
- **b 类**补登分类命令、标签选择、默认值与日期覆盖、任务详情、手机录入、账号隔离、备份恢复及隔离合并证据。[本机事务](../tests/v3/local.test.mjs)核对移到第 101 个文件夹再移回、失效默认分组不产生任务或提醒、修正后原子创建，以及迁移后恢复回收站任务保留标签和依赖。[完整备份](../tests/v3/backup-restore.test.mjs)拒绝失效引用，改选有效分组后核对隔离副本中的目录、外观、任务、偏好和删除标记。
- 本地仍缺原版统一弹层与文件夹内直接新建、跨清单组织 100 项及整体撤销、独立手机配置和超预算目录、清单、文件夹和标签的领域归档、删除与恢复、跨页跨组拖放。本机归档仅影响导航。**c 类**保留自定义 Emoji 的客户端与服务端契约、独立服务端升级及真实云多设备同步、原生与真机回归。
- 沙箱内 Node v22.14.0 相关单测 **50/50**（新增 9 条），完整 local **347/347**（新增 2 条）。[组织与目录](../tests/v3-organization.test.js)两文件先测 **6/12 → 12/12**，[录入拒绝与重试](../tests/v3-capture-result.test.js)新增专项 **1/2 → 2/2**。新增 local 首跑 **1/2**，相同修订号改变历史内容被 `bootstrap loses confirmed data` 拒绝，修正合成夹具的修订号后 **2/2**。另用 SQLite 验证两个 50 项文件夹批次、第 101 个目标、移入移出、创建和删除空组的离线命令序列。
- 完整 r7-local 12 个文件 **59/59**，含新增默认分组备份恢复 **1/1**。合并与二次备份沿用既有目录映射和偏好策略。复跑命令见[支持矩阵](v3-web-support-matrix.md)。
- `TODO_WEB_FREEZE_SERIAL=1 npm test` 退出 1，按文件 **172/174**。单独复跑 `activitywatch-summary` **7/8**、`release-gate` **4/6**，夏令时、空签名配置拒绝和原生隔离拒绝三项均遇到 `spawnSync … EPERM`。未修改相关代码或放宽断言，待沙箱外复验。
- `typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity 和 `git diff --check` 通过。Web 构建使用隔离输出目录，共 3528 模块，dist **4,432,170 B**。按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 `sw.js`）逐文件 gzip，**1,216,187 → 1,216,907 B**，增加 **720 B**，距 1,224,170 B 还余 **7,263 B**。
- 沙箱内未运行浏览器。含[新增 3 条组织用例](../tests/v3/organization-ui.test.mjs)在内的 9 个组织浏览器文件、截图矩阵、视觉一致性及 PostgreSQL 集成文件均通过 `node --check`，合成工作区夹具通过内存打包。待管理者沙箱外复跑 Chromium / WebKit 交互、双主题 80 张截图、视觉一致性和串行 core。未运行 PostgreSQL 集成、真实云或原生端。parity **0/15 complete、15 partial、0 blocked**，11 个页面根 6 个复用、5 个仅共享布局，`--original-ui` 与 `--release` 均退出 1，正式发布仍为 **NO-GO**。

## 2026-12-30 · 批次 15「逐模块补证据 · automation」

- 基线 `c6bd474`。对照[自动化清单](v3-ui-parity.json)与[支持矩阵](v3-web-support-matrix.md)，证据 **3 → 18** 个测试文件，路径逐个核实，其他 14 个模块及顶层字段未改。原 2 条混合缺口拆成 **8** 条，automation 保持 **partial**。
- **a 类**补登[入口路由](../tests/v3-workspace-route.test.ts)、[窄屏工具菜单](../tests/v3/phone-commands-ui.test.mjs)、[保存时固定输入](../tests/v3-application-submission.test.js)、[隔离恢复](../tests/v3/backup-restore.test.mjs)和[已有集成场景](../tests/v3/pg-integration.test.mjs)。原版的预览、冲突、自定义状态、执行记录、事件、回执与快照共 8 个对照文件，单独标明适用范围，未据此认定 V3 已支持自动执行。
- **b 类**选择内置状态条件和动作。既有[工作台](../src/components/WorkflowRules.jsx)已有选项和字段格式，[规则引擎](../src/core/v3/workflow.ts)可沿用手动预览、`task.stage`、版本校验和撤销路径，无需增加监听器、定时器、存储键或同步命令。条件 **9 → 11**，动作 **6 → 8**。主条件和第二条件按原始阶段匹配，缺省视为 `todo`。同字段先命中者优先，显式绑定自定义状态时诊断并跳过状态动作。
- [工作区事务](../src/services/v3/repository.ts)复核视图版本、任务及清单确认状态。不同任务的状态和原有属性可同批执行。清单的自定义默认状态会替换内置待处理选项，无法保证原样撤销时双向跳过状态动作。`task.patch` 不含阶段，同一事务禁止重复目标，同一任务需同时改状态和日期或优先级时整批拒绝。这两项限制与未选的连续空位条件、访客事件、打开期间的定时执行及当日回执、自动回顾快照共列 6 项本地缺口。
- 旧 `workflow-config` 和历史命令继续可读。`workflow-run:` 内新增 `stage` 变更，记录前后状态和清单版本。确认后才能撤销，任务或清单版本变化时拒绝。损坏配置或日志拒绝覆盖。[完整备份](../tests/v3/backup-r704.test.mjs)沿用原分区并校验日志键和序号。隔离恢复只投影基底规则，日志留作来源证据。[隔离合并](../tests/v3/isolated-merge-r705.test.mjs)保留来件原文，二次备份可还原，不覆盖同 ID 规则、不重放日志。
- **c 类**修正[工作台说明](../src/components/WorkflowRules.jsx)与诊断。每日和定时规则也仅手动执行，不按时钟筛选。预览和日志显示中文状态，有跳过或冲突诊断时不再同时提示无异常。**d 类**单列规则与执行、撤销记录的跨设备同步和冲突处理，以及原生端真机执行与撤销回归。仅任务命令进入已有同步队列。
- 沙箱内 Node v22.14.0 先测后改。[新增单测](../tests/v3-workflow.test.js)在旧实现 **0/6**，接通领域逻辑后 **5/6**，修正文案后 **6/6**。再加入 640 组合成输入，与原版逐项核对预览行和诊断任务 ID，最终 **7/7**，计入相关单测 **63/63**。[自动化 local](../tests/v3/local.test.mjs) **4/8 → 8/8**，完整 local **345/345**。另用 SQLite 探针验证 51 项拒绝且无写入，50 项以定时规则手动执行、确认和撤销，逐项核对任务内容恢复。
- 新增 R7 状态日志与合并专项 **0/1 → 1/1**，计入完整 r7-local 12 个文件 **58/58**，复跑命令见[支持矩阵](v3-web-support-matrix.md)。`TODO_WEB_FREEZE_SERIAL=1 npm test` 退出 1，按文件 **171/173**。收尾后对全部 173 个文件逐个运行并按用例汇总，**871/874**，无跳过或取消。仅 `activitywatch-summary` **7/8**、`release-gate` **4/6**，夏令时、空签名配置拒绝和原生隔离拒绝三项均在沙箱内遇到 `spawnSync … EPERM`，未放宽断言。
- `typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity、`git diff --check` 和 `npm run build`（3528 模块）通过。按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 `sw.js`）逐文件用 `node:zlib` 默认参数 gzip，**1,215,291 → 1,216,187 B**，增加 **896 B**，距上限 1,224,170 B 还余 **7,983 B**。dist **4,429,899 B**。
- 沙箱内未运行浏览器。仅对 `preferences-goals-workflow-ui`、`phone-commands-ui`、`visual-baseline-matrix-ui`、`visual-consistency-ui` 和 `pg-integration` 做 `node --check`，均通过。待管理者沙箱外复跑 Chromium / WebKit 的[规则选择、保存、重进、预览、执行与待确认日志](../tests/v3/preferences-goals-workflow-ui.test.mjs)、窄屏入口、双主题 80 张截图矩阵、视觉一致性及串行 core。未运行 PostgreSQL 集成、真实云、跨设备和原生端。parity **0/15 complete、15 partial、0 blocked**，11 个页面根 6 个复用、5 个仅共享布局，`--release` 和 `--original-ui` 均退出 1。正式发布仍为 **NO-GO**。
- 管理者沙箱外复验（Node v22.14.0、Chromium/WebKit 双引擎）：自动化相关浏览器四文件（preferences-goals-workflow、phone-commands、80 张截图矩阵、视觉一致性）**4/4**；串行 core 中 unit **874/874**（867+7）、local **345/345**（341+4）、series-epoch3 6/6、scale 9/9、date 2/2、typecheck/contracts/parity 退出 0，沙箱内 3 项 spawnSync EPERM 在沙箱外均通过；r7-local 首跑被服务重启打断于 49 项通过、0 失败，剩余三文件（backup-encryption、complex-conflict-review、disaster-recovery）隔离复跑 **12/12**；build 通过，包体同口径复核 JS gzip **1,216,187 B** 与上文一致，check:ui-css 0/0/46，普通 parity 退出 0、`--release`/`--original-ui` 退出 1。浏览器全套件未整套复跑，parity 与 NO-GO 结论不变。

## 2026-12-30 · 批次 14「逐模块补证据 · goals」

- 基线 `c9b520d`。对照[目标清单](v3-ui-parity.json)与[支持矩阵](v3-web-support-matrix.md)，证据 **5 → 17** 个测试文件，其他 14 个模块和顶层字段未改。原 1 条混合缺口拆成 3 项，项目目标及其历史未接入跨设备同步，独立 JSON 尚无导入入口，周期与项目目标仍待原生端回归。goals 保持 **partial**。
- [本机项目目标](../src/services/v3/repository.ts)在同一写事务内校验视图版本，保存当前配置、历史和新版本号。沿用 `project-goals`，另存工作区记录 `project-goals:history`，所有周期合计保留最近 **100** 条，按写入顺序淘汰。创建与更新保存写入后的配置，删除保存删除前的配置。旧数据无历史时从空列表开始，损坏时拒绝读写。历史不入同步队列，不冻结实际进度。
- [项目面板](../src/features/tasks/v3/ProjectGoals.tsx)使用已有样式列出时间、动作、周期、名称及量化目标。恢复通过 `saveProjectGoal` 按原 ID 新建或更新，重新检查全部关联。独立[导出](../src/core/v3/project-goals.ts)生成 `todo-v3-project-goals.json`，含格式、版本、时间、全部周期的目标和历史。原有「导出目标」仍导出周期目标、冻结快照和通用版本，补充[下载内容断言](../tests/v3/preferences-goals-workflow-ui.test.mjs)。
- [完整备份](../tests/v3/backup-restore.test.mjs)沿用 `goals` 分区，保留当前目标的关联校验，历史允许已失效的引用。旧备份可恢复，内容归档仍不含两类项目目标记录。[隔离合并](../tests/v3/isolated-merge-r705.test.mjs)只追加成功应用来源的历史，按原映射规则转换目标、清单和任务 ID，合并视图保留最近 100 条，来源原文仍随二次备份保留。
- 沙箱内 Node v22.14.0 相关单测 **38/38**，完整 local **341/341**。另用合成 SQLite 工作区经应用层核对两种周期、五条版本的 JSON 往返，过期和失效关联恢复均被拒绝，未写入或通知。
- r7-local 12 个文件分段合计 **57/57**。服务重启前 `r7-full.log` 未生成最终汇总，只计逐项明确通过的 40 项。补跑旧协议拒绝、隔离合并和隔离覆盖，`r7-resume.log` **17/17**，按用例名核对无重叠。单独运行的 R7 目标专项 **12/12** 和完整 `backup-restore` **6/6** 均已包含在总数内，复跑命令见[支持矩阵](v3-web-support-matrix.md)。
- `TODO_WEB_FREEZE_SERIAL=1 npm test` 退出 1，按文件汇总 **170/172**。单独复跑 `activitywatch-summary` **7/8**、`release-gate` **4/6**，夏令时、无签名配置拒绝和原生隔离拒绝三项均受沙箱 `spawnSync … EPERM` 阻断，未放宽断言。
- `typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity、`git diff --check` 和 `npm run build`（3528 模块）通过。按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 `sw.js`）逐文件用 `node:zlib` 默认参数 gzip，**1,214,164 → 1,215,291 B**，增加 **1,127 B**，距上限 1,224,170 B 还余 **8,879 B**。dist 实测 **4,427,738 B**。
- 沙箱内未运行浏览器。目标相关 3 个浏览器文件及 `pg-integration` 仅通过 `node --check`。待管理者沙箱外复跑 Chromium / WebKit 的目标交互与两类下载、双主题 80 张截图矩阵、视觉一致性及串行 core。未运行 PostgreSQL 集成、真实同步和原生端。parity **0/15 complete、15 partial、0 blocked**，11 个页面根中 6 个复用、5 个仅共享布局，`--release` 和 `--original-ui` 均退出 1，正式发布仍为 **NO-GO**。
- 管理者沙箱外复验（Node v22.14.0、Chromium/WebKit 双引擎）：目标相关 3 个浏览器文件 **4/4**（含历史列表、删除后恢复、失效关联拒绝、两类 JSON 下载内容）；80 张截图矩阵与视觉一致性 **2/2**；串行 core 全套退出 0（unit **867/867**、local **341/341**、series-epoch3 6/6、scale 9/9、date 2/2、r7-local **57/57**、build 通过，沙箱内 3 项 spawnSync EPERM 在沙箱外均通过）；包体同口径复核 JS gzip **1,215,291 B** 与上文一致。浏览器全套件未整套复跑，parity 与 NO-GO 结论不变。

## 2026-12-30 · 批次 13「逐模块补证据 · settings」

- 对照基线 `d25f8e9` 核对[设置清单](v3-ui-parity.json)和[支持矩阵](v3-web-support-matrix.md)。**a 类**补登批次 10 `6071ff2` 的 [SmartSelect 专项](../tests/v3/smart-select-modal-ui.test.mjs)，移除焦点与高亮待修复项。双引擎 **2/2** 是批次 10 管理者复验结果。本批将 3 条混合缺口拆为 6 条，证据 **12 → 34** 个文件，其他 14 个模块未改。
- **b 类**补充本地证据。[设置渲染](../tests/v3-settings.test.js)覆盖桌面八类设置、初始显示与快捷键范围。[偏好与快照](../tests/v3/feature-recovery-r7.test.mjs)使用合成账号、内存偏好、SQLite 和模拟传输。改偏好不入队，录入时只提交应用默认值后的任务命令。初始快照、分页快照的清单与正文、清单实体均拒绝夹带偏好，拒绝后仍可发布合法页。
- [同源导出对照](../tests/v3/backup-restore.test.mjs)核对 25 类可见记录，包括待同步修改、附件元数据及六类删除标记。内容归档仅支持复制普通待办，或按同空间、同身份恢复标题、备注、优先级。完整备份另含附件文件、本机偏好与冲突证据。隔离恢复工具在覆盖前生成保护副本，最多保留三份，满额拒绝覆盖。[复杂冲突](../tests/v3/complex-conflict-review.test.mjs)四类五个样本均拒绝单任务字段合并，保留基线和审计。
- **c 类**修正设置说明。[共享分类](../src/components/SettingsLayout.jsx)允许指定说明，未指定时沿用原文。[V3 设置](../src/platform/v3/WorkspaceSettings.tsx)修正账号、任务、专注和数据四处说明，避免提示可同步偏好或直接备份附件。新渲染单测在修正前 **1/2**，修正后 **2/2**。未改布局、存储格式和同步协议。
- **d 类**仍待接入或外部验收。侧栏排序与折叠未覆盖模块开关、组合和导航固定项配置。更新检查及安装状态、其余设置、跨设备偏好、其他对象与属性交换、日常自动备份历史、复杂冲突回写仍有缺口。附件文件、加密和独立副本恢复限隔离演练，正式入口、真实容量与介质、安全审查及原生端未验收。
- 沙箱内 Node v22.14.0 相关单测 **31/31**（含渲染单测），local 子集 **18/18**，R7 子集 **4/4**，复跑命令见[支持矩阵](v3-web-support-matrix.md)。`typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity 和 `git diff --check` 通过。`--release` 与 `--original-ui` 均退出 1，11 个页面根中 6 个复用、5 个只共享布局。
- `sh tests/v3/check-web-freeze.sh core serial` 退出 1。沙箱内按文件汇总，`npm test` 为 **169/171**。单独复跑 `activitywatch-summary` **7/8**、`release-gate` **4/6**，夏令时、无签名配置拒绝和原生隔离拒绝共 3 项在启动子进程时收到 `spawnSync … EPERM`。完整 local、series-epoch3、scale、date 均退出 0，r7-local **12/12 文件**通过。未放宽断言，待管理者沙箱外复跑串行 core。
- 独立执行及串行 core 中的 `npm run build` 均通过（3528 模块），两次包体一致。按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 `sw.js`）逐文件用 `node:zlib` 默认参数 gzip，**1,214,079 → 1,214,164 B**，增加 85 B，距基线 1,224,170 B 还余 **10,006 B**。
- 沙箱内未运行浏览器。settings 证据中的 15 个浏览器文件仅通过 `node --check`，含[固定清单](../tests/v3/web-freeze-browser.txt)中 10 个及 [R7 浏览器组](../tests/v3/check-web-freeze.sh)的 5 个。设置弹窗、手机、归档与冲突、快照和备份恢复交互、双引擎双主题 80 张截图及视觉一致性待管理者沙箱外复验。settings 保持 `partial`，parity **0/15 complete、15 partial、0 blocked**，正式发布 **NO-GO**。
- 管理者沙箱外复验（Node v22.14.0、Chromium/WebKit 双引擎）：settings 证据 15 个浏览器文件全跑通过（设置交互/截图矩阵/视觉一致性 8/8，归档、冲突、快照、备份恢复、隔离决策 12/12），含 80 张截图矩阵断言全过；串行 core 全套退出 0（unit **864/864**、local 336/336、series-epoch3 6/6、scale 9/9、date 2/2、r7-local **55/55**、build 通过）；check:ui-css 0/0/46，普通 parity 退出 0、`--release`/`--original-ui` 退出 1；包体同口径复核 JS gzip **1,214,164 B** 与上文一致。浏览器全套件未整套复跑，parity 与 NO-GO 结论不变。

## 2026-12-30 · 批次 12「逐模块补证据 · search」

- 从 `shell`、`search`、`templates` 中先选 [search](v3-ui-parity.json)，基线 `433b887` 仅列两项缺口，跨页定位可独立验收。核实浏览视图可将已应用的筛选保存为智能清单，`Mod+K`、`Mod+F` 均可打开命令面板。全局搜索条件保存与完整筛选、历史检索、超出预算的定位、大规模性能和跨平台连续性仍有缺口，见[支持矩阵](v3-web-support-matrix.md)。
- [定位请求](../src/features/tasks/v3/workspace-request.ts)优先复用当前页的查询、游标和分组。未命中时从所属清单首页查起，已完成任务走已完成视图。每页 50 行，累计 `examined` 上限 **10000 项**。读取前为整页预留额度，清单最多检查 50 项，已完成视图最多 200 项，带游标的空页也按实际检查数计入预算。额度不足或翻完未找到时在目标视图首页打开已校验详情。
- 定位期间每页核对版本，目标行核对任务指纹。过期游标、`restart` 或校验失败按 `view-changed` 拒绝，取消或失效后不导航。[工作区](../src/features/tasks/v3/TaskWorkspace.tsx)用完整游标链跳页，沿用原有分组展开、滚动聚焦和关闭返回逻辑，跨页时也记录普通清单首页的阅读位置。
- [请求单测](../tests/workspace-request.test.js)原有 **7/7**，新增断言后旧实现 **6/14**，实现后 **14/14**。追加异常检查数和过期续页游标断言时 **12/14 → 14/14**。沙箱内 Node v22.14.0 相关单测共 **39/39**（含请求单测），local 搜索、浏览和智能清单相关子集 **16/16**。
- SQLite 隔离探针使用 250 个合成任务，待办和已完成目标均能读取第 3 页和前两页，并恢复原搜索第 2 页。两页间发生编辑时拒绝旧版本。另用 10001 个同清单任务验证边界，第 10000 项落到第 200 页，第 10001 项回退首页，两次均读 200 页、累计检查 10000 项。该探针只验证读取边界。
- `typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity、`git diff --check` 和 `npm run build`（3528 模块）通过。按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 `sw.js`）逐文件 gzip，**1,213,860 → 1,214,079 B**，增加 219 B，距基线 1,224,170 B 还余 **10,091 B**。
- `npm test` 串行与最终默认复跑均退出 1，按文件汇总 **168/170**。单独复核 `activitywatch-summary` 7/8、`release-gate` 4/6，失败的 3 项均受沙箱 `spawnSync EPERM` 阻断。单独计算纽约夏令时切换日得到预期的 23/25 小时。
- [命令面板](../tests/v3/palette-selection-ui.test.mjs)、[导航返回](../tests/v3/navigation-continuity-ui.test.mjs)、[跨页与撤销](../tests/v3/r705-tail-ui.test.mjs)通过 `node --check`，两套合成夹具通过 esbuild 打包。沙箱内未运行 Chromium / WebKit，目标行可见性、焦点、关闭返回及 Escape 取消待管理者在沙箱外复验。search 仍为 `partial`，parity **0/15 complete、15 partial、0 blocked**，正式发布仍为 **NO-GO**。
- 管理者沙箱外复验（Node v22.14.0、Chromium/WebKit 双引擎）：搜索相关浏览器五文件（palette-selection、navigation-continuity、r705-tail、mobile-search、detail-lifecycle）**25/25**，含跨页落到第 3 页目标行可见聚焦、关闭恢复原搜索页、快捷键打开与 Escape 取消迟到页不覆盖新选择；串行 core 全套退出 0（unit **862/862**、local 336/336、series-epoch3 6/6、scale 9/9、date 2/2、r7-local 52/52、build 通过）；80 张截图矩阵与视觉一致性 **2/2**；包体同口径复核 JS gzip **1,214,079 B** 与上文一致。浏览器全套件未整套复跑，parity 与 NO-GO 结论不变。

## 2026-12-30 · 批次 11「包体瘦身」

- Rollup 显示 [Glisse 加载器](../src/design-system/glisse-runtime.jsx)缓存整个模块，导致 50 个导出全部保留。工作区和组件展厅只读取 `Button`、`Glass`、`SegmentedControl`、`Switch`。改为在原动态导入的回调里解构并缓存这四项，构建移除 39 个未用导出。未新增分块或改变加载时机，保留原生回退、样式注入与离线预缓存。
- 按[批次 1 口径](v3-web-baseline-7814a24.md#构建与包体)，Node v22.14.0 用 `node:zlib` 默认参数逐文件 gzip，含 `sw.js`。批次 10 `6071ff2` → 本批，JS 仍为 71 个文件，原始 **3,863,002 → 3,817,875 B**，gzip **1,227,642 → 1,213,860 B**，回收 **13,782 B**，比批次 1（1,224,170 B）少 **10,310 B**。`dist/` 实测 **4,469,078 → 4,423,951 B**，CSS 仍为 587,060 B。
- `glisse` 原始 234,537 → 189,200 B，gzip 68,840 → 54,975 B。加载器所在的 `FieldFeedback` gzip 增加 55 B。剔除资源文件名哈希差异后，其余应用 JS 分块内容一致。Node 模拟加载探针复核等待、失败回退、重试、并发复用与卸载，四个控件的 10 组服务端渲染结果及注入样式均与改前一致。
- 沙箱内 `typecheck`、`check:contracts`、`check:ui-css`（0/0/46）、普通 parity、`git diff --check` 与 `npm run build`（3528 模块）通过。Glisse、外观与样式归属单测 **22/22**，显示偏好与清单外观 local 子集 **4/4**。串行 core 中完整 local、series-epoch3、scale、date 和 r7-local（12/12 文件）均退出 0。
- `npm test` 按文件汇总 **168/170**，`activitywatch-summary` 1 项、`release-gate` 2 项受 `spawnSync EPERM` 阻断，core 总退出码为 1。独立复核纽约夏令时 23/25 小时、空签名配置拒绝与原生隔离拒绝均符合预期。管理者已在沙箱外复验：重新构建同口径数字一致（gzip 1,213,860 B），串行 core 全套退出 0（unit 855/855、local 336/336、series-epoch3 6/6、scale 9/9、date 2/2、r7-local 52/52、build 通过），`visual-consistency-ui` 双引擎 1/1，80 张截图矩阵双引擎 80/80 断言全过。parity 0/15 complete，正式发布仍为 **NO-GO**。

## 2026-12-30 · 批次 10「SmartSelect 设置弹窗键盘焦点修复」

- Select 2.2.6 内嵌的 FocusScope 1.1.7、DismissableLayer 1.1.11 与 Dialog 1.3.1 使用的 1.3.1、1.2.1 各自维护焦点范围和弹层栈。`SmartSelect` 通过 `useFocusScopeBranch` 将 Portal 内容注册到当前 Dialog，在 window 捕获阶段由最内层下拉处理 Escape。已将 `@radix-ui/react-focus-scope` 1.3.1 声明为直接依赖，Select 内嵌版本不变。
- 管理者于 2026-12-30 在沙箱外用 Node v22.14.0、Chromium 和 WebKit 复核合成工作区。修复前两引擎均复现键盘或指针打开后选项无焦点、无高亮，方向键和 Enter 无效，Escape 连带关闭弹窗并残留 `body { pointer-events: none }`。修复后当前值选项获得焦点和高亮，↑/↓ 移动，Enter 选中后焦点回到触发器，弹窗保持打开。Escape 只收起下拉，关闭弹窗后指针恢复。
- [SmartSelect 专项](../tests/v3/smart-select-modal-ui.test.mjs)已加入[浏览器清单](../tests/v3/web-freeze-browser.txt)，管理者实测初版 **1/1**（同一用例包含双引擎及弹窗外习惯状态筛选）。`running-recovery-ui`、`visual-consistency-ui`、`template-presence-ui` 合计 **7/7**。[视觉矩阵](ui-visual-baseline.md#已登记问题) **1/1**，**80/80** 张生成并通过断言。与批次 9 逐张比较，**73/80** 张哈希一致。差异 7 张中，4 张为双引擎双主题 `settings-overlay` 改查高亮选项后的预期高亮与焦点环变化，另 3 张 Chromium 手机图各仅有 2–7 个像素的抗锯齿差异。
- 收尾时修正了输入法组合与重复 Escape 的事件传递。父弹窗由程序关闭时同步收起下拉，整树卸载时保留 Dialog 已恢复的指针样式。沙箱内 Node 模拟 DOM 探针使用两版实际的 DismissableLayer，核对了栈和监听清理、整树卸载及其他弹窗仍打开时保留指针锁。`typecheck`、`check:contracts`、`check:ui-css`、`git diff --check`、样式归属测试（16/16）和浏览器测试语法检查均通过。
- 收尾版本已由管理者在沙箱外复验：专项 2 个用例（含嵌套弹窗整树卸载）双引擎 **2/2**，相关回归 7/7，视觉矩阵 80/80（与批次 9 仍 73/80 哈希一致、差异构成不变）；core 串行全套通过（unit 855/855、local 336/336、series-epoch3 6/6、scale 9/9、date 2/2、r7-local 52/52、build 通过）。**本批未整套复跑浏览器套件，正式发布仍为 NO-GO。**

## 2026-12-29 · 九批计划批次 9「UI 迁移清单与核心候选复验」

- 已按批次 8 基线 `6a1a33d` 逐项核对[迁移清单](v3-ui-parity.json)的 15 个模块，更新批次 3–8 的测试证据与剩余缺口。[检查脚本](../scripts/check-v3-ui-parity.mjs)核对独立手机入口 26/26，路径失效、漏登或重复均会失败。
- 新增[独立 Web 支持矩阵](v3-web-support-matrix.md)，区分桌面、窄屏兼容和独立手机 Web，记录双引擎双主题 80 张截图、浏览器固定范围基线 158/160、两项既有超时与设置弹窗 SmartSelect 键盘焦点缺陷。包体预算沿用批次 1，待管理者在沙箱外同口径复核。
- 沙箱内脚本语法、typecheck、check:contracts、check:ui-css（0/0/46）及普通 parity 检查退出 0。仍为 **0/15 complete、15 partial、0 blocked**。11 个页面根中 6 个复用、5 个仅共享布局，`--release` 与 `--original-ui` 均退出 1。**正式发布仍为 NO-GO**。

- 沙箱外全量复验（Node v22.14.0、Chromium/WebKit 双引擎）：core 全套通过（unit 855/855、local 336/336、series-epoch3 6/6、scale 9/9、date 2/2、r7-local 52/52、build 通过）；浏览器固定范围整套复跑（r7-browser 5 项 + 清单 62 文件，排除 pages-recovery）合并隔离复跑后 173/173 通过，含 80 张截图矩阵 1/1。首轮 11 个文件共 20 项失败（analysis-workspaces、detail-interaction、inspector-targets 各 1 项，及环境劣化时段内 8 个文件 17 项），逐文件隔离复跑全部通过，归为慢机时序/环境失败，非回归；批次 3 基线 158/160 的两项既有超时本轮隔离复跑均通过。包体同口径复核：dist 4468045 B（批次 1 基线 4459505 B，+8540 B）、JS gzip 1227284 B（基线 1224170 B，+3114 B），增长来自批次 3–8 功能代码，预算口径未放宽、超基线部分如实登记。九批计划至此收尾，正式发布仍 NO-GO。

---

- 2026-12-29 · 批次 8「仓储拆分一个独立查询域」已完成。项目归档读取职责（记录键、目录分页扫描、目录查询、单条读取）从 `repository.ts`（1376→1356 行）逐字移入新增 `project-archive-reader.ts`（34 行，`createProjectArchiveReader(read,meta)` 注入事务与元数据读取）；`captureProjectArchive` 写路径函数体未改、复用导出键与目录读取，事务边界、分页大小（4）、校验与错误顺序、排序和对外 API 均不变，存储格式与同步协议未改。local 新增 2 项（50/51 条目录边界与排序投影；参数/版本/内容/身份/重复基线拒绝顺序）。沙箱外验收：unit 855/855、local 336/336、typecheck、check:contracts、check:ui-css（0/0/46）、build 通过；双引擎 project-archive/project-goals/multitab 浏览器用例 8/8。parity 0/15，正式发布仍为 NO-GO。

- 2026-12-29 · 批次 7「任务行 CSS 所有权收敛」已完成。[共享任务行、选择状态与 V3 编辑画布](ui-css-ownership.md)已按属性归位，CSS 审计 0/1/53 → 0/0/46（4578→4573 规则、13405→13396 声明），阈值不变。沙箱外验收：unit 855/855、local 334/334、r7-local 52/52、scale 9/9、typecheck、check:contracts、build 通过；双引擎任务行几何 2/2、拖柄 1/1（慢机时序首轮失败、隔离复跑通过，改前基线同条件亦失败）、长按选择与点按完成 1/1、视觉一致性 1/1；80 张截图矩阵改前（11082fe）与改后逐张哈希一致。parity 0/15，正式发布仍为 NO-GO。

- 2026-12-29 · 批次 6「搜索定位与操作连续性」已实现当前页定位（展开折叠分组、滚动聚焦）、命中与详情同版本校验、过期结果拒绝、关闭详情后恢复原筛选/页码/阅读位置与焦点归属；跨页目标仍只打开详情、不做任意距离定位。沙箱外验收：unit 855/855、local 334/334、r7-local 52/52、scale 9/9、build 通过；双引擎 palette-selection 7/7、navigation-continuity 6/6、mobile-search 7/7、detail-lifecycle 2/2、mobile-workspace 21/21。parity 0/15，正式发布仍为 NO-GO。

## 2026-12-29 · 九批计划批次 5「手机任务编辑冲突恢复」

- 手机任务详情保存遇到 `view-changed` 后保留标题和备注草稿，读取新版时并列展示我的输入与最新版，只有「使用最新版」或「保留我的修改」后才解除保存门禁。重基后的命令使用最新版 `baseRevision` 和 `viewVersion`。读取失败、空结果或任务删除均保留草稿并提供重试，删除状态明确禁止写回。
- 验收复核修正标题/备注三方合并。逐字段判断本机和最新版相对旧基线的变化，未改字段始终采用最新版，双方都改且不同才按选择取值，相同值直接合并。`PhoneChecklist` 恢复按任务 ID 保持实例，冲突读取不会重挂而丢失分页或编辑状态，fieldset 缩进已恢复。
- 标题和备注以外的并发字段采用阻止策略。若优先级、计划、积分、进度、清单或生命周期等事实发生并发变化，详情显示最新版标题/备注并说明不能覆盖，保留原草稿等待用户退出后重新编辑。最新版标题/备注已等于当前输入时自动采用最新版，避免重复写入和冲突卡死。
- 新增 `draftConflict`、`rebaseDraft` 事务辅助函数与单测，证明标题/备注重基、其他字段阻止、最新版 revision/viewVersion 重试及相同内容不重复写入。手机工作区用例覆盖保存门禁、标题/备注对比、读取失败重试和其他字段并发阻止。`tests/v3/web-freeze-browser.txt` 已登记既有 `mobile-workspace-ui` 文件，无新增清单文件。
- 验收（Node v22.14.0、Chromium/WebKit 双引擎）：`tests/task-draft.test.js` 9/9；core 全套通过（unit 850/850、local 333/333、series-epoch3 6/6、scale 9/9、date 2/2、r7-local 52/52、build 3527 模块）；`mobile-workspace-ui` 21/21、`mobile-checklist-ui` 3/3、`detail-save-ui` 5/5、`multitab-ui` 3/3；typecheck、check:contracts、check:ui-css 通过。parity 仍 0/15、正式发布 NO-GO 不变。浏览器全套件（160 项）本批未整套复跑。

## 2026-12-29 · 九批计划批次 4「冲突归档增加版本保护」

- 工作区确认框显示待归档数量。应用在提交时保存所见的视图版本、待同步数量和被拒绝的队首操作 ID。仓库在同一归档写事务中复核三项，任一变化均以 `view-changed` 拒绝，界面显示中文提示并刷新。只有成功归档才打开冲突记录。
- 畸形参数以 `invalid` 开头的错误拒绝，保留无参调用兼容性。归档仍保留原命令、预测和回执，存储格式与同步协议不变。
- 非浏览器验收使用隔离合成数据。local 新增 7 项，覆盖陈旧确认、并发追加、拒绝后全量记录不变及成功归档证据。默认命令通过，逐项复跑首轮 332/333（既有 R5.9 队列预算断言失败），单项复核及串行全量复跑通过，最终 333/333。R7 冲突归档与决策各 2/2，类型与契约检查通过。
- 新增多标签用例模拟确认后另一页追加操作、原确认被拒绝并重新确认。沙箱外 Chromium 与 WebKit 双引擎验证通过（multitab 3/3）。

## 2026-12-29 · 九批计划批次 2「设计规范与视觉基线」完成

- DESIGN.md 补设计依据职责分工，[CSS 所有权](ui-css-ownership.md) 补齐层级与治理规则；新增[视觉基线](ui-visual-baseline.md)与 80 张截图矩阵测试（桌面 8、窄屏兼容 4、独立手机 8 场景 × 双主题 × Chromium/WebKit，合成数据、固定时间），登记进浏览器清单。连续两轮 80/80 生成、断言全过、manifest 一致（大小差最大 7 B），正文溢出最大值 0，截图不入库、按文档命令复跑。
- 批次 1 的 WebKit 长下拉已知失败已复核解决：实际卡在滚轮回顶（单 tick WebKit 只滚一部分），非列表焦点；用例改为有界重复滚轮 tick，断言不变，双引擎通过，产品代码未改。浏览器套件 62 个清单文件逐个复跑加隔离复验后全部通过（首轮 13 个文件失败均为慢机超时/服务重启丢 WebKit 系统库，隔离复跑通过；mobile-habit 的 WebKit 部分因重启后缺 libgstreamer 未能复验，其 Chromium 部分通过），加 r7-browser 5/5 与矩阵 1/1，已知失败清零。
- 新登记缺陷：设置弹窗内 SmartSelect 浮层键盘打开后选项不获得焦点/高亮（双引擎，指针正常，弹窗外正常），修复涉及弹窗焦点管理与 Portal 交互，待后续批次。
- 下一批为**批次 3「统一录入重试结果」**。正式发布仍 NO-GO，parity 0/15 complete 不变。

## 2026-12-29 · 九批计划批次 1「工程与验收基线」完成

- Star 已批准九批计划，推荐方向全选 B。此次批准已取代下文的「开发冻结」「决策待批示」状态，原有段落保留为历史记录。
- 基于 `main` 的 `7814a24`（`1.2.0-alpha.5`）建立了[隔离 Web 工程与验收基线](v3-web-baseline-7814a24.md)。类型、契约、CSS 和普通 parity 检查通过。调整 `TMPDIR` 后 scale 复跑 9/9 通过，core 其余分组和构建均通过。已记录包体，历史工作台 E2E 仅列出 162 个文件、539 项。本批只更新文档，未改产品代码和测试断言。
- 浏览器套件共 67 个文件、160 项，合并复跑结果后 159 通过、1 失败。`running-recovery-ui` 第 3 项在 WebKit 滚动到底后等待列表获得焦点超时，连续复现 3 次。下一批为**批次 2「设计规范与视觉基线」**，届时复核该问题。
- **正式发布仍为 NO-GO**。普通 parity 为 0/15 complete、15 partial、0 blocked，严格 `--release` 和 `--original-ui` 均退出 1。继续仅用隔离合成数据，不涉及 V2、真实数据、原生打包或正式部署。

## 2026-12-12 · 按用户要求恢复的 Studio 界面迭代

- 任务工作区、移动端导航、详情和规划已完成一轮专项改造。当前入口：[直接操作](todo-v3-direct-manipulation-20261212.md)、[高频流程审计](todo-v3-workflow-ui-audit-20261212.md)、[任务页布局](todo-v3-task-canvas-coherence-20261212.md)。
- 合并前共核对 59 个隔离 Web 验收分组，去重计数 980/980。首轮失败为 6 项浏览器测试及 1 项静态登记；修复后独立复跑对应分组与受影响交互，通过类型、架构、普通迁移核对、CSS 和生产构建。未运行 PostgreSQL、原生或真实云验收。
- 本次只整合授权的源码改动。原版兼容保留，未升级存储、云端或原生接口；不发布新版本，正式发布仍为 **NO-GO**。下列冻结与产品决策仍适用于正式上线。

## 历史收尾：开发冻结，待产品决策

- 用户决定：本轮收尾后停止 TODO 主动开发，开发重心转向 MRR；不扩新功能。仅在用户明确要求恢复 TODO 开发时重启。
- 当前范围、最终统一验收、剩余门禁及重启入口以 [开发收尾与冻结交接](todo-v3-development-closeout-20261212.md) 为准；下方各阶段记录均为历史证据，不是待自动执行的任务。
- 八组产品决策 D1–D8 仍待批示，见 [产品决策简报](product-decision-brief-20261211.md)。此前推荐未获批准，不自动实施。
- **正式发布 NO-GO**。保留15 partial、正式备份/独立云/原生及其他门禁；无真实数据、部署、发布或版本升级授权。
- 最终统一隔离Web回归956/956（567单元、276本地、9规模、2日期、51 R7本地、5 R7浏览器、6 epoch3本地、40浏览器/演示）。首轮954/956、退出1（WebKit详情初始化及规划导航两项），串行复验2/2退出0，独立汇总退出0，最终未解决失败/跳过/取消0；规模308.313s。Typecheck/contracts/普通parity/build/CSS/diff通过；两项严格parity退出1。源码基线49fd25c，未改生产代码；复现 tests/v3/check-web-freeze.sh，证据 /tmp/todo-final-freeze/。

---

## 历史基线与约束（2026-12-09）

- 独立项目 TODO-V3/main，上一公开预发行 1.2.0-alpha.4（4a49a16），仅合成数据 Web 演示，不代表正式部署。
- V2 独立仓库不修改。新旧 UI 共享原有表现组件，但 V3 数据命令与持久化独立。
- 当前目标是工程收敛与正式使用准备；不因调整版本号就宣称达到 Beta。真实云、原生标识及正式数据操作需单独授权与验收，遵守 AGENTS.md。
- 本地开发、中文提交；本次检查点经用户授权提交并推送 main；不发布、不部署，后续开发仍默认本地。

## 收敛任务顺序

| 专项 | 当前状态 | 退出条件 |
| --- | --- | --- |
| UI 与功能迁移 | 15 项 partial | 按 v3-ui-parity.json 核实实际共享组件、交互、数据语义、持久化和跨端证据；未验证不标 verified |
| 仓库职责拆分 | 进行中 | 投影、实体连续性、暂存和查询职责明确；保留调用方事务、记录键与行为；差分/故障回归通过 |
| CSS 与 UI 所有权 | 待专项 | 先审计重复样式及覆盖，再统一设计 token、图文对齐、圆角与空间节奏；截图与双浏览器回归 |
| 历史生命周期 | 部分实现 | 保留幂等与未确认操作；明确撤销、墓碑、回执、维护调度及恢复策略；真实部署前容量验证 |
| 独立云端 | 待授权与环境验收 | 独立数据库、身份、RLS/网关、设备撤销、真实跨设备同步、备份恢复及日志 |
| 跨平台 | 待独立验收 | Web/PWA、macOS/Windows、Android 身份隔离、通知、安装及更新 |
| AI 接口 | 待后续 | V3 应用命令端口、权限、幂等、预览、原子事务与结构化冲突，禁止绕过数据层 |

## 当前实施记录

- 2026-12-09：将 repository.ts 中的视图索引键、事务内投影写入/移除、业务身份索引和积分钱包移到 view-projection.ts；权威实体不可变身份与历史连续性检查移到 entity-continuity.ts；共享 canonical 记录编解码移到 record-json.ts。repository.ts 从 2077 行缩至 1977 行，未改变 API、持久化格式、事务顺序、同步协议或索引回填算法。没有引入新的存储抽象层。
- 新增 SQLite 专项：同一事务内 flat/candidate 两种映像逐条记录相同，覆盖搜索、浏览、日历及统计索引、任务完成积分、失败整体回滚、移除投影后无残留索引。
- 本轮已通过 TypeScript、领域契约、UI parity 静态检查（仍为 0/15 完整、15 partial）、540/540 常规测试、200/200 V3 本地与容量测试、生产构建。Chromium/WebKit 真实 IndexedDB 快照与提交分片跨重载恢复及原子发布专项通过（1/1）；未复跑完整 PostgreSQL、Rust、原生、全量 UI 或真实云服务。现有 Node 弃用及大分块警告仍在。
- 下一轮优先 UI 迁移差距审计：四个未复用原根组件（专注、习惯、每日规划、日历）及仅共享外框的任务详情；并审查原有表现组件的输入/输出端口，避免扩建平行 V3 渲染树。仓库拆分继续聚焦索引维护和查询职责，而非增加兼容层。

- 2026-12-09 UI 收敛：日历图层选项抽取共享 CalendarLayerOptions，旧版表现与 V3 均复用；图层偏好定义、校验和保存抽取独立纯模块 calendar-layer-preferences.js，V3 接入账号隔离白名单。保留 V3 有界查询和执行命令；仅支持当前四个 V3 图层，不标记原页面完整迁移。新增持久化/失败回退/非法值单测及真实浏览器离开日历再返回的状态恢复断言。541/541 常规测试、Chromium/WebKit 完整规划 UI 专项、TS、架构检查和生产构建通过；未重新运行全量数据、PG、Rust、原生和真实云服务验收。

- 2026-12-09 专注/习惯 UI 收敛：LifeSurfaces 抽取共用时长预设与习惯状态筛选，原版历史打卡按钮复用 HabitDayButton；V3 倒计时新增 15/25/45 分钟快捷项，复用 DraftNumberField 并保留 1–1440 分钟原命令校验，忙碌状态禁用配置，暂停时不显示运行状态。修复习惯状态筛选无匹配记录的空状态。541/541 常规测试、TS、架构检查、生产构建通过；Chromium/WebKit 各 1440/390 视口次级工作台回归通过，覆盖真实本地计时开始/暂停/取消、非法时长、习惯空状态及无横向溢出。未完成原版页面根迁移；每日规划仍待推进，未跑旧版独立 E2E、全量数据/PG/原生/云端验收。

- 2026-12-09 规划交互收敛：新建全天事件及编辑日历事件抽取独立表单会话，复用 useRetainedDialog 与 Modal 的退出生命周期，关闭期间 inert 且禁用提交，保留草稿至动画完成，重开重新初始化；新建提供取消按钮并保留放弃确认，编辑保留明确取消与版本检查。Chromium/WebKit 实际 IndexedDB detail-interaction 综合回归通过，新增取消确认、关闭时 DOM/草稿保留、禁止交互、退出清理和重新打开断言；541/541 常规测试、TS、架构检查及生产构建通过。未修改 V2 独立仓库、未完成每日规划原版根迁移或全局 CSS 专项，未跑 PG/Rust/原生/真实云验收。下一步收敛智能安排与工作周弹窗生命周期，再推进共享日期控件及样式所有权。

- 2026-12-09 规划预览弹窗收敛：接续已有未提交的 SmartPlanningDialog、WeeklyPlanner 与 PlanningWorkspace 改动，复用退出生命周期，关闭时取消读取、保留预览、禁用操作，重新打开独立会话。工作周未保存编辑保留原确认机制。修正浏览器回归顺序（先验证无待同步操作的规划预览，再进行离线写入），以原生 fieldset.disabled 验证关闭状态；未绕过待同步门禁。Chromium/WebKit 的 1440/390 四种组合全部通过次级工作台测试，覆盖智能预览取消查询、旧响应隔离、工作周草稿取消与重开；541/541 常规测试、TS、架构检查及生产构建通过。未执行旧版独立 E2E、PG、原生或云端验收。下一步共享日期导航与 CSS 几何规范，原页面完整等价尚未达成。

- 2026-12-09 规划日期控件收敛：V3 规划复用 DateControl/DatePicker，支持直接输入与弹层选日、禁用和拒绝切换恢复；删除规划页原生日期输入重复 CSS，圆角、尺寸和间距使用共享规范。Chromium/WebKit 1440/390 四种组合通过次级工作台回归（非法日期、弹层输入、前后跳转、今日、几何尺寸与无溢出）；541/541 常规测试、TS、架构检查、生产构建通过。未跑完整原版 E2E、PG、原生及云端验收；未迁移习惯日期框与事件表单日期框，未完成完整原版页面迁移。

- 2026-12-09 嵌套几何首批验收：复合数字/时间控件子按钮、菜单与选择器选项圆角根据外层令牌、内边距和边框计算；消除重复 popup 圆角定义，快速录入、筛选工具栏、任务行使用语义令牌。设计契约见 docs/design-system.md。实际 Chromium/WebKit 1440/390 × 经典/暖色原生/液态玻璃 × 浅深色 24 组合、密度 8 组合及次级工作台 4 组合通过；新增菜单选择器、数字与时间控件计算圆角断言。541/541 常规测试、TS、架构检查、生产构建通过（既有大分块警告）。未修改独立 V2、未完成全部页面视觉审查或原版等价迁移，未跑原生/PG/云端。下一步处理分段指示器几何与其共享样式归属，随后收敛卡片布局。

- 2026-12-09 分段几何与所有权：新增共享 segment-track 变体，统计、回顾周期与报告模式复用轨道内缩及指示器圆角，连续指示器 CSS 从 V3 页面迁至 controls.css；移除连续控件按压缩放，保留原有中途切换与减少动态效果。Chromium/WebKit × 1440/390 的分析工作台测试四组合通过，覆盖三处圆角、选中背景透明、触控高度、连续切换、无横向溢出与数据刷新连续性。541/541 常规测试、TS、架构检查、生产构建通过；本轮未重跑多主题矩阵或独立玻璃分段控件、PG、原生、云端验收。下一步卡片布局与图标比例。

- 2026-12-09 业务卡片首批：智能清单采用图标/内容/操作三列，图标背景与图形比例 2:1，标题与辅助信息共享节奏；模板/重复规则/奖励统一标题及归档操作区域，保持命令与版本围栏。Chromium/WebKit × 1440/390 的次级工作台与模板存在性两套测试均通过，新增图标居中、间距、触控、标题与操作对齐检查；541/541 常规测试、TS、架构检查、构建通过。未跑多主题卡片矩阵、极长文本专项、统计卡片专项、原生/PG/云端；既有大分块警告。下一步检查卡片长文本和统计指标密度，并继续统一空间节奏。

- 2026-12-09 指标卡片与长文本：共享 WorkspaceMetrics 拆分标签、数值和单位样式；统计、回顾、专注统一卡片间距、内边距、圆角及字号响应。智能清单实际保存 200 字符无空格名称及关键词并恢复；统计页面临时注入 30 位显示字符串测试换行，不代表业务精度。分析、次级工作台、模板三套浏览器测试全部通过，各覆盖 Chromium/WebKit 1440/390；指标几何断言覆盖统计与回顾，专注经过既有功能回归。541/541 常规测试、TS、架构检查、生产构建通过。未重跑完整主题/字号矩阵、极长模板数据或 PG/原生/云端验收；既有构建警告。下一步表单、弹窗空间节奏及重复 CSS 收敛。

- 2026-12-09 表单弹窗节奏首批：业务创建、智能清单编辑、日历事件使用显式 form-layout-dialog，保留原生 form 提交、固定标题/底部操作与正文独立滚动，统一字段间距和触控高度，移除重复页面样式。模板专项新增输入/选择器等高等宽、正文滚动时标题及操作区位置不变、提交按钮原生表单归属、移动端高度断言。模板、次级工作台、详情交互三套 Chromium/WebKit 测试通过；541/541 常规测试、TS、架构检查、构建通过。未重跑完整主题矩阵、PG/原生/云端；既有大分块警告。下一步统一余下表单及浮层样式所有权、全局视觉回归。

- 2026-12-09 浮层布局收敛：结构化预览与原生表单共用滚动正文和固定操作区几何，智能安排/工作周移除内联 fieldset 样式、统一空间令牌。视觉矩阵新增真实习惯创建弹窗圆角、视口边界、等高等宽及原生提交边界断言；经典/暖色原生/液态玻璃 × 浅深色 × Chromium/WebKit × 1440/390 共 24 组合、密度 8 组合通过。次级工作台和模板两套专项通过，新增规划预览滚动与操作区位置断言。541/541 常规测试、TS、架构检查、生产构建通过。未覆盖全部页面/主题交叉组合、真实原生/PG/云端；既有大分块警告，原版完整等价性仍待迁移。后续优先审查累计改动、完整浏览器专项回归与剩余原版 UI 迁移。

- 2026-12-09 累计 12 提交审查：详见 docs/v3-cumulative-ui-audit-20261209.md。修复移动分段优先级、下拉密度令牌覆盖、规划日期边界；删除确认无引用的 V3 历史选择器，合并已生效的重复规则。静态相同选择器/条件重复组 330→321，属性重叠组 154→148，非实际缺陷数。数据层抽取声明与基线一致，541/541 常规、200/200 本地规模、4 套浏览器专项及末轮 2 套重跑、TS/架构/构建通过。剩余跨文件历史级联和完整 UI 等价性需继续处理；未跑全部浏览器专项、PG/原生/云端。

- 2026-12-09 历史 CSS 第一批职责重构：工作台标题基础几何归 shell-design.css，快速录入归 selection-detail.css，详情面板/字段/分组归 detail-sections.css；移除重复定义及两个不可能匹配的重复 :root 后代选择器，新增基础规则所有权测试。Chromium/WebKit × 1440/1024/768/390 × 三种浅色材质 × 常规/聚焦/详情状态，19,008 项计算样式对照一致。542/542 常规测试、详情/导航/主题专项、隔离本地及 Pages 构建专项通过。保留通用焦点阴影兼容规则，实际任务录入仍采用既有上下文样式。原版完整等价性仍未完成；未运行真实云端/原生验收。

历史状态与详细证据：docs/v3-architecture-audit-20261207.md、docs/v3-ui-parity.json、docs/release-v1.2.0-alpha.4.md。此前 ACTIVE.md 的历史内容仍保存在 Git（4a49a16:docs/ACTIVE.md）。

## R1 工程收敛专项 · 第一批（2026-12-09）

- 开发演示基线：核实并停止 37 个仅绑定 loopback、入口含合成 fixture 和网络限制的历史 Python 演示服务。保留历史目录与浏览器数据。新增 `npm run demo:serve` 和 `npm run demo:status`，固定 4198，与 dev 互斥；实时构建、提交/dirty/构建时间标识、禁止缓存、仅允许构建产物及版本端点、端口冲突拒绝、正常退出清理本次构建。新增独立响应边界测试并纳入综合验收。实际 Chromium/WebKit 页面加载、状态端点、重复启动拒绝与停止验证均通过。
- 综合验收基线：重新执行 `sh tests/v3/check-all.sh`，TS、领域契约、UI parity（0/15 完整）、常规测试、本地/规模 200/200、双浏览器 UI 专项通过；临时 PostgreSQL 三项专项通过，五设备综合在任务详情默认折叠的进度控件定位处失败，整套脚本退出 1。已识别旧测试与渐进披露行为的差异，测试修复单独验证，不将失败视为已通过。正式云、原生运行与 V2 均未涉及。
- 下一步：完整综合回归达到可信基线后，先收敛任务详情，再迁移 FocusView、HabitsView、PlannerView、Calendar 页面根。继续遵守原 V2 UI 与 V3 数据隔离，不增加平行渲染实现。

## R1 UI 与功能迁移 · 任务详情内部属性（2026-12-09）

- 用户调整实施顺序：先推进 UI 与功能，最终统一执行综合验收；开发过程中保留轻量类型/语法检查，不将其等同于最终验收。
- 在 V3 独立仓库内复用原版清单、进度、状态属性行、标签展示与选择组件。清单入口支持当前已加载清单搜索和图标；进度、状态统一 PropertyGrid，不建立第二套渲染。
- 备注与标签恢复直接编辑入口；详情事务只读取当前已绑定标签，弹层开启后才分页读取目录（含已关联项），以当前视图版本及任务版本执行原有组织命令。保留所有跨页选中标签，禁用脏草稿、过期视图或进行中操作的写入。
- 新增详情浏览器回归场景（共享属性布局、标签增加/移除与持久化）；本批仅类型检查通过，完整验收留待 UI/功能收口后。
- PostgreSQL 上轮复测已通过 Chromium 组织/批量操作，下一处旧集成测试未能找到高级任务属性入口（完成后重复实例场景）；测试修改保留待最终验收，不宣称通过。原生/正式云/独立 V2 未涉及。

## R1 UI 与功能迁移 · 分组、提醒与重复实例（2026-12-09）

- 任务分组由关联任务区域迁回组织与状态，共用原版 TaskGroupProperty/SearchSelect；新建、重命名复用既有分类弹窗，写入使用任务详情的清单与当前视图版本。分组目录有界分页（全局目录每页100项，过滤当前清单，并补入已选分组），未展开时不读取。删除旧的重复分组选择/新建表单。
- 提醒和重复实例由链接与附件的高级属性迁至时间、提醒与计划；共用原版属性浮层、日期时间和日期编辑器。支持独立提醒创建、启停、修改浮动时间、基于浮动计划的提前提醒快捷值；绝对时间/时区提醒保留原语义，不将其转成浮动时间。完成后重复实例可选择完成日并预览下一次日期，仍走原版 V3 原子推进命令。整个系列的编辑仍走重复规则工作区。
- 新增 taskGroupPage、taskSchedule、taskResources 查询端口；拆分原 taskExtensions 聚合的内部实现，保留单事务兼容入口；各区域不加载无关的提醒/附件/字段，分页和当前 viewVersion 保持围栏。刷新保留上次展示，旧响应只读，不作为命令输入。
- 调整现有 PostgreSQL UI 验收路径以匹配新入口，保留旧原子与云端结果断言；新增混合清单目录分页及查询分离测试。当前仅开发静态检查，未执行新增测试、真实浏览器或全量验收，待 UI 与功能迁移收口后集中执行。仍为 partial，不宣称完整 V2 parity。

## R1 UI 与功能迁移 · 专注和习惯（2026-12-09）

- 原版 FocusView/HabitsView 提取共享展示路径，V3 通过明确的 source 输入渲染原版页面根、计时卡、习惯工作区布局，删除 BusinessWorkspace 中的平行页面渲染。仍为 shared-layout，不能宣称全部业务迁移验收完成。
- 恢复原版连续分段计时模式（保留 V3 正向、单次倒计时、连续周期语义）、可主动绑定/解除任务、页面内周期设置，继续使用持久化计时、接管和习惯贡献命令。绑定任务通过 focusTaskPicker 同一事务读取至多50个候选和所选待办；搜索/分页延续有界读取，刷新和选择期间旧候选不可写入，已完成/删除任务不能作为新绑定。没有绑定时允许独立专注。
- 原版习惯快速录入恢复为二值打卡快捷创建；定量创建仍由原有弹窗承担。保留草稿/IME、版本写入、日期和筛选及生命周期行为；打卡日期复用 DateControl。调整窄屏快速录入与候选分页布局。
- 更新原有三套浏览器测试的模式控件定位，新增快捷习惯持久化、主动绑定任务/解除绑定/周期设置和查询分页围栏回归场景。本轮仅类型、架构契约、静态迁移与语法检查，不执行综合验收。

## R1 UI 与功能迁移 · 每日规划与日历（2026-12-09）

- PlannerView 与 CalendarView 引入共享原版布局入口；原版与 V3 共用 PlannerPanes、CalendarFrame（宽屏双栏/窄屏切换、日历网格及可折叠侧栏），不从独立 V2 仓库加载代码或数据。至此 11 个原版页面根均有接入：6 个 REUSED，5 个 SHARED_LAYOUT_ONLY。
- 每日规划恢复本批概览、时间轴/列表切换与三档密度、待安排任务区域。时间轴保留 V3 浮动时间投影及原子变更，刷新/草稿期间禁用时间块手势，不把本批数据宣称为全量工作容量。
- 月历、周历恢复可折叠任务栏，默认收起以保留现有日历宽度。日历任务栏支持选定日期与待安排；每日规划支持全部待安排、选定日期的未定时任务与未定日期。两者共用有界查询、任务搜索、分页、显式手动安排。
- planningAgenda 使用既有 taskPage 有界扫描（最多100项返回前过滤，最多200条候选检查），保留稀疏空页续页；agendaScheduleCommand 只修改开始日期/浮动时间，拒绝重复实例、锁定、已定时任务及不唯一的本地时刻，保留其他任务字段并以当前 viewVersion 执行。
- 新增稀疏分页/安排语义/版本围栏及月历任务栏持久化测试脚本；只进行开发静态检查，尚未执行浏览器与完整验收。年度/历史/预测/ICS、日历任务栏拖放、完整工作时段和时间语义编辑仍待后续，不宣称完整 V2 parity。

## R1 UI 与功能迁移 · 规划设置和任务拖放（2026-12-09）

- 恢复每日规划的工作时段与模板弹窗：原版时间控件、模板新增/应用/删除、当日工作周时段载入、显式保存和未保存确认；时间块/列表、三档密度、全天/工作时段显示偏好按工作空间注入存储持久化。显示范围至少覆盖已有可见时间块，不裁掉非工作时段任务。
- 抽离纯 planner-preferences 共享模块，旧入口保留重导出，原版和 V3 共用时间范围计算与模板存储格式。V3 智能安排及工作周无配置时以单日时段为备选，已保存工作周优先，不改变现存任务。
- 每日规划宽屏时间轴支持待安排任务原生拖放；月/周历通过原版 FullCalendar 外部拖放适配器支持待安排任务拖入日期/时段。共享 useAgendaPlacement 仅保留手势开始时的内存快照；视图版本、时区、锁定、任务生命周期检查后走同一 agendaScheduleCommand 和 executeFromView，取消/失焦/刷新作废快照，不读取拖放字符串直接写任务。窄屏每日规划保留手动安排，不宣称触屏拖放可用。
- 修复静态契约发现的旧业务模块依赖，提取无持久化业务数据依赖的共享偏好与拖放适配器；架构检查仍有效。新增偏好/模板边界、真实日历拖放及本机偏好持久化测试，调整此前日历任务栏场景使用独立测试清单及相对待同步计数，不删除原有断言。
- 本批仅类型、架构、静态迁移、脚本语法及 diff 检查；新增功能和真实拖放待最终综合验收。年度/历史/预测及外部 ICS 未实施，后续继续开发。

## R1 UI 与功能迁移 · 年度日历、历史图层与重复预测（2026-12-09）

- 月/周历增加年度日历入口，直接复用 CalendarYear。按现有有界月度窗口汇总十二个月，返回按日期计数，不缓存全量任务；窗口不完整则整月显示未知斜纹，不以零填充。年度范围沿用原版1900–9997。点击日期回到当前月/周视图。
- 完成记录使用实际完成时间；习惯历史使用首次记录目标（旧记录按当前基础目标估算）；专注仅使用有效结束且非休息会话的实际专注时长，以全天历史标记展示，不假设暂停期间持续计时。清单过滤排除无清单归属的习惯记录；专注按关联任务清单过滤。
- 固定重复预测使用当前 series 规则、结束日和排除日，每条规则只做一次合法性校验，检查可见与已确认的实例业务唯一键，排除已占用日期、归档规则和完成后重复；只生成不可编辑的显示事实，不创建任务或通知。永久退役的任务墓碑不保留重复实例关联，故不能保证永久删除的实例永不再次成为预测，界面有说明。
- 新增 calendarSupplement/calendarYear 只读查询端口，补充图层每层最多扫描2000个紧凑历史事实、输出1000项；预测最多读取100个规则并检查4000个候选实例。年度基于既有每月1000事实/8MiB窗口，任何补充图层不完整时全年统计保守标记未知。请求受 viewVersion、应用实例和 AbortSignal 围栏保护；缺索引或超预算不伪造完整结果。
- 增加历史与预测、时区、列表过滤、无写入、版本变化、年度超限与年度导航测试。修正此前新增任务栏测试造成的后续待同步计数基线变化。只执行开发静态检查，未执行新增测试及浏览器验收。外部 ICS、日历跨模块位置恢复与后续 CSS/组件收敛仍未完成。

## R1 组件归一化与 CSS 治理 · 第一批（2026-12-09）

- 按用户最新指令先做组件/CSS治理，外部 ICS 暂缓。V3 task-workspace.css 原615行拆为12个按职责命名的样式文件，原入口变为13行明确顺序的导入清单，不从各页面重复加载。以 PostCSS 对照拆分前后选择器、条件和声明：429→426条规则，其中422条保持一致，4条集中在复合输入排除、等值空间令牌、日历图层移动端 grid-row 收口和分析分段合并；清除重复 planner-overview 移动规则。esbuild 对单 CSS 入口的导入解析通过。并非实际浏览器计算样式验收。
- 共享 TypedDialog 提供原 Modal 的明确类型契约，V3 feature 中所有直接 Modal 引用和局部宽泛类型断言归一化；专注队列、习惯绑定和业务模板中的 SmartSelect/SelectOption 使用 TypedSelect。未引入新的浮层库或渲染树。
- Modal 增加显式 structured 布局变体，修复专注周期设置原本声明 form-layout-dialog 却没有原生外层 form 的结构差异；统一标题、滚动正文与操作区。保留旧结构化预览及原生表单路径，不改变提交机制。共享表单与 V3 基础规则排除复合日期/时间/数字/搜索输入内部，避免重复边框与内边距；只有显式 structured 变体扩展原生字段样式。
- 专注计入习惯、绑定习惯开始、历史会话重新规划、习惯目标/周期/规划/提醒、习惯单笔更正及任务时间块编辑接入 useRetainedDialog；逻辑关闭停止请求与写入，视觉内容保留至退出。成功提交导致父宿主卸载、跨清单组织旧 workbench 及其加载状态切换仍需进一步收敛，不宣称所有退出闪烁均已消失。
- 6/6 CSS/组件静态所有权检查（新增3项）、TS、架构契约、静态迁移、测试语法和 diff 检查通过。新增专注绑定取消期间 inert、退出保留搜索、禁止提交、重开清理与固定滚动正文测试；新增周期设置正文结构断言，均尚未执行浏览器回归。未做完整验收、未推送发布、未修改独立V2。

## R1 组件归一化与 CSS 治理 · 第二批（2026-12-09）

- 跨清单组织：把加载、错误、就绪状态收口为共享 PagedOrganizationWorkbench 持续渲染的同一个 Modal，保留共享 structured 正文/操作区，限定桌面720px及视口内高度，移动端按视口。目录加载完不替换 portal；逻辑关闭或成功提交后保留会话直到退出，关闭期间禁用预览/提交。失败可重新读取；目录读取在页间检查 AbortSignal，已发出的底层读取不能保证取消但旧响应不得更新关闭会话；批量属性目录也采用该机制。保留50项任务选择限制、跨页选择、当前版本及原子命令检查。
- 普通专注启动/结束与习惯绑定弹窗的宿主保持稳定，计时切换只隐藏不适用触发器；失效计时/开始条件使逻辑草稿关闭并停止后续读取，退出使用已有视觉快照。未覆盖队列工作台等全部宿主卸载路径。
- 原入口、V3独立入口和隔离同步测试入口的28项完全相同全局CSS导入合并为 app-styles.js；保持原列表顺序。清理移动breadcrumb完全重复规则、详情字段相同尺寸属性与看板选择器前置覆盖。PostCSS 按文件/条件/选择器/声明对比3392→3390条全局规则（含关键帧），3388条一致；esbuild共享样式入口打包通过。其余跨文件规则需计算样式验证，不按重复选择器数盲删。
- 新增入口及基础样式归属检查、延迟目录读取下的真实弹窗DOM/几何不变断言、跨清单组织成功退出及普通专注启动退出回归。浏览器回归仍未运行；本轮仅开发静态检查。未修改独立V2、未推送或发布。下一步继续剩余宿主退出、表单/控件所有权及历史CSS治理。

## R1 组件归一化与 CSS 治理 · 第三批（2026-12-09）

- 新增 TypedControls.ts，收敛 V3 日期、日期时间、时间、数字草稿、搜索、单选分段、操作按钮与复选框的局部类型声明；任务工作台的 SmartSelect 也复用 TypedSelect。沿用原运行时控件及公共主题，不创建平行实现。
- TimeControl 支持 disabled，禁用时阻止输入、失焦提交、内联及 portal 选择，立即关闭选择层，保留显示草稿；DateTimeControl 将禁用/关闭/过期状态传递给内部时间控件，规划设置退出与待安排任务 stale/busy 也接入禁用。SearchField 的清除按钮与文本输入同步禁用。
- SmartSelect 基础 trigger 文本/箭头归 controls.css，选项几何、滚动、选中/高亮及触控密度归 overlays.css，移除 product-ui 的重复定义；datetime trigger 的基础规则归 controls.css，移除 workspace-ui 的重复基础规则。禁用选项不再 hover 高亮；移动字体/行高统一使用共享规则，粗指针选项也采用触控密度。这些是有意样式变化，仍需浏览器对照。
- 原生按钮 SVG 的共享对齐规则覆盖 workspace 与 portal，不再由 V3 shell 单独覆盖公共 primary/secondary/ghost/outline-action/text-link；保留工具栏/侧栏等上下文规则和 Glisse 材质分支。清理 V3 重复 margin，防止 raw form 规则误命中 hidden/range/file 与复合输入内部。
- 新增3项静态所有权测试与工作时段退出禁用/保留显示值的浏览器断言；后者留待最终验收。本批未覆盖全部业务表单或失效选择器，继续收口剩余过渡组件、视觉密度、对齐与宿主生命周期。未推送发布，未触碰独立V2。

## R1 组件归一化与 CSS 治理 · 第四批（2026-12-09）

- 新增 FeedbackField 的显式 stable 布局（同一共享运行时、TypedControls 类型入口）。标签与提示在控件上方左右排列，预留两行反馈空间，短提示出现/消失不再要求插入一行；较长文字仍可换行，不用绝对覆盖或截断。原有横向 Field、请求/同步/冲突提示未被强制迁移。稳定 live region、标签ID、描述和非法/必填状态保持关联。
- 接入奖励、重复、定量习惯、模板的创建表单（名称、整数成本/目标/间隔/时长/积分/周期长度、计量单位）及工作开始/结束设置、组件展厅。工作时段错误归结束时间字段，窄屏单栏；日期/时间/搜索共享控件传递外层反馈状态。重复/模板编辑共用周期长度字段。
- 提取纯 form-validation.ts：整数提示与提交转换共用原严格语法、范围与安全整数校验；可空周期单独约定空字符串。创建表单在即时数值/单位错误时禁止提交，命令层验证仍保留。没有修改持久化或同步逻辑。
- 补静态布局所有权检查、整数边界测试，以及奖励和时段错误反馈时控件位置/高度不变、无提交、描述关联、修正后可保存的真实浏览器回归。实际浏览器尚未执行；较长提示或极窄布局允许扩高，未承诺任意错误都完全无位移。其他业务表单、交互密度及剩余历史CSS继续治理。未推送发布。

## R1 组件归一化与 CSS 治理 · 第五批（2026-12-09）

- 引入卡片留白、紧凑卡片、卡片间距、指标内边距/字号、图标槽/图标块及复合触控高度语义令牌。习惯、模板、智能清单、统计/回顾/专注/规划指标接入；密度变化影响实际留白而非只改表单控件。窄屏限制留白，粗指针数字/时间及习惯数量输入保持触控下限。经典/原生/Glisse 材质不强制统一。
- 删除分析模块重复的字号/响应式声明，指标字号归共享 token，保留 native 专属规则；指标图标不参与数字压缩。侧栏图标槽统一18px/glyph 16px，智能清单块36/18px（窄屏32/16px），工作区菜单列宽共享。日期输入内部几何归 controls.css，删除 toolbar 重复声明；V3 固定40/44px任务行最小高度移除，回归共享任务行密度令牌（桌面42/48/56px、紧凑移动布局62px）。这些属有意视觉变化，待实际浏览器确认。
- 更新视觉测试中已经过时的 habit toolbar 原生日期 input 选择器，改测 DateControl 外框；增加卡片留白/图标槽和指标令牌断言，以及静态样式所有权测试。未执行完整浏览器回归。下一步审查剩余无效 CSS、过高选择器优先级和过渡组件，继续先开发后验收。

## R1 组件归一化与 CSS 治理 · 第六批（2026-12-09）

- 对全局28项样式与V3 12项样式使用 PostCSS AST 检查非关键帧规则、同条件同选择器同声明的重复、important 及源代码中缺失的类名候选。基线3778条规则、59处important、1组完全重复、71个缺少直接源码引用的类名候选；第三方、动态类名和未确认兼容规则保留。审查历史详情、快捷键、积分提示、时间轴、专注分段等17个退役类：删除43条完整规则及45个选择器分支（含完整删除），另处理日历显示配置旧类、选择器旧类及重复移动工具栏规则。清理结果3733条、58处important、0组完全重复（仅此40项样式、相同条件/选择器/声明口径，不等价于所有级联重叠均消失）。
- 统计视图6个高优先级选择器改由组件声明隐藏属性，WorkspaceMetrics 与 PointsStats 保持挂载；共享隐藏保护由业务样式负责。设置类别隐藏规则归 SettingsLayout 样式所有者；保留有意 important，尤其退场与 reduced-motion。旧共享入口语义保持默认不隐藏。
- 新增退役选择器与语义可见性所有权检查；扩展统计切换后隐藏元素及筛选状态保留测试。核对上一批提交时发现旧视觉测试仍使用 native date 输入选择器，本轮实际修复为 DateControl 外框；字段布局已从横向改为稳定型纵向，视觉测试不再要求不同布局字段等宽，仍检查控件高度和溢出边界。15/15所有权、TS、依赖契约、静态迁移、脚本语法、diff 检查通过；未执行新增浏览器断言。未完成全量动态CSS覆盖率或所有历史规则的视觉等价证明。
- 后续重点是剩余过渡渲染组件、累计交叉审查与开发缺口收口，然后按用户顺序进行统一验收。未推送、未发布、未修改独立V2。

## R1 过渡渲染组件收敛 · 第一批（2026-12-09）

- 原版二值、定量习惯及 V3 月度记录统一 HabitMonthGrid/HabitMonthNavigation；共享日期格子、状态色、选择语义和禁用状态，旧业务命令仍由各自适配器持有。V3 月历读取未完成时维持真实月份网格，以 unknown 标记未读取日期，不假设零打卡；同应用同月份的旧结果可保留但禁止提交，新请求按会话/版本/月份/重试键隔离，失败可重试。接入共享退出生命周期，休息日及非活动日期样式恢复。保留原版习惯筛选口径。
- 原版 CalendarView、V3 月周历及每日规划任务栏共用 CalendarAgendaHeader/CalendarAgendaRow，统一原有任务行 DOM 与优先级/标题/详情排列；拖放手势、命令、过滤和读取端口仍由宿主掌握。V3 任务栏读结果按应用及查询隔离，旧查询不再冒充当前查询；版本失效的续页只重置到首批一次，首批失败展示显式重试，避免持续读取循环。候选仍由原有 pending browse 索引、续页及视图版本围栏约束。
- 修复习惯数量编辑的远端刷新会清空未提交增量的问题，只有没有数量/增量/流水草稿时才自动载入新的版本；否则保留并显式提示冲突。不修改同步协议。
- 新增共享组件所有权检查，补月历未知态/尺寸/禁用及任务栏首批版本失效重试的浏览器回归。此批仅开发检查，未执行浏览器完整回归；迁移矩阵依然5个页面共享外层、6个原根复用、0/15完整验收。后续继续任务详情内部、专注设置与时间轴等过渡组件，并交叉审查累计提交。未推送、未发布、未触碰独立V2。

## R1 累计审查与 Alpha.5 预发行（2026-12-09）

- 审查 origin/main..75438d6 的14个提交（112文件，+2714/-1170）；远程无分叉。修复年度日历测试错误初始化，208/208本地及规模测试通过；常规555/555通过。
- 真实浏览器发现工作时段偏好白名单遗漏、旧控制器扩大演示包（3642001 bytes > 3600000）、原生主题输入比选择器高2px，以及部分测试定位器未跟进。提取原版共用轻量页面布局（非复制UI），收紧依赖边界；修复账号隔离白名单与共享表单高度、专注选择读版本及应用隔离。演示预算恢复，初始本地1628264 bytes/507631 gzip，Pages 1594091/497095，双引擎通过。生产构建通过，仍有大分块告警。
- Chromium/WebKit 的规划、详情、次级工作区、统计/回顾、模板、三材质明暗主题/密度、入口、跨标签页、导航、触控、可用性及Pages恢复相关套件通过。隔离PG首轮3/4，长链场景在编辑事件弹窗中尝试点击背景同步按钮超时；测试改为真实后台同步端口，不关闭模态隔离。完整复跑及全量验收仍需记录，不以预发行代替正式验收。
- 用户明确授权推送和发布独立Web预发行；版本元数据统一1.2.0-alpha.5，保留旧标签，不触碰V2及生产云端，不发布原生包。详见 docs/release-v1.2.0-alpha.5.md。

## R2 任务执行闭环 · 本地开发（2026-12-09）

- 复用原任务生命周期、计划命令、属性行及详情布局；今日新增可折叠行动建议、时间预算匹配、跨分页依赖权威点查、等待前置任务与待安排队列。
- 独立 executionHold 支持等待/跟进/暂缓，保留原日期、时长及提醒；到期只影响建议分类，不自动改写数据。详情可编辑，行动建议可解除，任务行显示状态，活动历史记录属性变更。
- 普通任务行及建议改期共享命令和单槽本会话安全补偿；旧视图和后续任务编辑均受围栏保护。待部署 SQL 同步扩展，不执行正式迁移。
- 验收证据及边界详见 docs/r2-execution-loop.md。未推送、发布、部署或改动独立 V2。

## R3 时间管理深化：第一批（2026-12-09）

- 复用工作周、智能安排和回顾模型；区分全天空闲容量与从当前时刻起的未来可安排分钟。
- 增加当前计划与有效专注对照：含已完成任务的当前时间块按自然日切分，重叠分别计时；仅日期任务的预计时长单列；专注按开始日归属，扣除暂停，排除取消和休息，未绑定任务单列。不等同于历史计划快照或精确执行区间。
- 未完成且已错过的普通时间块可进入现有重排预览；已有专注记录的错过任务、当前时间窗、锁定、复杂关联、正在执行、等待及未到期暂缓任务保持不动；确认前仍按原事务、版本围栏和截止日期重算。回顾改期排除主动等待、暂缓与补充时间块。
- 统一执行搁置判断；智能安排结果增加应用实例隔离。没有新增持久化表、迁移或依赖。
- 验证：558/558 常规测试、212/212 SQLite 本地及规模测试、Chromium/WebKit 1440/390 次级工作区与规划弹窗回归、TS、领域边界、UI 静态清单、Web 构建均通过。PG 集成测试仅更新相关文案定位器，本轮未运行完整 PG 集成；构建仍有既有大分块告警。未推送发布。
- 后续：明确运行中专注超时的安全重排、历史计划冻结与版本追溯、相对提醒、完整视觉/原生/云端验收；不得将当前计划对照误称为历史快照。

## R3 时间管理深化：第二批（2026-12-09）

- 在原版回顾内新增不可覆盖的每日计划基线，冻结当天尚未完成且主计划属于当天的任务；记录原计划、估计、时间块、revision、同步游标及视图版本。复用本机事务存储、版本围栏及应用通知，无新增同步实体或数据库迁移。
- 对照当前完成、计划字段变更和缺失；只有有绑定的冻结后、当天完成前的有效专注才计入估计差值，未记录不当作零。未同步当前对照显式标注；基线本身需无待确认操作才可创建。原报告快照保持独立，支持完整基线 JSON 导出。
- 验证：558/558 常规、214/214 本地/规模、双引擎桌面/移动基线与统计回顾回归、实际导出、TS、领域边界、静态UI清单、Web构建均通过。
- 具体口径、限额和边界详见 docs/r3-plan-baseline.md。尚未实现周/月历史基线汇总、逐次计划版本、自动冻结、跨设备基线、导入和清理；继续推进相对提醒与运行中专注超时重排。未推送发布。

## R3 时间管理深化：第三批（2026-12-09）

- 相对提醒跟随任务开始或截止时刻，固定提醒保持不变；共享现有提醒记录、授权、去重与版本约束，旧候选在投递前重新解析。权威 SQL 新建/升级路径和 Rust 本机投递检查同步扩展，未实际部署。
- 智能安排与多日重排合并运行中专注的临时未来预留；超时至少15分钟、结束向上取整至15分钟边界，原计划与已保存专注历史不改；明确标记受超时影响的重排，用户确认前重新核对。
- 558/558 常规、216/216 本地/规模、双引擎桌面/移动相对提醒、规划与多标签页回归、隔离 PG 双路径、隔离 Rust 存储/CLI 12/12、TS、架构检查、Web构建通过。
- 详见 docs/r3-relative-reminder-focus.md；原生真实通知与完整PG端到端未验收，未推送发布。继续推进历史基线汇总和历史估时预测。

## R3 时间管理深化：第四批（2026-12-09）

- 周/月回顾汇总同一时区已冻结的每日基线，展示覆盖天数、任务日承诺、当日完成、变更/缺失、记录投入；未冻结日期不按零计划计算。日/周期对照排除同任务重叠会话，报告导出携带汇总摘要。
- 在原时长参考和回测中追加冻结估时样本，近180天、完成当日且冻结不晚于首个有效专注；两套样本分开，不伪造原估计，不自动修改计划。复用经验分位数、样本门槛及时间顺序回测。
- 559/559 常规、217/217 本地/规模、双引擎桌面/移动回顾与统计、实际导出、TS、架构、静态UI清单、Web构建通过；详见 docs/r3-period-baseline-forecast.md。未推送发布，继续运行中专注队列与跟进提醒专项。

## R3 时间管理深化：第五批（2026-12-09）

- 运行中连续专注增加显式保存并重新规划入口，保留冻结历史、确认后读取剩余任务、选择和排序启动新计划；等待及未到期暂缓任务排除于队列建议与恢复。
- 跟进日当地09:00后通知一次，复用已有授权、分页、去重、原生当前行校验；本机最近200条通知接口成功返回记录，与去重同事务保存，不代表实际已读或送达。
- 559/559 常规、218/218 本地/规模、双引擎桌面/移动专注恢复及回归、隔离Rust 13/13、TS、架构、静态UI清单、Web构建通过。未推送发布。详见 docs/r3-focus-recovery-followup.md。
- R3 核心事项已有对应实现，继续R4项目管理与目标/模板专项；完整平台验收、跨设备历史与提醒治理仍保留为后续工作。

## R4 项目管理深化：第一批（2026-12-09）

- 原项目时间线新增只读单任务延期模拟：CPM完整拓扑重算、原时差、模型工期差、受影响后续任务及分组，不修改实际日期。
- 本机里程碑全范围交付状态、未知进度上下界及应用实例隔离；没有新增云协议/表或依赖。
- 专项12/12、常规562/562、本地/规模218/218、双引擎完整规划回归、TS、架构、静态UI清单、Web构建通过。详见 docs/r4-project-impact.md。未推送发布。

## R4 项目管理深化：第二批（2026-12-09）

- 原版目标管理新增本机项目关联目标，按月/年管理多个清单及指定任务并集；完成数、绑定专注及当前成员/待办/贡献数，按清单及前20项贡献任务展示明细。当前归属回算，不伪造历史；全局目标独立。
- 复用本地事务、版本围栏、查询分页和应用通知，编辑草稿保护、工作区隔离及引用校验。无新增云实体或协议。
- 562/562 常规、219/219 本地/规模、双引擎桌面/移动目标及原统计回顾回归、TS、架构、静态UI清单、Web构建通过。详见 docs/r4-project-goals.md。未推送发布。下一批多任务组合模板。

## R4 项目管理深化：第三批（2026-12-09）

- 原任务模板页新增本机多任务组合定义，2–20任务/最多50实体，支持自然日计划与截止偏移、父子/依赖混合DAG、变量和检查项，以及复制现有单任务模板的内容。
- 复用 task.create + checklist.create + transaction.apply，新增创建时可选前置依赖及截止自然日参数，预览与正式创建共享严格版本/预算/内容校验；本机及权威端原子写入，定义不修改实例。SQL仍未部署。
- 常规562/562、本地/规模221/221、隔离PG新建/升级路径、双引擎桌面/移动组合模板及次级工作区/项目目标回归、TS、架构边界、静态UI清单、Web构建通过。详见 docs/r4-bundle-templates.md。下一批工作容量与日期约束下的项目交付预测及跨项目冲突分析。

## R4 项目管理深化：第四批（2026-12-09）

- 项目时间线新增只读工作容量交付预测：14/30/90日、工作周和预留、项目及其传递前置优先与全清单共享两情景、冻结估时可选、未完成/阻塞原因及期限风险；完整项目待办全部可安排时才展示交付时刻。
- 跨清单定时时间重叠按并集汇总，定位参与清单与任务；参数、数据版本和应用身份隔离。未改变同步协议、数据库表或实际安排。
- 常规562/562、本地/规模223/223、双引擎桌面移动预测与次级工作区、TS、架构、静态UI清单、Web构建通过。原规划WebKit分组行排序两次失败，V3指针优先行碰撞修正后原完整双引擎回归通过，保留原断言。详见 docs/r4-project-forecast.md。未推送发布。下一批项目历史归档与复盘。

## R4 项目管理深化：第五批（2026-12-09）

- 原时间线新增本机不可变项目基线及复盘，冻结成员/计划/里程碑，识别新增、移出及缺失成员，保留记录专注的未知与匹配样本口径，经验总结及完整JSON导出。现有任务及云契约不变，待确认操作与过期版本拒绝保存。
- 常规562/562、本地/规模225/225，双引擎桌面移动归档/预测/日基线/统计回顾回归4/4套、TS、架构、静态UI清单、Web构建通过。详见 docs/r4-project-archive.md。未推送发布。
- R4八项核心开发完成：CPM、延期影响、进度/里程碑、项目关联目标、组合模板、容量交付预测、跨清单冲突、项目历史复盘；保留本机定义/归档的同步与导入导出缺口、此前待部署的SQL及完整原生/生产发布门禁，不能视为正式验收。下一步R5：先审查现有专注队列、会话恢复、统计、活动与目标功能，优先补真实缺口，避免重复建设。

## R5 专注系统收敛 · 刷新连续性与恢复草稿（2026-12-10）

- 今日队列按应用实例、偏好存储、日期、队列内容及查询条件隔离快照；同范围版本刷新保留上次结果，过期或错误期间禁止写入，增加失败重试。
- 会话重规划按应用实例、偏好存储、会话及日期隔离草稿；刷新保留顺序及主动排除项，新出现或重新可用任务不自动纳入。刷新、关闭期间禁止编辑与启动；保留原视图版本和任务确认围栏，不新增数据实体、迁移或依赖。
- 常规565/565、本地及规模225/225、类型检查、领域边界、Web构建、Chromium/WebKit × 1440/390 的真实IndexedDB恢复与队列回归通过；测试注入查询延迟与一次失败，执行真实隔离写入，验证保留旧视图、禁用操作、重试和草稿连续性。初次WebKit长候选列表点击命中失败，改为真实搜索筛选后验证目标流程；该下拉交互仍待独立审查。新可用任务不自动纳入为代码约束，尚未单独做该状态转换回归。
- 本轮未跑PG、原生、真实云或完整浏览器套件；既有大分块与Node弃用警告保留。保留并行Studio未提交修改；未提交、推送或发布。下一批检查会话历史刷新连续性、专注预算计算及习惯统计。

## R5 专注系统收敛 · 历史连续性与毫秒预算（2026-12-10）

- 连续会话历史按应用实例、偏好存储、分页锚点隔离快照；同页刷新和失败重试保留会话及阶段明细的原生展开状态，过期快照禁止翻页和重规划，错误支持当前页重试及非首页返回首页。
- 专注预算读取同时保留原秒级显示值和精确累计毫秒；启动、拆分轮次、恢复预算统一向下取整可用完整分钟，修复59.999秒误判为1分钟的边界。不改变数据库记录、计时保存规则、同步协议或旧历史。恢复继续受原计划剩余量及任务实际预算双重限制，不再用虚构任务预算表达恢复上限。
- 新增SQLite毫秒边界回归，覆盖暂停扣除、59.999/60/119.999秒边界、单次启动、多轮拆分及历史恢复；常规565/565、本地与规模226/226、TypeScript、领域边界、Web构建及Chromium/WebKit × 1440/390恢复专项均通过。历史专项注入查询延迟、错误与真实本地写入，验证展开保留、过期操作围栏和重试。
- 初次边界用例因同版本替换确认任务而被存储围栏拒绝，修正测试实体版本后通过；未放宽围栏。未运行完整PG、原生、真实云或全部浏览器套件。既有大分块/Node弃用警告以及WebKit长下拉点击问题仍待处理。保留并行UI修改，未提交、推送、发布。下一批习惯周期和历史统计口径审查。

## R5.2 习惯系统深化 · 周期统计与日期边界（2026-12-10）

- 周期统计按应用实例、习惯ID及统计日期隔离快照，同范围刷新保留结果并明确更新状态；失败保留上次结果且可直接重试，关闭时取消请求。周期/规划/提醒编辑保存打开时日期，发现习惯或日期变化拒绝提交。打卡日期输入及选择器拒绝未来日期，不更改权威端已有时间语义。
- 周期统计保留经校验的四项紧凑事实（习惯ID、日期、数量、目标快照），不累计完整逐笔流水；按有序日期索引终止未来范围读取，保留安全读取上限与视图版本检查。旧记录缺少目标快照时按习惯基线估算，修正文案，不追溯重写已有目标及流水。
- 新增SQLite回归：周期生效前无统计、暂停周不累计、恢复后延续既有口径、休息日不计、冻结目标及旧目标基线、历史截止日期。常规565/565、本地/规模227/227、TypeScript、领域架构边界、Web构建及Chromium/WebKit × 1440/390完整次级工作台回归通过。浏览器验证真实周期设置保存、两种日期入口拒绝未来日期、查询延迟与错误重试、旧统计结果保留。
- 未单独测量内存收益、未独立模拟跨午夜草稿、未执行PG/原生/真实云及完整浏览器矩阵；既有大分块和Node弃用警告、WebKit长下拉问题仍待处理。保留并行UI修改，不新增依赖、表、迁移或协议，未提交、推送或发布。下一批继续审查习惯数量流水、专注贡献与目标统计联动。

## R5.2 习惯流水 · 数量预校验与专注贡献边界（2026-12-10）

- 新增前端习惯流水预校验：按当前总量及单笔有效数量推导更正范围，避免删除造成负总量；无变化不提交，整数输入、每日数量上限及256项流水上限明确反馈；复用共享稳定字段错误组件。草稿身份包含习惯ID、版本与打卡快照，明确重新载入时同步清除单笔草稿。
- 普通专注结束联动提前提示每日数量或流水容量不足，禁止必然失败的联合提交，保留仅保存专注路径。不放宽权威端原子、来源、版本及不可变流水约束，不新增依赖或数据协议。
- 新增SQLite边界回归，核验单笔更正下界、总量上限、流水上限、专注整数分钟限制及联动失败后原计时/流水不变，单独保存仍成功。完整次级工作台 Chromium/WebKit × 1440/390通过，验证实际写入、单笔下界、非法输入及并发更正后的草稿保留和明确重新载入；常规565/565、本地/规模228/228、类型、领域边界、Web构建通过。
- 专注联动容量限制已做纯函数与SQLite测试，未独立做其满容量弹窗浏览器回归；绑定候选异步刷新与重试仍待下一批。PG/原生/真实云及完整浏览器矩阵未执行；既有构建大分块、Node弃用和WebKit长下拉问题仍保留。未提交、推送或发布，保留并行UI修改。

## R5.3 专注与习惯联动 · 候选连续性与安全降级（2026-12-10）

- 专注绑定启动及结束打卡复用统一候选读取逻辑；按应用、计时ID、归属日期、搜索及弹窗会话隔离快照。版本刷新保留同范围结果及有效选择，刷新或失败期间禁止联动提交，支持直接重试；搜索变化清除旧选择，关闭取消请求。
- 保持计时与习惯的原子写入及权威版本校验。结束弹窗提供“仅保存本次专注”，使用打开时冻结的结束时刻，不写入习惯流水；满容量、无法联动或不希望打卡时可安全降级。已有绑定启动计划变化仍拒绝提交。
- 新增隔离浏览器夹具及专项测试，并接入 check-all.sh。Chromium/WebKit × 1440/390 × 启动/结束贡献/满流水降级，共12个场景通过；常规565/565、类型、领域边界、Web构建、Git Diff检查通过。
- 本轮未运行完整PG、原生、真实云及全量浏览器矩阵；未独立覆盖候选消失后恢复及跨午夜场景。既有大分块警告和WebKit长下拉问题仍待处理。不新增依赖或同步协议，不覆盖并行UI修改；未提交、推送或发布。下一批检查任务实际投入统计、目标进度与来源追溯。

## R5.3 任务投入 · 预算与专注来源（2026-12-10）

- 任务详情“时间、提醒与计划”内增加默认折叠的专注投入，主动展开才读取；按应用与任务ID隔离快照，保留同任务刷新结果及展开的来源记录，失败支持重试。显示已保存预计时长、实际毫秒累计、剩余或超出预算、最近20项有效专注及习惯贡献日期/数量；预算并非完成进度。
- 新增本地只读 taskFocusModel，复用视图版本与分页读取围栏，排除暂停、休息、取消和运行记录，最多扫描100000项计时，超过预算失败而非返回部分汇总。来源只保留20项，不改存储格式、数据协议或任务状态。
- 专注页批次总分钟先累加毫秒再舍入，修正提前逐条舍入。回顾说明改为首次记录目标及旧记录基线估算，与既有统计计算一致；不更改月/年度及项目目标的定义。
- 新增SQLite测试验证毫秒累计、来源20项上限、排除无效计时、队列口径一致、预算修改及版本/取消围栏；扩展回顾测试验证历史目标快照。常规565/565、本地/规模229/229、类型、领域边界、Web构建、Chromium/WebKit任务详情全套回归通过（新增投入场景为桌面，既有移动详情验收亦通过）。首次测试错误使用task.edit更新预计时长，改为已有task.patch后通过，未放宽校验。
- 当前仍使用有界全局计时扫描，尚未单独测试超大专注历史性能，来源展示尚无跨工作台直接跳转；未完成目标贡献明细与跨模块导航。未执行PG/原生/真实云及完整浏览器矩阵。构建AuthenticatedHost约1.142 MB，既有大分块、Node弃用及WebKit长下拉问题待处理。保留并行UI修改，未提交、推送、发布。

## R5.3 目标贡献与来源导航（2026-12-10）

- 项目目标同周期/截止日/时区/应用刷新保留卡片及贡献展开状态，旧结果禁止编辑、删除和导航；读取失败明确保留旧数据并支持重试。保存后原位刷新，不提前卸载卡片。已有目标统计定义不变，贡献前20项增加有效专注记录数及显示范围说明。
- 普通专注历史复用现有任务详情导航，只有本机可用且非删除的关联任务显示查看入口，过期业务数据禁用入口；不新增页面、表、存储字段或协议。
- 项目目标SQLite专项及常规565/565、类型、领域边界、Web构建、Diff检查通过。项目目标与次级工作台两套浏览器回归均通过（Chromium/WebKit × 1440/390，各4组）；验证目标刷新、失败重试、展开保留、过期操作限制及两处任务来源跳转。首次浏览器测试用Escape关闭详情未生效，改用现有关闭按钮后通过，未修改快捷键行为。
- 本轮未重跑完整本地规模集（上一批229/229）、PG、原生、真实云或全量浏览器矩阵。目标贡献仍只展示前20项，未提供全部贡献分页或习惯直接跳转。AuthenticatedHost约1.142 MB，既有分块、WebKit长下拉及Node警告待处理。保留其他UI修改，未提交、推送、发布。下一批R5.4统计工作台与个人复盘。

## R5.4 统计工作台 · 专注投入分布与精确区间累计（2026-12-10）

- V3 任务概览增加清单专注投入分布，沿用7/14/30/90天与清单筛选，按有效秒数排序，独立归类未绑定或已移除任务，展示记录数量和合计。趋势比较的区间合计改为先累计有效秒数再取整；每日柱形仍独立舍入并明确说明。
- 活动日期明细中可打开可用的关联任务，沿用任务详情及草稿保护；关闭详情保留统计日期。V3 习惯指标明确为达标日，失效清单回退全部，日期限制为最近364天；未新增依赖、持久化结构或协议。
- 新增纯函数测试覆盖分组守恒、清单过滤、休息排除、跨日舍入及无效任务来源。常规566/566、类型、领域边界、Web构建、Diff检查通过；统计与回顾浏览器回归 Chromium/WebKit × 1440/390 四组通过，验证筛选、来源跳转、状态保持、布局及原有回顾快照。
- 本轮未重跑完整SQLite规模集、PG、原生、真实云及全量浏览器矩阵。日柱及热力图仍独立舍入，未改变其显示口径；未单独验证失效清单/跨午夜及日期拒绝的浏览器场景。AuthenticatedHost约1.142 MB，既有构建警告待性能专项。保留并行UI修改，未提交、推送、发布。下一批审查回顾历史数据边界及习惯趋势。

## R5.4 回顾证据边界 · 完成时刻与习惯样本（2026-12-10）

- V3 时长偏差按完成精确时刻筛选已结束的有效绑定专注，跨完成时刻不分摊，完成后投入不计偏差但保留原始记录及普通专注总量。原版与旧快照的既有语义不变。
- 习惯关联以90天内已知活动计划日为样本，排除休息、暂停和归档；无周期从首次观察记录（含未达标）开始，不回填未知历史。仅对既有前30项分析保留周期/生命周期信息并纳入读取预算。保留相关性样本门槛。新增可选证据标记供报告与导出区分新旧口径，旧快照不重算。
- SQLite 新增回归验证完成后及跨完成专注的排除、周期和暂停、未达标首次记录、历史截止日期及新旧快照校验/导出兼容；常规566/566、本地及规模230/230、TypeScript、领域边界、Web构建通过。统计回顾浏览器四组合通过；最终补充仅前30项周期保留和V3标记限定后重新运行类型、常规与本地测试，未重新运行浏览器。
- 尚未实现单独的习惯达标趋势图、未单独模拟重叠专注/跨时区历史生命周期未知边界。PG、原生、真实云及全量浏览器矩阵未执行；AuthenticatedHost约1.144 MB及既有构建警告待处理。保留并行UI修改，未提交、推送或发布。下一批补齐习惯趋势与周期复盘，再进入R5.5数据查询及性能专项。

## R5.4 习惯趋势与周期比较收口（2026-12-10）

- 活动分析新增习惯计划日达标趋势，支持7/14/30/90天及上一等长区间；基于历史周期、生命周期、目标快照及旧记录基线，排除无周期、休息、暂停和归档日。以有效习惯日总数加权计算，不混同每周目标完成率；无计划日不视为0%，当天尚可变化。最多计算100000个习惯日，超限明确提示且不发布部分趋势，普通统计仍可查看。只新增查询派生数据，不改存储及同步协议。
- 周期回顾显示对照日期，月份长度差异时提示累计指标不可直接视为效率变化；保留已有月度范围定义及旧快照。
- SQLite 新增周期变更、暂停、未来记录、冻结目标、无周期及计算预算回归；既有索引与全实体统计对照通过。常规566/566、本地及规模231/231、类型、领域边界、Web构建通过。统计回顾浏览器 Chromium/WebKit × 1440/390 四组合通过，验证真实数据趋势、7/14天切换、分母及布局、回顾口径及快照。
- 仍未单独做30/90天及不等长月份的浏览器专项、极端周期版本的性能基准、重叠专注和跨时区生命周期的独立验证。PG、原生、真实云及全部浏览器矩阵待综合验收。AuthenticatedHost约1.145 MB，构建分块警告仍在。保留并行UI修改，未提交、推送或发布。下一批进入R5.5，优先审查专注任务关联索引与查询成本，再治理业务分块。

## R5.5 专注任务索引与增量补建（2026-12-10）

- 新增可重建本地 view-task-focus 索引，仅保存有效已结束的绑定专注记录ID；随可见实体投影同事务更新、删除、回滚，覆盖平面及候选镜像。新工作区与快照初始化就绪标记；旧工作区仅扫描专注目录，每批200项补建，沿用应用打开/同步维护时机，未就绪时完整扫描。任务投入、队列及恢复预算共享按任务读取路径，保留视图版本、索引身份校验、取消和读取预算，不改变数据实体、格式版本或同步协议。
- 新增SQLite索引回归：409条计时中目标任务3条，真实实体读取由409降至3（99.27%），结果完全一致；验证补建未完成回退、游标后并发结束、事务失败、拒绝回滚、重启恢复、权威提交及错误指针拒绝。扩展平面/候选投影对照，验证结束、失败回滚及删除。
- 常规566/566、本地及规模232/232、TypeScript、领域边界、Web构建和Diff检查通过；任务详情及连续会话恢复两套真实IndexedDB浏览器回归通过（Chromium/WebKit，桌面及已有移动场景）。记录读取数不是端到端延迟基准。
- 尚未处理连续会话历史/恢复本身的全局阶段扫描与队列候选任务扫描；旧工作区需后续打开或同步继续补建，长时间不触发维护时仍走回退。未独立验证真实超大专注历史、原生/PG/云同步及全部浏览器矩阵。AuthenticatedHost约1.147 MB，构建分块待优化。保留并行UI修改，未提交、推送或发布。下一批优先审查会话索引与剩余全扫描，再治理加载体积。

## R5.5 连续会话目录与阶段索引（2026-12-10）

- 新增本地会话根目录（开始时间倒序、UUID稳定次序）和按会话ID的阶段引用索引，随可见投影同事务创建/删除/回滚，初始化及候选镜像同步维护。独立就绪标记与共享200项补建逻辑；未完成时保留原全扫描路径。历史总数仍逐页扫描紧凑根目录键，只加载所选页根节点和阶段，校验索引身份与完整会话链；不改变实体或同步协议。
- 恢复只读取该会话阶段，复用按任务专注索引计算预算，跳过无关候选及积压扫描；普通队列公开签名与行为不变。474条计时、23个会话的SQLite实际实体读取对照：历史首页948→81，恢复521→50（后者对照为会话索引未就绪、任务索引已就绪且均不扫描候选）。前后结果、分页、预算完全一致；不是端到端延迟基准。
- 新增投影/乐观创建、事务失败、拒绝回滚、权威确认、阶段新增回滚、错误指针、候选镜像一致性及补建重启测试。首次新增测试误将阶段字段放入启动命令配置，按既有契约修正测试后通过；未放宽校验。常规566/566、本地/规模233/233、类型、领域边界、Web构建通过；真实IndexedDB会话恢复Chromium/WebKit × 1440/390四组合通过。
- 根目录总数仍为O(会话数)键扫描，非当前页实体不逐一读取验证；未测超大专注历史实际延迟/存储增长，旧工作区需后续打开或同步继续补建。PG、原生、真实云及全量浏览器待验收；AuthenticatedHost约1.148 MB，分块警告仍在。保留并行UI修改，未提交、推送、发布。下一批审查普通队列候选查询及统计重复计算，再处理业务分块。

## R5.5 普通专注队列候选查询（2026-12-10）

- 复用既有统计事实及待办浏览分区：有搜索词时按标题NFC匹配与计划日期保守预筛，排除已完成、已选及既不匹配也不影响积压的任务；对可能贡献结果的实体完整读取、校验并判断等待/暂缓。空搜索走待办分区；统计未就绪回退浏览分区，两者未就绪回退活动任务全扫描。不新增索引、字段、协议或依赖，保留排序、100项展示上限、精确计数、版本围栏及读取预算。
- 826项任务SQLite对照：有搜索词完整实体读取827→226（减少72.67%），空搜索827→427（减少48.37%），含已选任务读取；全路径输出一致。验证Unicode归一化、独立积压、等待/暂缓、跨列表排序、标题乐观更新及拒绝回滚、权威状态变更、跨页写入失效、取消与索引未就绪回退。首次测试夹具等待原因为空违反已有契约，修正夹具后通过，未放宽校验。
- 常规566/566、本地/规模234/234、类型、领域边界、Web构建及Diff检查通过；真实IndexedDB连续会话与队列Chromium/WebKit × 1440/390四组合通过。
- 当前有搜索词仍扫描全部紧凑统计任务事实，无搜索词仍读取全部待办任务；结果受匹配率、积压和已完成比例影响，未做端到端耗时基准。AuthenticatedHost约1.150 MB，分块警告未处理；PG、原生、真实云及完整浏览器矩阵待验收。保留并行UI修改，未提交、推送或发布。下一批审查统计/回顾的数据范围和重复计算，再处理按需加载。

## R5.5 回顾事实索引复用与取消（2026-12-10）

- 回顾与统计共享既有专注、打卡紧凑事实索引，未就绪时保留完整实体回退。任务仍读取完整实体以保留截止、计划锁定、时间段与收尾命令所需字段。每日及周期基线共享有效专注事实，秒数恢复整数毫秒，保留完成时刻、冻结窗口与重叠排除；不改索引格式、实体、同步协议或历史快照。
- 回顾增加可选AbortSignal，通用版本查询钩子在查询/版本变化及卸载时取消旧请求，回顾分页与基线读取检查取消；目标查询仍沿用原有版本隔离，尚未接入目标服务端读取取消。
- 450任务、230计时、2打卡及目录的SQLite对照：完整实体读取684→452（减少33.92%），另读取186条紧凑事实；索引/回退的报告结果完全相同。扩展测试覆盖乐观编辑与拒绝、习惯目标变更、日/周期冻结基线、重叠会话、读取中取消。首次类型检查发现紧凑专注ID缺少品牌类型，改为复用FocusRow ID类型后通过。常规566/566、本地/规模234/234、类型、领域边界、Web构建与Diff检查通过；统计回顾Chromium/WebKit × 1440/390四组合通过。
- 尚未优化回顾的全部任务扫描、历史事实范围、重复派生计算及内存保留量；未量化端到端延迟。取消仅在读取边界生效，不中断已开始的同步计算；浏览器未独立注入慢查询验证取消。AuthenticatedHost约1.150 MB，分块警告仍在；PG、原生、真实云及全量浏览器待验收。保留并行修改，未提交、推送、发布。下一批处理重复计算与渲染，再治理按需加载。

## R5.5 活动视图复用与面板按需初始化（2026-12-10）

- 新增按已发布数据数组、清单范围组织的内存活动视图，单次遍历任务与计时形成日期桶，复用完成/专注热力图、日期明细与区间分布；日期/范围切换不重新读取源数组，仍遍历所选范围记录。V3专注以整数毫秒累计，避免分组浮点舍入误差；只保留原有记录引用与派生映射，不新增持久化数据、协议或依赖。
- V3时长预测/回测及积分面板首次访问才挂载，访问后保留挂载及筛选；热力图日期布局、积分筛选和累计曲线、习惯计数及清单分布按实际依赖复用。保留原版非V3入口的默认挂载行为；尚未独立验收原版页面。
- 10,000任务+10,000专注的纯函数测试：连续查看10个日期，原日期明细源数组元素访问200000次，新视图初始化20000次，后续日期及范围操作0次源数组访问；不同清单/日期/区间与原函数对照、毫秒边界通过。这不是浏览器渲染耗时或总CPU基准。
- 常规567/567、本地及规模234/234、类型、领域边界、Web构建及Diff检查通过。统计回顾Chromium/WebKit × 1440/390四组合通过，验证初始不挂载预测/积分、首次打开、关闭后预测实例保留、积分筛选保留、统计刷新及布局。
- 内存日期桶增加O(任务数+专注数)引用及映射，尚未测峰值内存/真实交互耗时；访问后的隐藏面板仍可能因数据变更计算，回顾历史内存保留范围尚未进一步裁剪。AuthenticatedHost约1.150 MB，本轮按需初始化不是代码分块，构建警告仍在。PG、原生、真实云及全部浏览器待验收。保留并行修改，未提交、推送或发布。下一批优先业务分块与实际加载验证。

## R5.5 目标与回顾按需分块及加载预算（2026-12-10）

- 目标与回顾增加薄适配入口 GoalsWorkspace / ReviewWorkspace，沿用原版 GoalWorkspace / TaskReview、ProjectGoals 与现有 deferredWorkspace/WorkspaceLoadBoundary；统计不再静态导入回顾，非V3原有回顾弹窗动态加载。保持原有任务详情导航、草稿保护、版本查询、打印和历史快照。不新增依赖或修改数据协议、PWA预缓存策略、构建警告阈值。
- 同一Vite构建配置实测：AuthenticatedHost 1150.31→922.79 kB（gzip 355.18→285.20 kB）；静态JS依赖闭包（去重）1924124→1696317字节，gzip 584384→514489字节。首次拆分后为922.74 kB，最终回顾薄适配器增加约45字节。无网络耗时或执行耗时推断。
- entry-loading-ui 增加目标/回顾/Markdown可选分块静态依赖及真实请求断言，登录后闭包预算由1950000/610000收紧至1750000/540000字节（原始/gzip）；隔离认证构建最终1719260/525159字节，Chromium/WebKit均通过登录、任务首屏、统计、目标、回顾、模块错误隔离及离线模块验证。实际PWA安装仍预缓存完整静态产物，页面请求按需并不等于PWA总下载量下降。
- 常规567/567、类型、领域边界、生产构建、Diff检查通过；统计/回顾、项目目标、偏好/目标/工作流三套浏览器回归通过，最终薄适配器调整后重跑统计/回顾及生产入口。UI复用清单检查发现未登记TaskFocusDetails与新增目标入口、旧回顾路径，补登记三个实际渲染入口并更新根节点适配器；清单检查通过，15个模块仍为partial，未升级视觉验收等级，未降低检查标准。
- 本轮未重跑完整SQLite规模集（上一批234/234）、PG/原生/真实云、原版独立入口及全量浏览器矩阵。AuthenticatedHost仍超过500 kB警告阈值，未做真实网络耗时/内存或PWA总流量优化；下一批审查剩余核心依赖与综合性能基准，再累计审查验收。保留并行UI修改，未提交、推送或发布。

## R5.5 综合性能基准与容量发现（2026-12-11）

- 新增 scripts/benchmark-v3-integrated.mjs：1万/5万/10万任务的确定性混合合成工作区，真实临时SQLite，成功查询对照当前实现的索引/回退路径，1次预热+3次交替计时；计数逻辑字节、操作数、索引逻辑体积、单项编辑、100项分页、活动计算与描述性GC堆差。全三规模执行成功（73.44秒）；最终补充明确拒绝预期断言与GC观测说明后再做脚本语法检查。完整指标与复现说明见 docs/performance-baseline.md。
- 5万任务查询（回退→索引中位数ms）：任务专注51.04→1.51，会话历史93.43→1.79，会话恢复96.83→2.69，队列搜索631.85→182.79，默认队列640.39→160.86，统计730.40→245.23，回顾916.71→801.58；10日明细计算177.37→20.28（含视图初始化）。三规模单项编辑均7get/8put/0scan，分页中位数0.98/0.96/0.95ms。10万混合夹具专注、会话、默认队列、分页成功；队列搜索、统计、回顾明确拒绝，未生成不完整结果。不可将拒绝耗时当作成功性能。
- 不放宽原有安全上限；5万GC后堆差为负，内存测量不确定，需独立进程/浏览器内存与实际绘制专项，不声称峰值内存改善。逻辑索引字节与逻辑I/O不是物理磁盘占用。回顾完整任务扫描和队列/统计容量是下一批重点。生产入口测试补充单次可见就绪时间观测，不设置波动敏感的耗时门槛。未修改业务数据层、依赖、构建配置或同步协议。
- 保留并行开发修改，未提交、推送、发布；本轮以基准脚本和测试为主，未重跑所有单元/规模/PG/原生/真实云。下一批以综合容量发现为入口，先累计审查高风险查询及边界，再决定可安全优化的范围。

## R5.6 容量治理 · 专注候选双索引（2026-12-11）

- 累计审查确认待办浏览分区与紧凑统计事实共享list/rank/id后缀。两者就绪时搜索只枚举待办分区、点查紧凑事实，再读取可能影响匹配/积压的完整实体验证等待暂缓；不增加索引、协议或提高100000项预算。独立就绪检查、事实身份及计划日期一致性、缺失拒绝、原回退、跨页版本和取消围栏保留。
- SQLite专项验证四种索引就绪组合、候选排序、精确计数、等待/暂缓、权威修改与回滚、Unicode、跨页写入失效、缺失统计事实拒绝。十万混合夹具搜索从安全拒绝变为成功；扫描返回行100599→20201，逻辑读取39897907→17135265字节，完整实体5249次不变；成功中位数521.34ms。成功队列与独立夹具计算核对匹配、积压及前100项次序。无索引回退、统计、回顾仍明确拒绝；不以拒绝耗时计算加速比。完整实测与复现命令见performance-baseline.md。
- 常规567/567、本地及规模234/234、类型、领域边界、Web构建、Diff检查通过；真实IndexedDB连续会话/队列Chromium/WebKit × 1440/390四组合通过。未独立运行全部浏览器、PG、原生、真实云或纯待办十万且另有专注记录的超预算场景。主分块923.19kB。基准与其他本地测试部分并行，耗时仅描述性。保留其他并行修改，未提交、推送或发布。下一批优先统计范围与回顾容量，在保持完整精确统计前提下设计有界派生聚合；不直接抬高安全上限。

## R5.6 统计清单查询范围与容量恢复（2026-12-11）

- 统计接口新增可选清单范围（默认全工作区），利用既有统计任务键和活动任务键的清单前缀，只读取选定清单任务；关联专注、预测事实及冻结估时按当前归属筛选，保留跨364天的合格预测会话、历史积分、全局习惯趋势和权威钱包。校验清单身份与查询版本，索引未就绪走相同范围的实体回退；保留原100000事实/24MiB预算，不新增索引、实体或协议。
- V3统计清单选择移到结果区域之外，真实触发查询；返回值携带范围，切换期间旧范围明确标记且inert，版本/日期/范围/重试隔离，保留页签与日期，超预算时仍可选择清单恢复。原版前端清单筛选不变。
- 新增SQLite差分验证：完整结果按清单筛选与作用域查询的活动、效率、积分、预测一致；保留旧历史专注、全局习惯及余额、清单变更后归属、旧版本拒绝、取消及索引回退。10万任务/4清单/1万计时的容量测试完整通过：全局安全拒绝，单清单25000任务/2500计时、20000完成、2000预测事实、80000全局余额精确；单次成功观测293.21ms。范围不同不计算加速比。
- 常规567/567、本地/规模236/236、TypeScript、领域边界、UI清单、Web构建、Diff检查通过；统计/回顾四浏览器视口组合、生产入口双引擎通过，验证刷新失败后切换范围恢复、旧结果锁定、页签保留、无溢出。首次空工作区统计读取失败未单独注入浏览器场景；本轮新增范围控件首次类型检查因路径及JSX类型失败，改复用TypedSelect后通过。
- 仍需扫描全部紧凑专注事实再筛选；单清单超大、全局汇总或全局习惯超限仍拒绝，回顾不受清单范围改变；未独立测内存与跨平台、PG、原生、真实云。AuthenticatedHost约923.75kB，静态闭包门槛通过。保留并行修改，未提交、推送或发布。下一批优先回顾任务事实与容量，考虑分离全局汇总与可追溯明细的安全聚合模型。

## R5.6 P0 回顾紧凑任务事实（2026-12-11）

- 独立本地 view-review:task 派生事实保存统计字段、截止与完整计划（锁定、时间块），与权威 active 目录逐页核对身份和完整性；仅对可能产生执行建议及冻结基线关联任务读取完整实体，保留原执行暂缓、重复实例、修订号、基线对照语义。事务内维护、独立就绪、100项增量回填及未就绪全实体回退；不修改同步协议、实体格式或原100000项/24MiB安全预算。
- 450任务/230计时/2打卡夹具：完整实体读取452→152，完整回退684；结果深度一致。新增回填失败恢复、跨页版本变化、取消、缺失事实拒绝测试；常规567/567、本地/规模237/237、TS、领域边界、Web构建及Diff检查通过。未运行PG、原生、真实云或浏览器专项。
- 5万任务综合基准（同轮回退→索引）：回顾中位数885.09→457.90ms，实体读取55301→2501，逻辑读取80319530→29408757字节。新增索引17627362逻辑字节/50000条；单项标题编辑7get/9put/0scan（上一批8put）；主分块926.78kB，原大分块警告仍在。详细见performance-baseline.md。
- 全局回顾仍扫描全部任务事实，十万混合工作区原安全预算未改变，本轮未复测十万全局回顾成功/拒绝；不声称容量问题彻底解决。新增索引增加存储与写入成本，旧代码与新代码并行写同一数据库的兼容性、真实IndexedDB回填及峰值内存未验证；发布前需专门验收。保留累计修改，未提交、推送或发布。下一批优先安全容量与索引生命周期审查。

## R5.6 累计审查与源码检查点（2026-12-11）

- 累计差异按数据查询与容量、视觉规范、工作台交互及回归三组提交：`70e2ec6`（18 文件）、`87a7a73`（19 文件）、`b3dd4bc`（33 文件）。检查点文档独立提交。检查范围包括差异、派生索引事务维护、UI 适配与测试入口；新增文件及新增行常见敏感凭据模式扫描未发现明显异常，新增日志属于测试/基准输出。未修改 V2 独立仓库、历史 worktree 或生产配置。
- 本轮重新执行：TypeScript、领域契约、常规 567/567、本地及规模 237/237、CSS 所有权、UI parity（15 partial）、Git diff --check 均通过。CSS 40 文件，完全重复规则组 0，冲突值候选组 53。保留 Node 弃用警告。未重新执行浏览器矩阵、生产构建、PG、原生及真实云验证；不视为发布验收。
- main 的 Pages 工作流会在 push 时自动部署；本检查点提交统一使用 `[skip ci]`，不改变工作流、不发布 Release 或 Pages。用户授权仅限本次源码推送。
- 下一批优先验证旧工作区索引回填与多标签页版本共存、真实 IndexedDB 容量/内存边界，再推进全局统计与回顾的可追溯聚合及剩余 UI 等价性。

## R5.7 P0 索引生命周期与旧写入兼容（2026-12-11）

- 新增每个活动镜像的派生索引版本戳，统计、回顾、任务专注、会话索引只在戳与权威 viewVersion 相同且原就绪标记存在时使用；旧写入推进版本但不维护戳时立即回退，下一次新写入/维护事务清除就绪与旧游标，分批清理旧键再回填。新写入与戳同事务；快照追加记录维护行数，缺失或落后时发布只信任权威镜像并重建四类索引。未改实体格式、同步协议、数据预算。
- SQLite新增模拟旧写入（真实命令路径、过滤派生写入）、中断重启及旧快照专项；既有回填、取消、缺失事实拒绝及事务失败回归保留。真实 Chromium/WebKit IndexedDB 新增250任务旧工作区首次打开、部分回填、页面刷新续建、旧写入回退及重建、多页查询中另一标签写入、取消、并发独立任务写入与结果对照。旧写入是模拟，不是运行历史完整应用。新增专项纳入 check-all.sh。既有双浏览器多标签UI/协调及快照/分片回归通过。
- 实际运行：常规567/567、本地及规模239/239、浏览器专项4/4（每项双引擎）、类型、领域契约、Diff检查通过。首次完整本地测试有1项快照固定写入数断言失败；核对新增固定元数据 put/remove 后，保留零实体/事实重写断言并重跑通过。正常单项编辑8get/10put/0scan，原7get/9put/0scan；1001实体快照切换4put/2remove，实体/事实重写0。
- 回填仍按打开/同步逐批推进，持续旧写入可能反复失效；仅保护升级客户端，不能保证未升级客户端自身读到正确派生结果。依赖合法旧写入推进 viewVersion；不覆盖任意磁盘损坏、其他旧搜索/浏览/规划索引的跨版本变化或完整历史二进制混用。未跑PG、原生、真实云、全量浏览器矩阵、生产构建及十万级真实IndexedDB内存。下一批优先真实IndexedDB容量与维护调度。仅源码提交推送，使用 [skip ci]，不发布。

## R5.7 P1 真实 IndexedDB 容量与空闲维护（2026-12-11）

- Web/PWA 将索引回填从打开/同步路径移到独立空闲调度：每轮一个现有有界批次，40ms让步，输入后350ms安静窗口，应用操作忙碌/隐藏页面跳过，支持requestIdleCallback且无强制超时，其他浏览器用延迟调度。按索引轮转；非排队式Web Locks按owner/workspace/device/generation互斥，释放后可由其他标签接续。就绪变化经BroadcastChannel通知，接收端重读持久状态；不改变权威版本、实体或协议。关闭取消等待并等待已开始批次，原生端保留原维护行为。
- 新增真实Chromium三档容量基准：1万/5万/10万两类事实清理+回填累计2.70/13.82/28.55秒，最终逻辑事实6.32/31.68/63.38MB；origin估算占用重建后67.76/338.43/676.70MB。JS堆采样最高120.46/41.91/70.04MB，非进程峰值。20项分页采样最大2ms，编辑最大2.6ms；单批最大286.5ms，不承诺零阻塞。10万全局报告仍安全拒绝。方法、边界及数据见performance-baseline.md。
- 实际验证：常规567/567、本地与规模239/239、真实浏览器3/3（Chromium/WebKit），类型、领域契约、Diff、Web生产构建通过。新增多标签持锁跳过/无排队、释放后接续、关闭后完成及就绪通知断言；首次测试探针与window.status冲突及异步等待判断错误，修正测试后通过。AuthenticatedHost 930.99kB，既有分块警告保留。
- 未验证十万规模正式空闲调度完整墙钟耗时、跨标签前台输入的全局优先级、WebKit大规模容量、进程内存峰值、长期物理磁盘回收、PG/原生/真实云或全量浏览器矩阵。持续忙碌/隐藏页面可能延迟维护；已开始的IDB事务不能立即取消。下一批优先降低长尾及维护存储增长，推进全局统计/回顾有界聚合。仅源码推送，不发布。

## R5.7 P2 自适应批次与跨标签前台优先（2026-12-11）

- 七类索引维护支持可校验批次参数（16–200），Web每类独立控制器初始64，连续8批低于12ms增加8，超过35ms立即乘性缩减至约20ms目标，中间区间保持；原生和直接调用默认批次保持原值。清理及回填复用原事务、持久游标，不改同步协议或安全预算。
- Web前台共享锁、维护非排队排他锁，按workspace/device/generation隔离；输入和前台操作经BroadcastChannel通知350ms让步。内部维护及部分状态轮询不广播。已经开始的事务不能抢占；部分轮询仍可能竞争IDB。双引擎验证另一标签持前台锁时清理/回填不推进、前台读写完成、无排队维护、连续输入延期、释放后恢复和关闭接续。
- 真实Chromium固定/自适应三档对照及第二轮重建见performance-baseline.md。10万固定P99 15.1ms/最大287.8ms/28.85s，自适应19.7ms/282.7ms/27.94s，再次22.7ms/186.1ms/28.90s；P99绝对目标达到但固定基线亦达到，自适应未改善P95/P99，最大值改善不稳定。第二轮估算占用基本持平，不能证明长期无泄漏。仍未测真实空闲调度墙钟、WebKit规模、进程内存/物理磁盘回收。
- 实际验证常规567/567、本地及规模240/240、浏览器3/3（双引擎）、类型、领域契约、Diff通过。未重新运行生产构建、PG、原生、真实云或全量浏览器矩阵。下一批优先分离事务排队/执行/提交与GC长尾、长期重复重建及正式调度基准。仅源码推送，不发布。

## R5.7 P3-A 连续重建存储检查点（2026-12-11）

- 接续原十万级同库实验，十轮全部完成且每轮200000条事实、63377790逻辑字节；估算占用初始545771520，首次676294656，第十轮676651008字节，首次台阶增长后近似平台，第1至10轮变化+356352字节。逐轮数据、方法和边界见performance-baseline.md。非物理回收证明。
- 增加可选IDB分段/请求级诊断及基准多轮JSONL同步落盘，默认关闭诊断；双引擎验证观察器异常不影响事务结果及失败回滚。250任务两轮落盘烟测通过。本批按用户限定不展开前台等待与请求级长尾分析，留待P3-B。
- 实际验证：typecheck、contracts、Diff、常规567/567、本地及规模240/240、浏览器专项4/4（Chromium/WebKit）通过。未跑生产构建、PG、原生、真实云及全量浏览器矩阵。仅源码推送，skip ci，不发布。

## R5.7 P3-B 前台等待与请求级长尾归因（2026-12-11）

- 复用已落盘两轮十万级请求诊断（5476事务、111个实际维护锁重叠探针）及十轮分段诊断（26907事务）。前台等待P50/P95/P99/max=10.7/15.3/18.3/21.4ms；完整业务响应12.3/18.2/21.7/22.9ms。查询83、编辑28；未命中最慢维护批。
- 请求级3/5476>=200ms（0.0548%），最严重413.9ms中单put347.6ms、put累计381.2ms、JS剩余3.8ms；十轮粗分段6/26907（0.0223%）。直接瓶颈为IDB写请求响应而非业务JS、首响应或最终提交回调；底层GC/磁盘/压缩未独立证实。批次与事务时长Pearson r=0.245/0.277，较大批次有更多异常但104条也出现399.9ms，非因果。暂时接受低频尾延迟，不盲目缩批或降低耐久性；观测最大维护批414.2ms，非保证上限，极端前台可能等待约0.4秒再执行自身操作。详见performance-baseline.md。
- 实际验证typecheck、contracts、常规567/567、本地及规模240/240、浏览器专项4/4（Chromium/WebKit）及Diff通过。仅文档归因收口，无生产算法变更，诊断默认关闭。未跑生产构建、PG、原生、真实云、全量浏览器矩阵。下一批建议R5.7最终真实空闲调度墙钟及收口审查，再进入R5.8有界聚合；更深引擎trace作为性能SLO专项。仅源码推送，不发布。

## R5.7 最终验收（完成，2026-12-11）

- P0–P3及最终验收收口：兼容版本围栏、增量回填/中断恢复、跨标签协调、前台优先、自适应批次、可选诊断、十万级三档基准/十轮存储、请求级归因、正式调度墙钟均已记录。累计审查范围为0156927至487962e及最终修复；统一会话多前缀清理预算、分离非空末批清理与回填、单调安静时钟、冻结状态忙碌判断，新增回归。
- 正式十万任务Web会话：373.3778s全7类就绪，200000事实，最终编辑事实一致；打开3.7ms，185次查询P99/max 11.7/16.8ms，47次编辑P99/max 3/3ms。对比历史直跑28.55s，约13.08倍。墙钟构成估算及不可分解残差见performance-baseline.md，暂保留40ms让步/350ms安静窗口，作为低频后台修复权衡，非交互就绪SLO。未对照复测更短让步。
- 最终修复后上一轮已实际运行typecheck、contracts、常规567/567、本地及规模241/241、浏览器专项4/4（Chromium/WebKit）、生产构建、Diff，均通过；本轮仅文档收口及复查Diff，不重复运行全量。主业务分块932.12kB（gzip288.05kB），构建警告保留。
- 遗留风险：低频单条IDB请求长尾（观测最大维护批414.2ms，非硬上限，底层GC/磁盘/压缩未证实）；正式调度十万级约6分钟且持续活动/隐藏可能饥饿；十轮近似存储平台非物理回收或无限期无泄漏证明；旧客户端自身及非四类索引的跨版本变化不在保护范围，完整历史二进制混用未验证；原生端维护仍旧路径；WebKit十万级、真实PG/云、原生及全量浏览器矩阵未验收；全局统计和回顾仍有十万级安全预算拒绝。下一阶段R5.8优先有界聚合与可追溯的增量统计、回顾分区及版本一致性，保留现有安全限制，避免全量读取。仅源码推送，不发布。

## R5.8 第一批 · 全局有界聚合概览（完成，2026-12-11）

- 设计见 `docs/r5.8-bounded-aggregation.md`。新增事务内全局任务计数和自然月日槽（完成数、有效专注次数/毫秒），独立 schema/zone/viewVersion 围栏防 R5.7 旧写者，复用既有派生围栏及后台自适应维护。清理与回填分批、持久断点、游标两侧增删改不重不漏；候选镜像发布后独立回填。364日固定点读最多13个月；余额来自权威钱包。
- 统计页完整路径保留，十万活跃任务直接采用就绪聚合，其他原预算拒绝时降级；未就绪/失效明确提示，保留原安全拒绝及单清单路径，就绪变化自动刷新，未知指标不显示为零。保留原完整统计的筛选和失败恢复。四项本地对账覆盖增删改、迁移、回滚、旧写者、断点、UTC/纽约/东京、自然月/DST及候选镜像；双浏览器真实IDB旧写者与重建、后台调度及UI降级恢复通过。
- 十万任务/一万专注的SQLite合成实验：旧全局拒绝552.018ms/32422056B，新概览成功0.546ms/475B、19点读6命中0扫描；完整套件复测0.567ms/485B。详见 `docs/performance-baseline.md`，非物理I/O或等价加速比。普通标题编辑9get/11put/0scan，独立围栏恰好1get/1put，原非聚合预算不变。
- 最终实际验证：typecheck、contracts、常规567/567、本地及规模245/245、浏览器专项5/5（Chromium/WebKit，分析UI含1440/390）、生产构建、Diff全部通过。主业务分块937.27kB（gzip289.88kB），既有大分块警告保留。仅源码推送[skip ci]，不发布，不访问真实Supabase或独立V2。
- 剩余优先级：1. 清单×日聚合与任务关联专注迁移；2. 计划效率、积分及习惯分区聚合；3. 日期钻取有界分页与预测证据分区；4. 回顾摘要、冲突、行动预览与分页明细。十万级完整统计/回顾仍有原预算拒绝；旧库聚合就绪墙钟、长期写放大、十万级真实IDB、完整旧二进制混用、原生/PG/真实云及全量浏览器矩阵未验收。

## R5.8 P1 · 清单聚合与关联专注迁移（完成，2026-12-11）

- 清单×自然月固定日槽与任务×月专注小计；独立 P1 版本围栏防 R5.7/P0 写者，复用派生维护调度。任务迁移仅写持久队列，逐批重分配月份，无前台历史扫描；中途查询不可用，完成后恢复，P0 不受影响。清单概览优先有界查询，复杂统计按需走原完整路径；缺失指标不作零，失效/迁移/回填有明确提示。普通清单删除恢复无现行协议，不扩展同步协议。
- 100000任务/10000专注、13个月的两个 SQLite 合成夹具：四清单各25k查询0.465–0.612ms/6085B；单清单100k查询0.429ms/7179B（原路径安全拒绝）。均20点读/19命中/0扫描返回，364日逐项断言通过；直跑回填约4.6秒，非正式调度墙钟。详见 performance-baseline.md。
- 最终验收：本地及规模 252/252，浏览器专项 5/5（Chromium/WebKit，清单降级恢复覆盖1440/390），生产构建、Diff通过；上一轮 typecheck、contracts、npm test 567/567通过，本轮仅修订旧格式迁移测试夹具，先完成派生维护再作原样逐字节比较，未改变生产代码与断言。原100000条/24MiB预算不变。
- 剩余：P2 计划效率/积分/习惯分区聚合；P3 日期钻取有界分页/预测证据分区；P4 回顾报告摘要、冲突、行动预览和分页明细。完整统计/回顾仍可能安全拒绝。
- 风险：迁移期所有清单保守失效，高频迁移可能延长不可用期；真实 IndexedDB 十万级回填墙钟、长期写放大、完整历史二进制混用、原生/PG/真实云及全量浏览器矩阵未验。仅源码推送 [skip ci]，不发布，不触及 V2/真实 Supabase。

## R5.8 P2 · 计划效率、积分与习惯分区聚合（完成，2026-12-11）

- 已完成批次11：P2 事务内分区增量聚合、独立版本/时区围栏、分批回填与重启恢复，复用现有维护调度；计划效率、积分累计及每日趋势、习惯达标与趋势接入统计页。未知结果不作零，允许安全的原完整路径降级，维护就绪后自动刷新。积分明细及清单积分分布仍依赖完整路径。
- 五项独立对账覆盖任务增删改、迟延完成、正负积分/历史累计、打卡撤销/目标变更、回填期间写入/旧客户端失效、UTC/纽约/东京及自然月边界。555 限制只针对 180 天趋势中的已配置周期习惯，超限趋势不可用而达标计数仍有效；习惯读取超预算独立降级。
- 100000任务/500习惯/90000打卡 SQLite 合成规模实验：原专项全局 P2 93.879ms/917509B；最终复测 96.306ms/917519B，效率与积分共享 0.677ms/98 点读，习惯 91.504ms/892750B（500 实体+3500 月桶+504 目录行）。原完整统计仍安全拒绝。详见 performance-baseline.md。
- 修复收口首轮发现的两项问题：共享展示组件归并至已允许的 StatsView，不放宽架构契约；旧格式迁移夹具先完成 P2 派生维护再执行原逐字节对比，未修改断言。修复后完整脚本退出0：typecheck、contracts、常规567/567、本地及规模258/258、浏览器专项5/5（Chromium/WebKit，P2降级恢复覆盖1440/390）、生产构建及Diff全部通过。主业务分块948.94kB（gzip293.37kB），保留原大分块警告。
- 剩余：P3 日期钻取有界分页/预测证据分区；P4 回顾报告摘要、冲突、行动预览和分页明细。完整统计/回顾仍可能安全拒绝；不改变原100000条/24MiB预算。
- 风险：清单迁移期保守失效；P2 真实 IndexedDB 十万级回填墙钟、长期写放大/完整历史二进制混用、真实大规模浏览器内存、原生/PG/真实云及全量浏览器矩阵未验。仅源码推送 [skip ci]，不发布，不触及 V2 或真实 Supabase。

## R5.8 P3 · 日期钻取与预测证据分区（完成，2026-12-11）

- P3 已收口：独立版本/时区围栏、按日及清单的有界钻取、持久任务证据队列和180日预测分区。分页总量复用P0/P1，游标随版本变化显式失效并可重新加载首页；预测保留精确分位数、中位数、时间顺序回测及冻结估时，不截断样本。未就绪、迁移、超预算显式降级，正常恢复自动刷新。五项独立本地对账覆盖页边界、排序、冻结证据、重叠/迟结束专注、迁移及回填交错、旧写者、事务失败、时区和密集拒绝。
- 十万任务/43400专注 SQLite 合成实验最终复测：任务/专注单页50项1.277–1.761ms、扫描51行、40458–56165B；稀疏5000证据48.584ms/1478782B，密集清单102.754ms、全局116.393ms均正确安全拒绝；2400历史专注迁移前台2.255ms/1扫描行，后台106.264ms/39批、单批最多66扫描行。P3直跑回填22.429s/41732调用，不等同正式调度墙钟。详见 performance-baseline.md，原100000条/24MiB预算未放宽。
- 最终复验脚本 `/tmp/todo-r58-p3-close.sh` 退出0：typecheck、contracts、常规567/567、本地及规模264/264、浏览器专项6/6（Chromium/WebKit，P3游标失效与降级恢复含1440/390）、生产构建、Diff全部通过，共837项测试。旧格式迁移夹具先完成P3派生维护再取快照，原逐字节断言不变。主业务分块959.35kB（gzip296.25kB），既有大分块警告保留。新增P3浏览器专项纳入check-all。仅源码推送[skip ci]，不发布，不操作独立V2或真实Supabase。
- 剩余：P4 回顾报告摘要、冲突区间、行动预览及分页明细；积分明细、清单分布仍依赖完整统计，完整回顾仍可能安全拒绝。
- 风险：队列非空时P3保守失效；41732次维护调用可能显著拉长正式空闲调度就绪时间，建议P4后统一测量真实十万级IndexedDB并研究共享批次预算的多短队列维护。密集证据真实浏览器内存与长尾、长期写放大、完整旧二进制混用、原生/PG/真实云及全量浏览器矩阵未验。

## R5.8 P4 · 回顾报告分区与 R5.8 收口（完成，2026-12-11）

- P4 完成：回顾默认使用分区摘要、独立冲突检测、行动候选及六类分页；复用P0/P2日槽与P3钻取/历史专注，补充计划分钟、积压、精确截止分母分子。估时偏差保持原口径（重叠有效绑定专注累计、完成瞬间前结束、不截断历史），与P3预测独立。版本/时区围栏、旧写者失效、回填交错及降级恢复均通过专项。行动最多20项原子安排，游标失效显式回首页；完整报告按需读取。
- 十万级最终复测：100000任务/30000有计划/1000完成/1000专注/3500冲突任务。完整分区摘要67.561ms/1941071B，核心指标0.151ms/1846B，冲突6.704ms/706800B；各50项首页及次页扫描51行。108500密集区间明确预算拒绝，其他分区仍精确。P4直跑回填3.788s/507次，不是正式调度墙钟。详见 performance-baseline.md。
- 最终验收脚本 `/tmp/todo-r58-p4-close.sh` 退出0：typecheck、contracts、常规567/567、本地及规模270/270、浏览器专项8/8（Chromium/WebKit，P3/P4及计划基线含1440/390）、生产构建、Diff全部通过，共845项测试。新增P4专项纳入check-all；旧格式迁移快照先完成P4回填；前台操作成本单独计入新增P4兼容状态读取，原非聚合预算未放宽；计划基线测试适配显式完整报告入口，冻结/历史/导出断言保留。既有大分块警告（971.93kB/gzip300.15kB）保留。
- R5.8 P0–P4 在上述验收范围内全部收口。完整统计的积分明细/清单分布及完整回顾的冻结基线、习惯关联、清单时间分配、Markdown/打印/快照仍可能安全拒绝；冲突和估时偏差在密集形态独立降级，不能视为零或伪造完整结果。
- 遗留风险：清单迁移期保守失效；P3 41732次短队列维护可能显著拉长真实空闲就绪时间；真实十万级IndexedDB（尤其WebKit）墙钟、尾延迟/内存、长期写放大、完整历史二进制混用、原生/PG/真实云及check-all其余浏览器矩阵未验证。下一阶段优先真实IDB维护调度测量及共享批次预算的多短队列治理，再优化剩余完整路径和分块。仅源码推送[skip ci]，不发布，不操作V2或真实Supabase。

## R5.9 · 维护调度优化（实现及回归收口，十万级容量验收待完成，2026-12-11）

- P3 多短队列共享自适应记录预算16–200，单事务最多32队列，20ms软边界仅停止领取下一个队列；版本围栏、长队列分页、事务回滚和原安全预算不变。就绪状态在同一只读镜像内复用meta/derivedVersion。重建连续两轮未就绪才从40ms切至16ms，全部就绪立即恢复40ms基础节奏（空闲轮询2000ms）；350ms安静窗口、独占锁、退避及自适应控制不变。
- 十万任务/43400专注SQLite最终复测：P3直跑2013次（旧41732次，减少95.18%），16.641s；2400历史迁移39批/109.538ms，最慢11.184ms，单批最多65扫描行（含前瞻），对账通过。真实Chromium小规模：合批100任务P3 45→6次、全部就绪5.015→2.504s；分级1000任务21.120→10.871s，查询最大11→12ms、编辑最大3.3→3.3ms。非十万级墙钟上界。
- 本轮分段最终验收全部退出0：typecheck、contracts、常规567/567、本地及规模274/274、双浏览器六套专项7/7（索引生命周期、跨标签、分析、P3/P4、计划基线）、生产构建、diff。合计848项测试，日志 /tmp/todo-r59-close-status.log 及各分段日志。主业务分块972.16kB/gzip300.33kB，既有大分块警告。
- 原版十万级Chromium实验未主动终止，但自行退出1（QuotaExceededError）：846.819s、12079次调用、6/12首次就绪，P3尚未进入队列阶段；没有complete记录。原始423条JSONL及日志保留。完整墙钟、配额原因及优化后十万级对照尚未完成；优先诊断隔离origin容量、写放大及失败恢复，再复测；不放宽安全预算。详见 performance-baseline.md。
- 本次仅源码提交推送[skip ci]，不发布，不操作V2或真实Supabase。未验证全量浏览器矩阵、原生、PG、真实云、长期写放大、历史二进制混用及WebKit十万级容量。

## R5.10 · R5.9 配额最小防护（实现及回归收口，2026-12-11）

- 原十万级异常定位Review维护写事务（1138调用/1137成功写事务），失败时quota/usage及具体请求未记录，根因未定。系统临时目录所在卷失败后约39GiB可用，本次40GiB；项目外置卷229GiB。新隔离临时/持久profile均报告10GiB配额，不能反推历史配额。万级实测86.27→163.70MB（+89.75%），完整逐族逻辑容量与恢复方案见 storage-quota-recovery.md。
- 配额异常专用10/20/40/80/160/300秒退避，前台唤醒不绕过；同工作区已接收消息的标签同步延长期限，全就绪清零；普通错误1000ms策略不变。仅内存态，重载/新标签/漏消息不保证继承。未实现容量预检、提示、分族降级或空间回收治理，不声称十万级容量问题解决。
- 回归：typecheck、contracts、567/567常规、276/276本地及规模（含新增退避2项）均退出0。首次浏览器6/7，WebKit 390计划基线入口超时；原代码单独复测四组合通过。分区与完整报告共用review-metrics，旧测试未确认模式转换及版本就绪；维护发布可触发工作区刷新，具体失败瞬间无trace，不能断言唯一因果。仅修计划基线测试：等待真实12类就绪，切换后等待返回分区回顾与已启用Markdown导出，不增加超时；冻结、历史、导出断言不变。修后单测1/1及完整双浏览器专项7/7、生产构建、diff均退出0，合计850项（专项不重复计）。生产代码自上轮通过后未变，复用上轮前三类及本地规模结果。构建既有大分块警告973.10kB/gzip300.64kB。
- 日志 /tmp/todo-r510-close-status.log、/tmp/todo-r510-plan-retry.log、/tmp/todo-r510-plan-fixed.log、/tmp/todo-r510-final-{browser,build,diff}.log。仅源码推送[skip ci]，未发布；下一批优先验证独立profile容量轨迹及失败恢复，再推进预检和用户提示、分族降级。十万级完整IDB、全浏览器矩阵、真实云/PG/原生仍未验。

## R5.11–R5.12 · R5.9 容量保护收口（实现与回归完成，2026-12-11）

- Web容量预检30秒节流，80%保护、90%严重保护，两次低于75%/85%采样恢复；维护QuotaExceededError及有效同工作区peer退避直接进入critical，不依赖estimate比例，异常前在途采样不计入恢复。原10–300秒指数退避保留；高级聚合、统计、回顾延期，保留基础search/browse/planning/taskFocus/session；不改变权威实体/outbox前台写授权或失败路径，不清理数据。UI复用容量提示；状态内存态，重载/漏消息不保证继承，无有效估算时保护保留。
- 配额定论：同机同系统卷同loopback origin Chromium 159隔离探测，临时上下文成功880MiB后下一16MiB事务QuotaExceededError（报告usage 923750400 B/quota 11661168640 B=7.92%，磁盘剩约40GiB）；独立持久profile成功14GiB后安全停止，无异常，实际容量仅下界。强证据支持历史两次十万级失败为实验上下文限制，不能据此排除产品长期写放大及其他容量问题。详见storage-quota-recovery.md；两份可复用实验脚本一并纳入。
- 分段回归 /tmp/todo-r512-close-status.log 全部退出0（04:23:17–04:27:56）：typecheck、contracts、常规567/567、本地及规模281/281（新增容量保护5项）、Chromium/WebKit六套专项7/7、生产构建、diff。共855项测试，专项不重复计；主业务分块975.50kB/gzip301.60kB，既有大分块警告。未跑全浏览器矩阵、原生、PG、真实云。
- 十万级独立持久profile优化版复验已启动（/tmp/todo-r512-persistent-full.jsonl、.log），143400条合成记录播种完成。04:27:58附近快照：维护185.533秒、5233次调用、1/12首次就绪、0错误、usage 123117225 B、quota 10860535465 B。实验未终止，完整墙钟与旧版同环境对照仍待收集；并行回归有资源竞争，不视为无干扰性能基准。仅源码提交推送[skip ci]，不发布，不操作V2、真实Supabase或用户Chrome配置。

## R5.9 正式收口 · 分块治理与既有交互缺陷（2026-12-11）

- 十万级独立持久 Chromium 优化版12/12索引就绪，731.02秒、19034次调用、194.37MiB、零异常、退出0；并行回归有资源竞争，旧版同环境完整对照待补，不推断性能倍率。
- 详情按需分块、独立storage块、纯查询与编辑组件解耦；主分块975.498→373.216kB/gzip301.603→121.559kB，最大410.264kB，全量JS3856.822→3865.798kB（+0.233%），无大分块警告，生产入口原预算保持，详情失败可关闭继续列表，离线可打开。见performance-baseline.md。
- 既有触摸缺陷：派生就绪与权威变更通知分离，轻量刷新不禁用行/取消手势，版本不一致或读取失败回退权威围栏；双浏览器在途注入通过。既有目标重复：同级GoalPanel与ProjectGoals日期key冲突，按职责隔离key，首次/重入唯一性及编辑流程通过。两项均在97150e4独立worktree复现，非分块引入。
- 最终验收 /tmp/todo-r515-close-status.log 全部退出0：typecheck/contracts、567常规、272本地重跑+9规模复用、12扩展浏览器+1生产入口，共861项；构建、diff通过。规模复用依据：通知与UI修复不改存储/仓库/索引算法。未跑全浏览器矩阵、真实云/PG/原生；仅源码推送[skip ci]，不发布。


## R6.0 UI/UX 审计收口（2026-12-11）

- 8/8审计项完成：任务行标题/完成热区、日历密集点选、折叠入口、日期标签、看板状态、回顾披露、目标空状态。详情及证据见 ui-audit-r6.md。
- R6-03新增独立日期日程列表，当前图层/批次过滤、44px操作热区、保留原直接点选及拖拽。双浏览器双尺寸浅深色月/周16/16、列表240/240、网格中心48/48、独立空白16/16；基线密集网格21/30。规划拖拽68条成功标记、日历投影与调整时长单项、TS、diff通过。WebKit密集网格边缘仍可能调整命中，列表为消歧路径；未测真机。
- 仅源码提交推送[skip ci]，不发布；未重跑861项全量基线，不操作V2、真实Supabase、原生或PG。


## R6.0 全量 Web 回归基线（2026-12-11）

- 基于 76df1c1 实际分段复跑：常规单元567/567、本地272/272、规模9/9（183.35秒）、日期标签2/2、全部浏览器及演示基础设施32个文件33/33（含 multitab 2项），合计883/883，最终无失败、取消或跳过。日历补跑16/16场景；ui-polish-r6 1/1（33.57秒，退出0）；typecheck、contracts、UI迁移清单复验、生产构建（2.80秒，退出0）、git diff --check均通过。生产最大JS分块 PlanningWorkspace 412.27kB/gzip122.41kB。
- 初跑脚本退出1的两项已分别修复并复验退出0：R5.9抽离TaskEditor后迁移清单未登记，修正真实适配器与文件清单，仍为15项partial，不放宽门禁；演示总JS预算3700000字节，R5.9对照3752177字节，R6初跑3757060字节，新增锁定开发依赖Terser 5.51.4，仅对隔离演示JS作保守二次压缩（不变更生产构建或预算），实测本地3576099字节、托管3572280字节（均78个JS文件），本地减少4.82%。双浏览器本地/托管4/4通过，初始加载本地1340037/gzip445328字节、托管1306957/gzip433876字节，既有初始预算保持。
- 日志 /tmp/todo-r6-full/（status.log、script.exit、各段.log/.exit、parity-recheck及demo-build-ui-recheck、calendar-touch-r6补跑）。保留原始失败记录，不将原脚本退出1改写为0；按最终分段复验汇总通过。修复仅清单和演示构建开发依赖，无产品数据层改动；此前已通过段结果有效。未跑PG/原生/真实云/真机；仅源码推送[skip ci]，不发布，不操作V2或真实Supabase。

## R7-04 · 完整备份恢复基础（阶段02检查点，2026-12-11）

- 设计提交4ad76f3；25种实体kind、23个逻辑记录族及偏好/附件元数据注册表，独立NDJSON增量哈希编解码、单记录流式导出与校验。新增4/4、R7-01复验5/5、TS/契约通过。万级SQLite双镜像20,000任务逐条对账，20,003条记录/13,956,008B/1,610ms；heap采样增量25,705,664B。详见r7-backup-recovery-design.md §7。
- 当前仅逻辑元数据基础档，不开放产品入口、不宣称完整备份或REC缺陷关闭；附件二进制、跨存储捕获fence、浏览器流式交付、全域关联验证及独立恢复根仍待实施。下一批先完成这些导出门禁，再推进阶段03原子恢复；不操作V2/真实Supabase、不发布。

## R7-04 · 阶段02导出安全门禁（隔离原型验收，2026-12-11）

- full-local-v1附件二进制256KiB分块，跨存储owner/workspace会话围栏，持久候选全实体/证据/目标/引用校验，Chromium OPFS真实下载/解析；双引擎各2附件逐个hash、2类并发拒绝、4类异常拒绝，25种实体完整档66记录、重算hash语义错误11/11拒绝。Chromium 13.09MiB大档1507ms导出/1107ms解析；WebKit小档有界Blob、大档明确拒绝，未通过大档流式交付。
- 883/883历史基线重跑、R7专项12/12，共895项；受影响路径补跑及TS/契约/构建通过。详见r7-backup-recovery-design.md §8及/tmp/todo-r704-gates/。可进入隔离阶段03原子根/新空间原型，正式开放仍受WebKit大档、十万级full-local、历史/偏好语义和旧客户端隔离门禁；不声称REC已关闭。不操作V2、真实Supabase或发行。

## R7-04 · 阶段03独立工作区恢复（隔离只读原型验收，2026-12-11）

- full-local-v1流式解析、有界批写独立代际，26段源证据完整读回重编码对账，以可见镜像建立本机离线基线；12族派生索引重建后seal，独立catalog单事务CAS发布。原空间及既有恢复根不变；新队列0、无transport，假transport同步泵push=0。保留原证据、版本、关系、附件、目标及设置；不开产品入口，不开放覆盖/合并。
- 25种实体/66源记录逐项相等；8类故障含真实事务回滚、损坏/关联拒绝、模拟配额、根发布前/中/后异常及迟到写者围栏；Chromium/WebKit真实IDB另10/10场景通过，失败残留可幂等清理。万级SQLite：10000任务+1清单，20003源记录，7623ms发布，12/12就绪；heap 17.26→97.14MB，逻辑43.64MB、SQLite磁盘高水位88.31MB，151852次事务含外部对账。内存目标未达，需后续优化；非真实浏览器万级性能。
- 最终全量900/900（895基线+5新增），typecheck/contracts/parity/build/diff退出0；relative-reminder-ui初跑超时后四组合补跑通过，ui-polish-r6两次有并行资源竞争时超时，串行八组合34.11s通过，未放宽断言/超时，保留失败日志。详见r7-backup-recovery-design.md §9，/tmp/todo-r704-restore-final/及/tmp/todo-r704-restore/restore-local-final.log。
- 可进入阶段04隔离冲突决策原型，先落实本机独立新命令原子提交与证据不可变；正式开放仍需内存/事务治理、真实大规模持久IDB及阶段02遗留门禁。不声称R7-04正式产品收口；不操作V2/真实Supabase/PG/原生，不发布，仅源码提交推送[skip ci]。

## R7-04 · 阶段04第一轮（状态与归档门禁，2026-12-11）

- 原始冲突及预测证据保留，独立终态与只增审计，旧证据默认未处理；手动重建须显式确认（本机/合并需后续已确认操作证明），不自动推断或执行决策。状态/审计/viewVersion同事务，注入失败完整回滚。修归档导入与属性恢复的历史冲突阻塞：终态证据不阻塞，未处理/待确认仍拒绝。未改变设备重绑定保护。
- full-local-v2 28段，新增状态/审计，兼容v1；51条完整档，5冲突/5预测/4终态/4事件及1隐式未处理逐条恢复一致，4类重算hash语义错误拒绝，源空间不变、队列0。局部复验292/292（272本地+17 R7本地含新增2+3既有双浏览器），TS/契约/diff退出0；未重跑900全量及构建。详见r7-backup-recovery-design.md §10及/tmp/todo-r704-state-final/。
- 下一轮独立本机决策执行、字段合并、冲突UI、完整回归。仍只读恢复原型，未开放产品入口、不声称阶段04整体或REC缺陷收口。仅源码提交推送[skip ci]，不发布、不操作V2/真实Supabase。

## R7-04 · 阶段04第二轮（隔离决策闭环，2026-12-11）

- 独立恢复根窄决策port：单任务编辑/软删/恢复冲突，采纳本机/远端、标题/备注/优先级/生命周期选择合并、忽略；本机独立eventId及审计，不创建同步操作。状态/审计/双镜像/派生索引同事务，原source:只读。53源记录，6决策/12新记录，6次索引/搜索/统计对账，事务失败整代际逐字节不变、并发CAS 1胜1拒、过期/重复各6拒。保留6条归档含因果后继、1条待发意图，重启证据/状态不变，旧协议6/6拒绝、DB0、重发0。
- 隔离loopback真实IDB UI双浏览器×1440/390四组合24/24决策、差异/依据/状态/重载、无横溢。最终905/905（900原基线+第一轮2+第二轮3）；TS/契约/parity/构建/diff退出0。planning-ui、ui-polish-r6初跑超时，串行复验退出0，保留原失败日志，未放宽测试。见设计文档§11及/tmp/todo-r704-decision/。
- 阶段05隔离方案/原型可开工，正式覆盖/合并前必须补本机decision:二次备份恢复契约、未支持多实体/硬墓碑等冲突类型和既有安全门禁。通用恢复仍只读、无云连接，不发布、不操作V2/真实Supabase/PG/原生，仅源码推送[skip ci]。

## R7-04 · 阶段05第一轮（隔离覆盖/回滚与二次备份，2026-12-11）

- 独立slot active根CAS，覆盖前pin原根并独立流式备份/恢复校验保护副本，候选12族索引ready后才切换；回滚从pin保护复制新根再CAS。最多3份成功覆盖保护，第四次明确拒绝，自动删除0。旧根/保护保留，未发布候选及spool显式清理；崩溃后完整根可读，确认旧worker停止后recoverInterrupted收口才解锁决策写入。
- isolated-local-v1 29段，保留原source+连续本机决策审计与状态，二次55条/2决策、第三次3决策逐字节对账，伪造结果/版本缺失2/2拒绝，独立新身份继续决策、无重发。丰富档覆盖/保护/回滚3节点各25种实体、66条源记录、附件hash/目标/偏好/12族索引一致。
- SQLite故障9/9、Chromium/WebKit真实IDB另8/8，旧/新/保护副本完整可见、源空间不变。最终301/301（272本地+24 R7本地+5 R7浏览器，新增6）；TS/契约/diff退出0。初跑类型推断与既有决策UI异步断言修正后复验通过，日志保留。详见设计§12及/tmp/todo-r705/。
- 下一轮合并导入及905基线+新增全量/构建统一验收。保护仍为同库独立代际、未提供外部灾备/自动死亡检测/正式清理入口，未声称生产覆盖或合并可用。不发布、不动V2/真实Supabase，仅源码提交推送[skip ci]。

## R7-04 · 阶段05第二轮（隔离合并与统一验收，2026-12-11）

- merged-local-v1 32段；源档64KiB分块保全，基于目标/来源工作区及原ID稳定重映射25种实体和内部引用/目标；当前目标逻辑workspaceId、原实体字段/版本不变。内容指纹去重，不切根；同来源变化、映射ID/业务键冲突整批隔离，独立未处理/忽略状态及审计保留，不静默覆盖或部分导入。保留源配置/历史但不执行；不支持嵌套合并输入和逐字段处置冲突来源。
- 25种/25导入+7原实体=32；双镜像、ID独立SHA复算、关联、目标、附件、索引12/12、原源36870B、二次档60条、覆盖保护/回滚一致；重复2/2跳过、映射碰撞及运行专注唯一键冲突隔离、冲突审计再次恢复一致。SQLite故障8/8、双浏览器真实IDB12/12；原源不变，重发0。
- 统一917/917（905+阶段05两轮各6）；最终typecheck/contracts/parity/build/diff退出0。两项历史UI初跑超时/失败后串行通过，core哈希依赖边界失败修正后567单元全部通过；不放宽测试。证据见设计§13、/tmp/todo-r705-merge/。
- 阶段06可开工进行安全门禁收敛，未授权生产开放。重点：合并/复杂冲突策略、外部灾备/保留清理/容量/恢复围栏、真实大规模IDB及WebKit大档、历史引用/偏好与来源配置、旧客户端/原生/账号身份隔离。未发布、不操作V2/真实Supabase，仅源码提交推送[skip ci]。

## R7-04 · 阶段06第一轮子项：保护快照显式清理（2026-12-11）

- 隔离列表/逐份SHA-256确认清理、持久删除日志、同slot CAS与代际围栏、全记录清理后墓碑对账；保留其他保护及活动根。3份上限不变，第四次拒绝，自动删除0，清理后可再覆盖。
- SQLite六边界中断6/6、清理与回滚双向竞争2/2、迟到读写2/2拒绝；双浏览器真实IDB删除中途关闭标签页2/2恢复，源/活动根不变。专项22/22（18本地+4浏览器），TS/契约/diff退出0，证据见设计§14及/tmp/todo-r706-cleanup/。
- 本子项隔离原型收口，未开放正式UI/入口；显式日志恢复不等于自动死亡检测。下一小轮容量预检，其后恢复围栏自愈及真实万级持久IDB性能；917全量留后续统一验收。未发布、不操作V2/真实Supabase。

## R7-04 · 阶段06子项：容量预检（2026-12-11）

- 隔离Blob容量边界与浏览器备份/检查门禁；附件编码、暂存、索引、保护与spool分项估算，不足拒绝零写入，unknown/实际写入异常保留原子根与源证据。
- 小样本标定倍率备份2.33x/恢复2.11x/覆盖2.50x/合并2.03x，受限容量放行/拒绝/异常兜底各4/4；真实双引擎模拟报告配额拒绝2/2，历史万级SQLite恢复物理峰值参考1.58x。专项30项（本地26、浏览器4，复用未受影响通过结果），最终TS/契约/diff退出0。详见设计§15及/tmp/todo-r706-capacity/。
- 尚无真实浏览器万级物理容量标定或生产入口；后续自动围栏自愈、持久profile万级实测与统一验收。未发布，不动V2/真实Supabase。

## R7-04 · 阶段06子项：恢复围栏自愈（2026-12-11）

- 隔离受管启动入口持独占slot生命周期锁，按任务日志/版本/根/代际/物理标记联合判定；明确未提交回旧根、已提交保留新根、授权清理续做，异常不解除。旧协议与无锁能力仍不自动恢复。
- 本地矩阵31/31、专项14/14；Chromium/WebKit自愈各8/8（真实活跃标签关闭各3/3）、常规合并各3/3；npm test 567/567、浏览器2/2，合计583项，typecheck/contracts/build/diff退出0。证据设计§16及/tmp/todo-r706-heal/。
- 下一轮真实浏览器万级持久profile性能与统一全量验收。未开放生产入口、不发布、不操作V2/真实Supabase。

## R7-04 · 阶段06子项：真实浏览器万级性能（2026-12-11）

- Chromium持久profile 10000任务+1清单：导出44.586s/49.31MiB，恢复27.779s/31.47MiB，合并164.014s/69.64MiB；逐条对账、索引12/12、重发0。验证暂存16条原子批量清理后导出26.722s/49.29MiB，降40.07%。WebKit持久profile全链路34.650/51.175/184.918s，堆接口缺失、estimate异常不作物理容量证据。
- 专项31+5、npm test 567，共603/603，TS/契约/diff及实验退出0；详细热点/存储与复现见performance-baseline.md，日志/tmp/todo-r706-scale/。剩余统一完整验收、真实大档容量峰值与正式开放门禁；下一性能候选spool清理和重复读取，优化后Chromium合并未同口径复测。未发布、不动V2/真实Supabase。

## R7-04 · 阶段06子项：合并性能定向优化（2026-12-11）

- 输入spool原子有界批清理、非重复来源去除冗余暂存语义验证、嵌套源有界批写、投影事务合并与无附件遍历去重，保留独立候选验证和所有发布围栏。Chromium持久profile万级合并164.014→76.581s（−53.31%），事务627007→360389、堆峰值69.64→68.86MiB，逐条10001/10001、索引12/12、重发0、目标不变。
- 新增重哈希关系损坏/持久输入污染拒绝场景；本地32/32、双浏览器5/5、npm test 567/567合计604，typecheck/contracts/build/diff及实验均退出0。基线见performance-baseline.md，日志/tmp/todo-r706-merge-opt/。
- 后续统一完整验收及正式开放门禁；未重跑历史917完整套件及WebKit万级复测，不发布、不操作V2或真实Supabase。

## R7-04 · 阶段06统一验收收口（2026-12-11）

- 当前隔离Web原型统一927/927（历史917+新增10；567单元、272本地、9规模、2日期、33浏览器/演示、39 R7本地、5 R7浏览器），失败/跳过0；规模260.926s，typecheck/contracts/parity/build/diff退出0。原脚本与独立清单核对均0，32历史浏览器/演示文件无遗漏，重复执行不重复计数。证据/tmp/todo-r706-unified/，设计§17。
- 阶段06隔离范围收口，不代表生产备份开放。剩余外部灾备、真实物理容量、十万级完整持久往返、复杂冲突/硬墓碑/历史悬空引用及偏好迁移、生产身份/旧客户端/原生/真实入口；明文与加密范围待决。详见设计§17门禁矩阵。
- 下一批建议R7-02全局捕获一致性（解析/原文/日期确认/清单搜索/IME与幂等），先核查既有实现，不重复建设。未发布、不动V2/真实Supabase/PG/原生。

## R7-02 全局捕获一致性 · 首轮隔离收口（2026-12-11）

- 主列表与快捷录入复用确定性解析、命令意图指纹与预览组件；日期/时段/优先级/积分及原文切换一致，保留清单默认属性与显式标签上下文。清单/标签按100项分页（101项探测续页），搜索当前页并允许续页，目录版本变化要求重新搜索；不新增自由文本清单/标签猜测语法。
- 提交前重新计算意图，跨日或默认提醒变化要求再次确认；组合输入期间阻断提交。两入口保留原请求身份与命令重试，主列表首次提交仍受视图版本围栏。已提交的同身份同命令重试复用既有证据，不重复写入。默认清单缺陷：目录100项含收集箱但DOM data-value为空，忽略无效空值回调后恢复；诊断截图及日志 /tmp/todo-r702/default-chromium-1440.png、diagnostic.log。
- 隔离合成浏览器专项 Chromium/WebKit × 1440/390 四组合均通过：每组5任务/5待同步操作，丢失提交响应后重试身份不变、重复创建0，解析对账、原文、跨日确认、105清单续页、标签、IME均通过。IME为合成组合事件验证，非真机输入法；重试为会话内保障，未验证关闭/重启后草稿恢复或原生全局热键。
- 统一验收 928/928（原927+新增1，四组合不重复计数）：567单元、272本地、9规模（236.135秒）、2日期、33历史浏览器/演示、39 R7本地、5 R7浏览器及1捕获专项；失败/跳过/取消0。typecheck/contracts/parity/build/diff均退出0；静态parity初次因新共享组件未登记失败，补登记后通过，仍0/15完整、15 partial。统一脚本PID 66602退出0，证据 /tmp/todo-r702/（unified.sh、unified.log、final.exit、逐项日志及退出码、parity-initial.log）。
- 本批未触及V2、历史worktree、真实数据/生产Supabase、PG/原生或发布。R7-04 §17正式开放门禁不变；R7-02仅收口上述Web范围。

## R7-03 提醒与重复生命周期 · 首轮隔离收口（2026-12-11）

- 固定浮动与相对提醒统一拒绝 DST 不存在/重复小时，明确时区时间仍保留所选绝对瞬间；任务提醒补发窗口24小时（含边界），习惯/跟进仅当日。调度扫描与投递复核可注入时钟。相对提醒原位编辑依据及0–10080整数分钟，保持ID、启停状态和历史；陈旧视图/规则版本拒绝保存，本地前置版本不符统一 revision-conflict，外部非法协议校验不变。
- 确定性专项3/3（既有1+新增2）；Chromium/WebKit × 1440/390 4/4组合，包含编辑、禁用状态保留、非法分钟数及并发版本变化；统一验收930/930（928+新增2，重复运行和浏览器组合不重复计数）：567单元、274本地、9规模、2日期、34浏览器/演示含R7-02、39 R7本地、5 R7浏览器。失败/跳过/取消0。typecheck/contracts/parity/build/diff退出0；规模238.176秒，PID 68613退出0，总304.80秒。证据 /tmp/todo-r703/。
- 重复规则本轮仅审计，已有固定/复杂月度/排除日期、完成原子推进及历史实例保留；尚需原位绑定普通任务、单次跳过/例外、历史规则快照及真实云自动调度。提醒尚需删除/撤销产品策略、外部通知成功而本地回执失败的原子性、后台休眠/跨设备及真机投递证据。仅首轮隔离范围收口，不宣称整个R7-03生产完成；R7-04 §17门禁不变。

## R7-03 系列操作 · 现有协议范围收口（2026-12-11）

- 手动固定系列新增单次跳过入口，复用 series.edit 的 excludedDays，显示明确确认；只阻止指定日期未来生成，已生成实例不删除，其他日期继续正常生成。归档、自动、完成后重复及超过100排除项不开放该入口。单次编辑沿用 task.patch/edit/schedule，不改变系列或 occurrence 身份；详情区分当前规则及生成版本，历史全文未知明确提示。
- 确定性新增2/2；Chromium/WebKit × 1440/390 系列专项4/4，跳过/后续生成通过真实UI，实例字段编辑隔离经浏览器应用端口及实体对账验证。全量932/932（930+新增2；567单元、276本地、9规模、2日期、34浏览器/演示、39 R7本地、5 R7浏览器）；失败/跳过/取消0，typecheck/contracts/parity/build/diff退出0。规模238.610秒，PID 70702退出0，总305.41秒。证据 /tmp/todo-r703-series/。
- 原位绑定、不可变权威规则快照、自动系列跳过与生成竞争、完成型跳过仍待协议设计实施及权威验证，见 docs/r7-series-lifecycle-design.md。未扩展同步命令、未部署，R7-04 §17及R7-03其他生产门禁不变。

## R7-05 尾项与 R7-06 发布前清单 · 隔离范围收口（2026-12-11）

- 有限撤销：历史弹窗内明确本机保存待同步、版本冲突/历史失效与读取失败重试，加载期间禁用撤销，保留草稿及原命令版本围栏。125任务命令面板跨页点查并打开第125项详情；不宣称列表跳至其所在页。Chromium/WebKit × 1440/390 四组合通过：模拟传输确认真实本机编辑、撤销生成1条待同步操作、重复撤销拒绝且队列仍1。新增浏览器测试1项。
- 统一验收933/933（932+1；567单元、276本地、9规模、2日期、35浏览器/演示、39 R7本地、5 R7浏览器），失败/跳过/取消0；typecheck/contracts/常规parity/build/diff/CSS审计均退出0。规模240.170秒，PID 72877退出0，总309.33秒。证据 /tmp/todo-r705/。
- 发布前检查清单 docs/r7-release-readiness.md 已落盘；严格 --release / --original-ui 均退出1，15 partial 不升级 verified。正式发布 NO-GO：产品范围与完整parity、R7-04 §17 外部灾备/实际物理容量/十万级完整往返/复杂冲突与加密/生产身份、独立真实云与原生/PWA真机均未签核；剩余协议功能、移动详情专注、完整报告预算等明确登记。仅收口现有隔离范围及清单，不执行部署。

## R7 后续 · 系列 epoch3 隔离协议原型（2026-12-11）

- 独立严格 epoch3/protocolVersion2/format6：原位绑定及创建并绑定、规则版本完整快照、未知历史显式标记、事务/请求身份/版本/业务键围栏；旧宿主和旧信封拒绝。生产 epoch2/format5、正式 UI 及云端入口未改。独立归档保留镜像/快照/未知标记及回执，SHA-256 校验与空白隔离恢复；附件仅实体引用/元数据。每族512项及镜像4MiB上限，到限拒绝。仅模拟权威事务和预览，非正式 outbox 或跨设备云同步。
- 专项 SQLite 6/6、真实 IndexedDB Chromium/WebKit 2/2 引擎（1项）。全量940/940（933+7；567单元、276本地、9规模、2日期、36浏览器/演示、39 R7本地、5 R7浏览器、6 epoch3本地）；失败/跳过/取消0，typecheck/contracts/常规parity/build/diff/CSS退出0。PID 6351退出0，319.21秒；规模247.019秒。证据 /tmp/todo-series-epoch3/。
- 详见 docs/r7-series-lifecycle-design.md 追加实施节。正式本地仓库与 UI/outbox、权威 PG/HTTP/RLS、真实跨设备离线冲突、生产升级与原生隔离、正式备份注册表/附件二进制及容量实测仍未实现/验收；R7-04 §17、严格parity及正式发布 NO-GO 不变。

## R7 后续 · 十万任务完整备份往返（2026-12-11）

- 隔离持久Chromium真实IDB/OPFS：100000任务+1清单，200003源记录，139866486B；导出298.327s、恢复290.401s（其中索引重建区间86.620s），实体双镜像100001/100001、全分段200003/200003、源数据不变、12/12索引、重发0。首批持久中断抽样：候选不可见、清理仅aborted墓碑、既有发布根保持。PID8196退出0，总717.27s；JS堆及origin estimate采样见performance-baseline.md。
- 规模实验1/1、既有相关恢复与容量回归8/8、Typecheck/diff通过；未重跑历史940项全量，仅改基准脚本/夹具及文档，不虚增全量口径。证据 /tmp/todo-r704-100k/。§17任务型十万往返有隔离证据；附件/历史/复杂冲突密集、WebKit十万、外部灾备、真实容量及生产身份仍待验，发布NO-GO不变。

## R7 后续 · 备份口令加密隔离实现（2026-12-11）

- 独立v1外层加密协议，PBKDF2-SHA256 600000次、AES-256-GCM 256KiB分段、随机盐及nonce前缀、认证结束标记与严格EOF；不可导出密钥且无口令/密钥明文持久化路径。明文兼容须明确确认，不自动回退。认证/校验失败未发布候选清理，旧根不变；仅独立恢复，内部备份/同步协议及正式入口不改。
- 新增专项5/5（14类格式/认证负例），既有恢复/容量回归8/8；Chromium/WebKit真实持久万级往返2/2，各10001实体、20003记录、12/12索引、重发0、六类拒绝通过。密文13957599B（+1132B）；导出20.874/55.747s、恢复35.245/52.377s。PID9146退出0，154.42秒；typecheck/contracts/diff通过。历史940/940全量未重跑，本批专项及规模实验分开计数。日志 /tmp/todo-r704-encryption/。
- 详见备份恢复设计§17.3与performance-baseline.md。文件加密不等于数据库静态加密；正式安全审查、口令交互/遗失策略、外部灾备、密集/十万加密往返及生产入口仍待验，发布NO-GO不变。

## R7 后续 · 复杂冲突隔离人工审查（2026-12-11）

- 多实体、硬墓碑、跨清单移动、附件引用四类检测与证据对照；只开放显式保留隔离基线并归档（人工依据必填），不支持复杂形态实质合并/复活/迁移/重绑定，不扩同步命令。隔离审计v2支持重算摘要、版本/身份围栏、事务提交、备份再导出及恢复；v1仍可用。
- 54条源记录、5条冲突、2个历史附件；SQLite新增2/2（5次回滚、竞争1成功1拒绝、5条审计恢复、篡改拒绝），Chromium/WebKit×1440/390 4/4（新增1项，每组5次审查，源/证据/实体镜像不变、12族索引、重发0）。既有相关49/49（本地44、浏览器5），合计52/52，失败/跳过/取消0；typecheck/contracts/build/diff通过。历史940项全量未重跑。日志 /tmp/todo-r704-complex/；详见备份恢复设计§17.4。
- 复杂冲突的保留基线人工归档闭环获隔离证据；实质合并、超限分页、附件冲突身份/历史迁移及生产开放仍待验。发布NO-GO不变。

## R7 后续 · 附件与历史密集备份往返（2026-12-11）

- 新增隔离密集基准，真实持久Chromium/WebKit IDB附件缓存、OPFS，64任务、88附件（40632838B/212块），1060操作身份、1044历史（1016确认+28冲突）、16待发、44预测；4837备份记录、57314638B。两引擎逐项对账通过，恢复双镜像146/146、12族索引、源不变、重发0；每引擎3项故障（中断、缺中间块、缺历史身份）通过，候选不可见、清理幂等、原根不变。
- 双引擎2/2，相关回归10/10，typecheck/contracts/diff通过；导出12.750/10.946s、恢复8.741/6.929s，证据 /tmp/todo-r704-dense/。历史940全量未重跑，本批独立基准不虚增计数。详见性能基线及恢复设计§17.5。未改生产代码及预算；外部灾备/真实容量/十万同时密集及加密密集仍待验，发布NO-GO不变。

## R7 后续 · 加密密集备份与外部灾备本地模拟（2026-12-11）

- 两引擎密集加密往返与独立profile副本恢复：88附件/212块/1044历史/4837记录，密文57319070B（+4432B）；每引擎6主端+4副本拒绝，源合成profile删除后完整恢复、可信SHA-256一致、12族索引、重发0、源及既有根不变。明确口令遗失不可恢复，未持久化口令/密钥，不接生产入口。
- 双引擎2/2（每引擎两次完整恢复），新增专项1+既有13=14/14、typecheck/contracts/diff通过；PID13267退出0，104.13s，日志 /tmp/todo-r704-disaster/。历史940全量未重跑。设计 r7-external-disaster-drill.md、恢复设计§17.6及性能基线已更新。真实异地介质与设备、实际容量/口令取用及独立安全审查、十万同时密集加密及跨引擎恢复仍待验，NO-GO不变。

## R7 后续 · 15项 parity 复核（2026-12-11）

- 15/15复核；严格整模块关闭0、15 partial，页面根6复用/5共享布局；本机附件UI缺口1关闭（双引擎双尺寸4/4，SHA-256字节对账、归档恢复、错误文件拒绝，远程调用0）。更新逐项证据及8组产品决策，详见 parity-review-20261211.md。未改变生产代码/权限、未碰真实数据。
- 隔离Web全量唯一用例951/951：首轮950项949通过1失败（专注习惯绑定WebKit导航超时，独立复验12/12通过），新增附件专项1/1；规模9项292.340秒。历史940+后续R7本地8+既有浏览器补纳入2+新增1。静态/构建/CSS通过，严格parity两门禁退出1，正式发布NO-GO；日志 /tmp/todo-parity-review/。未跑真实云、PG、原生或独立大规模灾备基准。

## R7 后续 · 加密备份专项安全审查（2026-12-11）

- 四组发现修复：畸形UTF-16口令别名、失败后在途分段写入、发布事务检查点内取消、可变解释模式及过短副本。保留v1正常口令/格式与PBKDF2/AES-GCM参数，不新增生产入口；详见 r7-backup-encryption-security-review.md。
- 相关回归40/40（本地36含新增4、浏览器4），密集加密独立灾备双引擎2/2另计，各4837记录/146可见/12索引/重发0，100.618/100.560秒；灾备负例补强复验1/1不重复计数。typecheck/contracts/diff通过，日志 /tmp/todo-r704-security/。历史951全量未重跑。此为隔离代码级专项，非第三方认证；真实容量/异地介质/安全审查/正式口令与生产入口仍待签核，NO-GO。

## R7 后续 · 十万任务＋密集附件加密组合补验（2026-12-12）

- Chromium持久IDB/OPFS，100000任务、88附件/212块/40632838B、1044历史、16待发，204709记录、197518749B密文；100082恢复双镜像、12/12索引、重发0、源不变。错口令/首批中断2/2拒绝，旧根保持且候选清理完成。
- 导出290.379s、恢复348.566s、独立对账76.844s；JS堆采样峰值80.29MiB，进程754.59s退出0。相关10/10、typecheck/contracts/diff通过。复现及数字见performance-baseline.md；日志 /tmp/todo-r704-combined/。
- 只改隔离基准及文档，历史951项全量未重跑；当前缓存预算、Chromium单一profile的组合证据已补齐，WebKit十万、真实物理容量/异地/安全及生产入口仍待验，NO-GO。

## R7 后续 · WebKit十万任务流式往返（2026-12-12）

- 持久WebKit IDB/OPFS，100000任务+1清单、139866486B、200003记录，双镜像100001/100001、全段200003/200003、源不变、12索引、重发0，首批中断1/1及幂等清理。8MiB回退精确边界（超1B拒绝且不可封存），真实OPFS大档64KiB文件分片。
- 导出537.820s、恢复654.078s、双镜像92.543s、全段156.344s，进程1460.08s退出0；相关11/11（新增1），typecheck/contracts/diff通过。WebKit无JS堆接口、estimate异常不作容量标定。证据 /tmp/todo-r704-webkit100k/，性能基线和恢复设计§17.8。
- 仅测试及文档；未重跑历史951项全量。WebKit十万任务型隔离证据补齐，不代表十万加密密集组合、真实物理容量、正式入口及第三方安全签核；NO-GO。
