# TODO V3 独立 Web 支持矩阵

2026-12-30 · 批次 17「逐模块补证据 · templates」 · 核对基线 `b622359`（批次 16）

**仅支持隔离合成数据下的 Web 候选验收。正式发布 NO-GO。** 下表以实际挂载的工作区区分入口。批次 17 在沙箱内仅对相关浏览器文件做语法检查。浏览器固定范围合并隔离复跑后 173/173 属于批次 9，SmartSelect 收尾复验属于批次 10，最近一次 80 张截图矩阵复验属于批次 15，详见[批次记录](ACTIVE.md)。

## 三种界面的视觉覆盖

每格为该引擎和主题下通过断言的截图数 / 计划截图数。窄屏兼容沿用桌面工作区，独立手机 Web 使用单独的工作区并模拟移动设备和触控。

| 形态 | 入口与视口（CSS px） | Chromium 浅色 | Chromium 深色 | WebKit 浅色 | WebKit 深色 | 合计 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 桌面 Web | `?ui=desktop` · 1440 × 1000 | 8/8 | 8/8 | 8/8 | 8/8 | 32 |
| 窄屏兼容 | `?ui=desktop` · 390 × 844 | 4/4 | 4/4 | 4/4 | 4/4 | 16 |
| 独立手机 Web | `?ui=mobile` · 390 × 844 | 8/8 | 8/8 | 8/8 | 8/8 | 32 |
| 合计 | 20 个场景 | 20/20 | 20/20 | 20/20 | 20/20 | **80** |

- **桌面**覆盖今天、清单选中、长备注详情、录入预览、月历、每日规划、习惯和设置浮层。
- **窄屏**覆盖清单、详情、月历和设置。该入口的证据不能代替同宽度下的手机工作区回归。
- **手机**覆盖今天、添加、搜索筛选、详情检查清单、提醒编辑、日历、专注和保存冲突。[手机 TSX 登记](v3-ui-parity.json)包含 26 个文件，登记数与截图场景数分开统计。

[批次 2 视觉基线](ui-visual-baseline.md)在固定时间、独立浏览器上下文和合成 IndexedDB 下连续两轮生成 80/80 张。正文横向溢出最大 0 px，手机抽查控件至少 44 × 44 CSS px。[批次 7 样式复核](ui-css-ownership.md)中，改动前后 80 张截图逐张哈希一致。证据见[截图矩阵测试](../tests/v3/visual-baseline-matrix-ui.test.mjs)与[视觉一致性测试](../tests/v3/visual-consistency-ui.test.mjs)。这些断言只覆盖选定场景和控件，未穷举全部交互、键盘顺序或辅助技术。

## 批次 3–8 和 12 的能力与边界

每行指向可复核的测试文件。批次 3 对应提交 `0c45eda`，批次 4–8 的专项验收见[批次记录](ACTIVE.md)。各批次结果不相加。

| 批次 | 可核对的行为 | 限制 | 证据 |
| --- | --- | --- | --- |
| 3 · 统一录入重试 | 主录入栏、快捷录入、手机录入在丢失回执后复用原操作 ID 和命令，重试时核对状态。冲突保留原文并提示处理，未知结果不报成功。 | 同一会话内重试，未覆盖跨重启恢复。本机保存不代表云端确认。 | [重试结果](../tests/v3-capture-result.test.js) · [主栏与快捷录入](../tests/v3/capture-r702-ui.test.mjs) · [手机录入](../tests/v3/mobile-capture-ui.test.mjs) |
| 4 · 冲突归档保护 | 确认时记录视图版本、待同步数量、被拒绝的队首操作 ID。归档写事务复核三项，变化时以 `view-changed` 拒绝，刷新后重新确认。 | 保留原命令、预测和回执。多标签验证限同一本机存储，未验证真实跨设备冲突。 | [本地事务](../tests/v3/local.test.mjs) · [多标签](../tests/v3/multitab-ui.test.mjs) · [归档证据](../tests/v3/conflict-resolution-r704.test.mjs) · [恢复决策](../tests/v3/conflict-decision-r704.test.mjs) |
| 5 · 手机编辑冲突恢复 | 标题、备注按原值、输入和新版逐字段比对。采用新版或保留修改后按最新版本保存，相同值免重写。读取失败、空结果或删除时保留草稿。 | 其他字段并发变更时阻止覆盖，任务删除后禁止写回。 | [草稿合并](../tests/task-draft.test.js) · [手机详情](../tests/v3/mobile-workspace-ui.test.mjs) · [手机检查清单](../tests/v3/mobile-checklist-ui.test.mjs) · [详情保存](../tests/v3/detail-save-ui.test.mjs) |
| 6、12 · 搜索定位与返回 | `Mod+K`、`Mod+F` 打开命令面板。浏览视图可将已应用的筛选保存为智能清单。当前页展开命中分组，跨页按所属清单或已完成视图逐页定位，核对版本与任务指纹。桌面端滚动聚焦目标行，关闭详情后按有效游标恢复筛选、页码、阅读位置和焦点。 | 每页 50 行，累计最多检查 10000 项。预算不足一页或未找到时在目标视图首页打开详情。过期游标保留条件，舍弃旧页滚动值。全局搜索条件保存与完整筛选、历史检索、大规模性能及跨平台连续性仍待补证。 | [请求与版本](../tests/workspace-request.test.js) · [命令面板与快捷键](../tests/v3/palette-selection-ui.test.mjs) · [导航返回](../tests/v3/navigation-continuity-ui.test.mjs) · [清单跨页](../tests/v3/r705-tail-ui.test.mjs) · [保存筛选](../tests/v3/planning-ui.test.mjs) · [详情切换](../tests/v3/detail-lifecycle-ui.test.mjs) · [手机搜索](../tests/v3/mobile-search-ui.test.mjs) |
| 7 · 任务行 CSS 收敛 | 共享任务行、选择状态与 V3 编辑画布样式归位。完整重复、同值、冲突组由 0/1/53 降至 0/0/46，阈值不变。 | 计数是静态分组，不能据此推断缺陷数。拖柄用例首轮时序失败，隔离复跑通过。 | [样式归属](ui-css-ownership.md) · [任务行几何](../tests/v3/task-row-geometry-ui.test.mjs) · [拖柄](../tests/v3/task-grip-ui.test.mjs) · [长按选择与点按完成](../tests/v3/check-hold-ui.test.mjs) |
| 8 · 项目归档查询拆分 | [独立读取模块](../src/services/v3/project-archive-reader.ts)负责记录键、目录扫描、排序和单条读取。按 4 条分页，核对 50/51 条边界及错误顺序。 | 目录仍限 50 条，写入事务、存储格式、同步协议和外部 API 不变。 | [本地边界](../tests/v3/local.test.mjs) · [项目归档](../tests/v3/project-archive-ui.test.mjs) · [项目目标](../tests/v3/project-goals-ui.test.mjs) · [多标签](../tests/v3/multitab-ui.test.mjs) |

## 批次 17 · 模板与快速录入

[templates](v3-ui-parity.json) 保持 **partial**。基线 `b622359`，证据 **7 → 28** 个文件。原 2 条混合缺口中，本批补齐单份组合定义的 JSON 导入导出，余下 6 项本地功能、5 项外部接入与验收。下表中浏览器、原生静态检查和 SQL 用例各自标明范围，浏览器交互待管理者沙箱外复跑。

| 分类与范围 | 行为与证据 | 边界与待验收项 |
| --- | --- | --- |
| a · 组合定义交换 | 在「任务模板 → 多任务组合模板」逐份[导出或导入](../src/features/tasks/v3/BundleTemplates.tsx)。明文 `todo-v3-bundle-template.json` 使用格式 `todo-v3-bundle-template`、版本 1。导入分配新模板 ID，保留组内节点键、父子、依赖、相对日期、变量和检查项。进入现有编辑器后可取消或改名，点「保存组合模板」才写入。[文件单测](../tests/v3-bundle-file.test.js)覆盖往返、格式、UTF-8、循环、标识冲突和容量边界。[浏览器用例](../tests/v3/bundle-template-ui.test.mjs)核对下载内容、错误版本、取消、同文件重选和另存副本。 | 只含一份定义。无标签时 `tagWorkspaceId` 为空，可跨空间。带标签时仅限原工作空间，保存时复核标签，不按名称匹配。文件上限 257 KiB，含封装，定义仍限 256 KiB、本机 40 份合计 1 MiB。不会批量替换目录、自动生成任务或写入同步队列。 |
| a、b · 本机存储与恢复 | [仓库](../src/services/v3/repository.ts)沿用 `bundle-templates` 和视图版本。[SQLite](../tests/v3/local.test.mjs)核对缺键兼容、损坏拒绝、标签失效、写失败回滚、并发编辑和重开。[逻辑备份](../tests/v3/backup-r704.test.mjs)核对含单任务模板的 25 类实体与分区登记。[完整备份](../tests/v3/backup-restore.test.mjs)将导入副本存入 `bundles`，恢复后复核定义和标签。 | 内容归档包含单任务模板，不收录本机组合定义。[隔离合并](../tests/v3/isolated-merge-r705.test.mjs)保留基底同 ID 定义，来件原文随二次备份保留，不重放。缺失标签的备份拒绝恢复。文件交换与备份均不能替代定义的跨设备同步与冲突处理。 |
| b · 录入重试 | [主栏和快捷弹窗](../tests/v3/capture-r702-ui.test.mjs)覆盖输入法、保留原文、跨日确认、分页和丢失回执。[工作区](../tests/v3/workspace-journey-ui.test.mjs)覆盖录入后打开详情及完成。[手机工作区](../tests/v3/mobile-workspace-ui.test.mjs)检查重试仅创建一次。[重试状态](../tests/v3-capture-result.test.js)区分排队、待确认、已确认、冲突、未知与身份不匹配。[应用提交](../tests/v3-application-submission.test.js)固定原始命令、组合内容及实例预览。 | [录入端口](../src/services/v3/capture-port.ts)在调用方保留请求时可跨 SQLite 重开复核原命令。三个界面的[待核对请求](../src/features/tasks/v3/capture-result.ts)仍在内存中，缺跨重启恢复。 |
| b · 语法与默认值 | 共用解析器识别[日期、时间和优先级](../tests/advanced.test.js)及[有符号积分](../tests/points.test.js)。[单条解析](../tests/v3-capture-clock.test.js)还识别有限的中文时段前缀。[手机录入](../tests/v3/mobile-capture-ui.test.mjs)覆盖跨页清单、手选日期、标签、优先级及冲突保留。[日历](../tests/phone-calendar.test.js)、[失效分组修正](../tests/v3/organization-ui.test.mjs)和[账号隔离](../tests/v3/feature-recovery-r7.test.mjs)核对日期覆盖、默认提醒及入队内容。 | 以 2028-02-28 为当天，单条「明天下午三点核对」识别为次日 15:00，批量保留在标题。「核对 明天 15:00」两者一致。区间「明天下午三点到四点核对」均保留原文。完整语法和单条、批量一致性仍有缺口。[原版默认值与引用校验](../tests/capture-convergence.test.js)仅作对照。 |
| b · 单任务模板 | [V3 工作区](../src/features/tasks/v3/BusinessWorkspace.tsx)复用 [TemplateCreate](../src/components/TemplateCreate.jsx) 配置实例。[模板交互](../tests/v3/template-presence-ui.test.mjs)覆盖创建、本页搜索、状态筛选、实例化、归档恢复和 Unicode 长度。[详情与菜单](../tests/v3/planning-ui.test.mjs)可另存模板，拒绝截断超过 40 项的检查清单，并覆盖两行批量创建。 | [原版 TemplateManager](../src/components/TemplateManager.jsx) 未整体接入。可编辑名称，仍缺跨页检索和原版删除确认。[复制与重置](../tests/task-workflow.test.js)、[变量](../tests/v16-second.test.js)、[重命名与过期拒绝](../tests/v16-fourth.test.js)、[实例参数和批量解析](../tests/v16-professional.test.js)均作原版语义对照。 |
| b、c · 组合实例与提示 | [组合预览](../src/core/v3/bundle-template.ts)展开项目、日期和清单变量，对父子和前置关系排序。每组 2–20 个任务，含检查项最多 50 个实体，实际命令仍受事务字节上限约束。提交时在同一事务重算预览，生成全新任务和检查项。面板说明本机定义与整组待同步状态。 | 只选一个目标清单。生成后无实例来源关联，定义无历史浏览与恢复。删除定义不影响已创建的任务。本机入队仍需服务端确认。 |
| d · 热键与外部录入 | [桌面源文件](../src-tauri/src/desktop.rs)含全局热键注册，[快捷弹窗](../src/platform/v3/QuickCapture.tsx)监听桌面事件。[独立窗口](../src/capture.jsx)有转交和直接创建流程，[权限单测](../tests/capture-acl.test.js)仅检查静态声明。 | 仍待 V3 独立原生隔离、热键唤起、窗口交接、直接创建、回执和真机验收。受限录入端口不提供[原版外部请求面板](../src/components/ExternalCapturePanel.jsx)的管理、预览、确认和拒绝界面，独立外部服务未验收。 |
| d · 独立服务端事务 | [批量录入](../src/components/ProfessionalCapture.jsx)通过 V3 适配器逐行预览，任务与默认提醒合计最多 50 条。[集成场景](../tests/v3/pg-integration.test.mjs)含单任务模板修订冲突、实例参数和任务带提醒。[组合 SQL](../tests/v3/bundle-template.sql)含父子、依赖、截止日、检查项和失败回滚，[R4 记录](r4-bundle-templates.md)有隔离库历史结果。 | 本批未运行 PostgreSQL。批量创建含提醒的确认、重复提交和回滚，组合实例整组提交、权威投影和回滚，分别待独立服务端端到端验收。 |

<details>
<summary>复跑批次 17 沙箱专项（Bash，Node v22.14.0）</summary>

仅用隔离合成数据。相关单测 **70/70**，完整 local **349/349**，完整 r7-local 12 个文件 **60/60**（新增隔离合并 1 条）。首组 7 条新增专项分别计入单测 5 条与 local 2 条。用 `NODE_OPTIONS` 让时区子进程也加载 TypeScript。浏览器与 PostgreSQL 集成文件只查语法。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" TMPDIR="$PWD/.todo-v3-tmp.local" LANG=C.UTF-8 LC_ALL=C.UTF-8
mkdir -p "$TMPDIR"
node --import=tsx --test --experimental-test-isolation=none --test-name-pattern='^组合' tests/v3-bundle-file.test.js tests/v3/local.test.mjs
NODE_OPTIONS=--import=tsx node --test --experimental-test-isolation=none tests/{v3-bundle-file,v3-capture-clock,v3-capture-result,v3-application-submission,phone-calendar,advanced,points,v16-professional,task-workflow,v16-second,v16-fourth,capture-acl,capture-convergence}.test.js
node --import=tsx --test --experimental-test-isolation=none tests/v3/local.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none tests/v3/{feature-recovery-r7,backup-r704,backup-gates,backup-capacity,backup-restore,conflict-resolution-r704,conflict-decision-r704,isolated-overwrite-r705,isolated-merge-r705,backup-encryption,complex-conflict-review,disaster-recovery}.test.mjs
for f in tests/v3/{bundle-template-ui,template-presence-ui,capture-r702-ui,mobile-capture-ui,mobile-workspace-ui,workspace-journey-ui,organization-ui,planning-ui,visual-baseline-matrix-ui,visual-consistency-ui,pg-integration}.test.mjs; do node --check "$f" || exit 1; done
npm run typecheck && npm run check:contracts && npm run check:ui-css
node scripts/check-v3-ui-parity.mjs
npm run build -- --outDir "$TMPDIR/b17-dist"
```

`TODO_WEB_FREEZE_SERIAL=1 npm test` 退出 1，按文件 **173/175**。逐文件复跑按用例 **885/888**。仅 `activitywatch-summary` 的夏令时和 `release-gate` 的空签名配置、原生隔离拒绝三项受沙箱 `spawnSync … EPERM` 阻断。普通 parity 退出 0，分别追加 `--release` 和 `--original-ui` 均退出 1。

管理者沙箱外按[批次 1 环境](v3-web-baseline-7814a24.md#环境前置清单)复跑下列 Chromium / WebKit 交互、双主题 80 张截图矩阵、视觉一致性与串行 core。未改冻结清单。

```bash
node --test --test-concurrency=1 tests/v3/{bundle-template-ui,template-presence-ui,capture-r702-ui,mobile-capture-ui,mobile-workspace-ui,workspace-journey-ui,organization-ui,planning-ui,visual-baseline-matrix-ui,visual-consistency-ui}.test.mjs
TODO_WEB_FREEZE_LOG_DIR="$(mktemp -d "$TMPDIR/core.XXXXXX")" sh tests/v3/check-web-freeze.sh core serial
```

</details>

## 批次 16 · 清单、文件夹、标签与分组

[organization](v3-ui-parity.json) 保持 **partial**。以 `1ed6140` 为基线，证据 **5 → 24** 个测试文件。原 3 条缺口拆为 5 项本地交互与领域问题、2 项涉及服务端的能力及 1 项跨平台验收。以下区分本批实现、已有行为和外部边界。浏览器链接指向待管理者复跑的用例。

| 分类与范围 | 已有行为与证据 | 尚缺的能力或验收 |
| --- | --- | --- |
| a · 移动清单 | [分类弹窗](../src/features/tasks/v3/EditCatalog.tsx)沿用原有 SmartSelect，按打开时的版本[读取全部文件夹](../tests/v3-move-catalog.test.js)，每页取 100 项并探测下一项。取消、类型错误、版本变化或超过 10000 项时不发布部分结果。读取失败可重试。[本机事务](../tests/v3/local.test.mjs)将清单移到第 101 个文件夹并移回，复核错误目标、写失败、过期提交和重开后的任务及标签。[交互用例](../tests/v3/organization-ui.test.mjs)从第二页失败开始重试。 | 沿用 `list.organize` 和清单修订号。侧栏仍分页。原版 [EntityDialog](../src/components/EntityDialog.jsx) 未整体接入，缺少文件夹内新建清单、创建时指定归属，以及改名、移动、外观一次保存。 |
| a · 默认分组修复 | [清单默认属性](../src/components/ListDefaults.jsx)显示预计分钟、优先级、积分、计划日期、提醒时间与分组。[设置适配器](../src/platform/v3/CaptureDefaultsPanel.tsx)只展示同一版本的目录。失效分组单独提示，可改选有效组或「未分组」。[渲染与偏好单测](../tests/v3-organization.test.js)检查仅解除分组、单清单重置、保留其他清单及扩展字段、拒绝损坏或超额数据及同一清单的过期表单。 | 使用原键 `todo-v3-task-defaults-v1`。保存前比对该清单已读取的默认值，未提供跨设备偏好同步。设置最多读取 10000 个清单和 10000 个分组，独立手机 Web 缺少配置入口。 |
| a · 拒绝后重新录入 | [录入结果](../src/features/tasks/v3/capture-result.ts)对首次明确拒绝的默认分组保留可编辑草稿，提示在「任务默认属性」修正。[单测](../tests/v3-capture-result.test.js)核对有无提醒两种拒绝均不入队，修正后任务与提醒一起写入。回执丢失后继续核对原操作。[桌面与窄屏用例](../tests/v3/organization-ui.test.mjs)核对六项设置、失效提示和按清单重置，桌面另查草稿重提。 | [原版默认值](../tests/task-defaults.test.js)在录入时可回退到未分组。V3 保留拒绝策略，须明确修正后再录入。未自动清除其他设备或页面的选择。 |
| b · 分类与本机归档 | [分类命令](../tests/catalog-edit.test.js)核对清单与首个任务同批创建、移动、改名、清除外观。[详情交互](../tests/v3/detail-interaction-ui.test.mjs)覆盖首个任务、标签草稿、读取失败和过期禁写。[本机归档与恢复](../tests/v3/organization-ui.test.mjs)跨重载检查清单、任务和队列不变。[手机工作区](../tests/v3/mobile-workspace-ui.test.mjs)覆盖新建、改名、丢失回执及归档后默认清单回退。 | 本机归档仅收纳侧栏导航，任务仍参与计划与提醒。清单、文件夹与标签的领域归档、删除、引用迁移、身份恢复和冲突规则未定。 |
| b · 跨清单组织和分组 | [原版工作台的分页入口](../src/components/OrganizationWorkbench.jsx)在搜索、切换来源和翻页时保留选择，[预览与提交](../tests/v3/planning-ui.test.mjs)支持至多 50 项不同待办，跨清单清除自定义状态前有提示。完整加载、手动排序时支持同一清单内跨组和空组拖放。[SQLite](../tests/v3/local.test.mjs)覆盖空组删除、迁移、并发成员、回滚及回收站任务恢复。 | 原版最多 100 项，V3 缺整批撤销和跨页跨组拖放。迁移最多 100 个成员，扫描预算 10000 项。待办、已完成和回收站中的成员均留在原清单并解除分组。删除标记保留分组身份，恢复任务不会重建分组。 |
| b · 录入与标签 | [设置重进](../tests/v3/preferences-goals-workflow-ui.test.mjs)、[快捷录入](../tests/v3/capture-r702-ui.test.mjs)、[清单与标签上下文](../tests/v3-capture-clock.test.js)、[日历覆盖默认日期](../tests/phone-calendar.test.js)和[手机录入](../tests/v3/mobile-capture-ui.test.mjs)覆盖默认值与显式输入。[移动](../tests/v3/mobile-move-ui.test.mjs)保留任务关联。[标签选择](../tests/v3-tag-selection.test.js)与[手机交互](../tests/v3/mobile-tags-ui.test.mjs)覆盖 100 个标签上限、跨页检索、重读合并和取消。 | [原版录入对照](../tests/capture-convergence.test.js)只说明原有日期、提醒与引用复核规则。手机选择清单、标签与分组不代表已有桌面分类管理的全部入口。 |
| b · 隔离备份 | [账号偏好](../tests/v3/feature-recovery-r7.test.mjs)单独保存，任务命令携带实际应用值。[完整备份](../tests/v3/backup-restore.test.mjs)拒绝已删除的默认分组，修正后重开隔离副本，逐项比对清单图标与颜色、文件夹、标签、分组、任务、删除标记和默认属性。[隔离合并](../tests/v3/isolated-merge-r705.test.mjs)核对目录与任务引用映射和二次备份。 | 完整备份中的偏好须引用可用分组。合并保留基底偏好，来件原文随备份保留，未向运行队列重放来源命令。 |
| c · 自定义 Emoji 与外部验收 | [原版图标](../tests/list-appearance.test.js)接受单个组合 Emoji。V3 客户端和 [SQL 校验](../supabase/schema/v3/focus-cycle-upgrade.sql)只接受 18 个内置图标、24 个预设 Emoji 或空图标。现有 [PostgreSQL 集成场景](../tests/v3/pg-integration.test.mjs)覆盖五个客户端的外观、分类颜色、拖放、空组删除和迁移。 | 自定义 Emoji 仍需前后端一致校验与兼容。独立服务端升级、集成环境复跑、真实云多设备同步与冲突、原版视觉、原生端及真机回归均待验。 |

<details>
<summary>复跑批次 16 沙箱专项（Bash，Node v22.14.0）</summary>

仅使用隔离合成数据。相关单测 **50/50**，含新增 9 条。完整 local **347/347**，含新增 2 条。完整 r7-local 12 个文件 **59/59**，含新增默认分组备份用例 **1/1**。浏览器用例和 PostgreSQL 集成仅做语法检查。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" TMPDIR="$PWD/.todo-v3-tmp.local" LANG=C.UTF-8 LC_ALL=C.UTF-8
mkdir -p "$TMPDIR"
node --import=tsx --test --experimental-test-isolation=none tests/{catalog-edit,v3-organization,v3-move-catalog,v3-tag-selection,v3-capture-result,v3-capture-clock,phone-calendar,v3-settings,list-appearance,task-defaults,capture-convergence,v16-professional}.test.js
node --import=tsx --test --experimental-test-isolation=none tests/v3/local.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none tests/v3/{feature-recovery-r7,backup-r704,backup-gates,backup-capacity,backup-restore,conflict-resolution-r704,conflict-decision-r704,isolated-overwrite-r705,isolated-merge-r705,backup-encryption,complex-conflict-review,disaster-recovery}.test.mjs
for f in tests/v3/{organization-ui,capture-r702-ui,planning-ui,detail-interaction-ui,preferences-goals-workflow-ui,mobile-workspace-ui,mobile-move-ui,mobile-tags-ui,mobile-capture-ui,visual-baseline-matrix-ui,visual-consistency-ui,pg-integration}.test.mjs; do node --check "$f" || exit 1; done
npm run typecheck && npm run check:contracts && npm run check:ui-css
node scripts/check-v3-ui-parity.mjs
npm run build -- --outDir "$TMPDIR/b16-dist"
```

额外运行 `TODO_WEB_FREEZE_SERIAL=1 npm test` 退出 1，按文件 **172/174**。单独复跑 `activitywatch-summary` **7/8**、`release-gate` **4/6**，夏令时、空签名配置和原生隔离拒绝三项均遇到 `spawnSync … EPERM`。门禁和断言未调整。

管理者沙箱外按[批次 1 环境](v3-web-baseline-7814a24.md#环境前置清单)复跑 Chromium / WebKit、双主题 80 张截图、视觉一致性和串行 core。新增组织用例单独列入复跑命令，未改冻结清单。以下命令不启动 PostgreSQL。

```bash
node --test --test-concurrency=1 tests/v3/{organization-ui,planning-ui,detail-interaction-ui,preferences-goals-workflow-ui,capture-r702-ui,mobile-workspace-ui,mobile-move-ui,mobile-tags-ui,mobile-capture-ui,visual-baseline-matrix-ui,visual-consistency-ui}.test.mjs
TODO_WEB_FREEZE_LOG_DIR="$(mktemp -d "$TMPDIR/core.XXXXXX")" sh tests/v3/check-web-freeze.sh core serial
```

</details>

## 批次 15 · 自动化规则和执行记录

[automation](v3-ui-parity.json) 保持 **partial**。证据 **3 → 18** 个测试文件，原 2 条缺口拆为本地 6 项、跨设备 1 项和原生回归 1 项。桌面与窄屏兼容通过[工作区适配器](../src/features/tasks/v3/WorkflowWorkspace.tsx)复用[规则工作台](../src/components/WorkflowRules.jsx)。本批浏览器交互待管理者复验。

| 分类与范围 | 已有行为与证据 | 尚缺的能力或验收 |
| --- | --- | --- |
| a · 入口与保存 | [路由](../tests/v3-workspace-route.test.ts)核对工作台标题和加载器，[窄屏工具菜单](../tests/v3/phone-commands-ui.test.mjs)检查入口。[提交时固定规则](../tests/v3-application-submission.test.js)保证等待期间改草稿不影响已提交内容。[编辑器](../tests/v3/preferences-goals-workflow-ui.test.mjs)覆盖折叠、未保存离开确认与重进。 | 窄屏沿用桌面工作区，不能据此认定独立手机 Web 已有相同工作台。 |
| a · 手动执行与撤销 | [本机事务](../tests/v3/local.test.mjs)核对清单、标签、依赖、日期与优先级，拒绝过期预览、危险改期、超过 50 项及未确认写入。执行和撤销各有回执状态，最多保留 30 次，优先保留未决记录。[已有集成场景](../tests/v3/pg-integration.test.mjs)检查两任务执行、确认、撤销及重开。 | PostgreSQL 集成未运行。操作回执用于确认任务变更，不能代替定时触发的当日回执。 |
| a · 原版行为对照 | [规则预览](../tests/review-automation.test.js)检查普通待办、幂等和过期预览，[截止筛选](../tests/feature-forward.test.js)与[冲突诊断](../tests/feature-deepen.test.js)检查截止日和优先顺序。[自定义状态](../tests/task-status.test.js)、[日期锁定](../tests/quality-closeout.test.js)、[执行记录格式](../tests/transaction-types.test.js)分别检查跳过状态动作、拒绝撤销和非法标记。 | [事件、定时回执与周期快照](../tests/workflow-center.test.js)和[编辑时开关](../tests/workspace-mutations.test.js)均为原版语义对照。这些原版单测不证明 V3 已接入自动触发。 |
| b · 内置状态 | [规则引擎](../src/core/v3/workflow.ts)支持 **11 个条件、8 个动作**。缺省阶段按待处理匹配，进行中匹配 `doing`，主条件和第二条件均可用。各规则读取变更前的状态，首条命中规则即使无需变更也占用该字段。[单测](../tests/v3-workflow.test.js)覆盖组合条件、顺序、诊断和正逆命令。[工作区事务](../src/services/v3/repository.ts)复用 `task.stage`，不同任务可与 `task.patch` 同批提交。 | 显式绑定自定义状态的任务只跳过状态动作，其他动作仍按条件处理。清单设有自定义默认状态时，内置 `todo` 选项被替换，无法原样撤销，双向状态动作均跳过。同一任务需同时改状态和日期或优先级时整批拒绝。日期与优先级仍可合并。 |
| b · 兼容、备份与隔离合并 | 旧 `workflow-config` 与旧日志继续可读，`workflow-run:` 的新 `stage` 变更记录前后状态及清单版本。写入时核对配置与记录，损坏拒绝覆盖。[登记和导出](../tests/v3/backup-r704.test.mjs)沿用 `workflow` 与 `workflow-run` 分区。[隔离恢复](../tests/v3/backup-restore.test.mjs)保留旧规则，内容归档只含可见实体。[合并与二次备份](../tests/v3/isolated-merge-r705.test.mjs)核对同 ID 规则、来源原文、损坏记录与零重放。 | 完整恢复仅把基底规则投影到只读副本，执行和撤销日志只作来源证据。合并时来件规则和日志留在原始备份帧中，不覆盖基底、不加入运行队列。 |
| b · 其余本地缺口 | `daily`、`time` 和 `manual` 均可手动预览执行。保留 `auto=false`、`snapshot='none'`。 | 另缺 09:00–18:00 连续空位条件，访客创建、变更及前置完成事件的作用域、去重与防递归，应用打开期间的按日或到时执行和回执，日、周、月期末回顾的保存时间、去重和满容量不覆盖。 |
| c · 说明和反馈 | [工作台](../src/components/WorkflowRules.jsx)说明仅手动执行、时间不作为手动筛选条件、规则和日志仅存本机。预览和日志显示中文状态，诊断存在时不再同时显示「未发现当前配置或撤销异常」。 | 浏览器用例覆盖待处理且无日期的合成任务、待同步确认和撤销禁用。未承诺系统后台执行。 |
| d · 外部边界 | 任务变更使用已有同步命令。执行及撤销前要求任务和相关清单均已确认，撤销还须匹配执行后的任务版本、状态及原清单版本。 | 规则、执行与撤销记录缺跨设备同步和冲突处理。真实云、跨设备与原生端真机执行和撤销均未验收。 |

<details>
<summary>复跑批次 15 沙箱专项（Bash，Node v22.14.0）</summary>

使用隔离合成数据。相关单测 **63/63**（含 7 条新单测），自动化 local 专项 **8/8** 包含在完整 local **345/345** 内。完整 r7-local 12 个文件 **58/58**，含新增的状态日志合并测试 **1/1**。相关浏览器文件和 PostgreSQL 集成文件只查语法。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" TMPDIR="$PWD/.todo-v3-tmp.local" LANG=C.UTF-8
mkdir -p "$TMPDIR"
node --import=tsx --test --experimental-test-isolation=none tests/{v3-workflow,v3-application-submission,workflow-center,review-automation,feature-deepen,feature-forward,quality-closeout,task-status,transaction-types,workspace-mutations}.test.js tests/v3-workspace-route.test.ts
node --import=tsx --test --experimental-test-isolation=none --test-name-pattern='^V3 workflow' tests/v3/local.test.mjs
node --import=tsx --test --experimental-test-isolation=none tests/v3/local.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none --test-name-pattern='^workflow stage' tests/v3/isolated-merge-r705.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none tests/v3/{feature-recovery-r7,backup-r704,backup-gates,backup-capacity,backup-restore,conflict-resolution-r704,conflict-decision-r704,isolated-overwrite-r705,isolated-merge-r705,backup-encryption,complex-conflict-review,disaster-recovery}.test.mjs
for f in tests/v3/{preferences-goals-workflow-ui,phone-commands-ui,pg-integration,visual-baseline-matrix-ui,visual-consistency-ui}.test.mjs; do node --check "$f" || exit 1; done
```

串行单测按文件为 **171/173**。收尾后按以下方式逐文件核对用例，合计 **871/874**。夏令时 1 项、发布配置和原生隔离拒绝 2 项在沙箱中收到 `spawnSync … EPERM`。无跳过、无取消。

```bash
TODO_WEB_FREEZE_SERIAL=1 npm test
for f in tests/*.test.js tests/*.test.ts; do
  NODE_OPTIONS=--import=tsx node --test --experimental-test-isolation=none "$f"
done
```

管理者在沙箱外按[批次 1 环境](v3-web-baseline-7814a24.md#环境前置清单)配置 Chromium 和 WebKit，再复验工作台、窄屏工具入口、双主题 80 张截图矩阵、视觉一致性与串行 core。以下命令不启动 PostgreSQL 集成环境。

```bash
node --test --test-concurrency=1 tests/v3/{preferences-goals-workflow-ui,phone-commands-ui,visual-baseline-matrix-ui,visual-consistency-ui}.test.mjs
TODO_WEB_FREEZE_LOG_DIR="$(mktemp -d "$TMPDIR/core.XXXXXX")" sh tests/v3/check-web-freeze.sh core serial
```

</details>

## 批次 14 · 目标、历史版本与独立导出

[goals](v3-ui-parity.json) 保持 **partial**。桌面与窄屏兼容共用[目标管理](../src/features/workspaces/GoalWorkspace.jsx)，展开「项目关联目标」可查看历史或导出。批次 14 管理者在沙箱外复验相关浏览器用例 4/4、截图矩阵与视觉一致性 2/2，串行 core 退出 0。

| 范围 | 已有行为与证据 | 尚缺的能力或验收 |
| --- | --- | --- |
| 通用与周期目标 | [通用版本](../tests/v15-insights.test.js)按保存日生效，同日保留多个版本。[周期设置](../tests/feature-forward.test.js)按月或年保存，[历史对比](../tests/feature-deepen.test.js)按截止日计算。[冻结单测](../tests/feature-freeze.test.js)与[本地进展](../tests/v3/local.test.mjs)核对已结束周期、完整期末和重复冻结不覆盖。[已有集成场景](../tests/v3/pg-integration.test.mjs)包含闰年二月冻结。 | 冻结保存操作当时可见的目标与实际值。原生端回归待验，沙箱未运行 PostgreSQL 集成场景。 |
| 原有「导出目标」 | [周期面板](../src/features/workspaces/PeriodGoals.jsx)下载 `todo-goals.json`，包含 `periodGoals`、`periodSnapshots` 和通用目标 `versions`。[编辑和下载](../tests/v3/preferences-goals-workflow-ui.test.mjs)以合成周期数据及实际保存的通用版本核对三个字段。[空状态](../tests/v3/review-goal-polish-ui.test.mjs)覆盖设置入口。 | 本批只补证据。双引擎下载内容待验。 |
| 本机项目目标历史 | [提交时固定输入](../tests/v3-application-submission.test.js)，[工作区事务](../tests/v3/local.test.mjs)同时写入当前配置、`project-goals:history` 和视图版本。跨周期按写入顺序保留最近 100 条。记录创建、更新后的配置与删除前的配置。恢复按原 ID 新建或更新，校验版本及全部关联，再写一条历史。 | 只保存目标设置与关联 ID，进度仍按现有任务和专注重新统计。缺失旧历史时从空列表开始。关联失效时拒绝恢复。项目目标和历史未接入跨设备同步。 |
| 新增「导出项目目标」 | [项目面板](../src/features/tasks/v3/ProjectGoals.tsx)下载明文 `todo-v3-project-goals.json`。[格式单测](../tests/v3-project-goals.test.js)核对 `format=todo-v3-project-goals`、`version=1`、`exportedAt`、全部周期的 `goals` 与 `history`，拒绝损坏载荷。[项目目标交互](../tests/v3/project-goals-ui.test.mjs)覆盖删除后恢复、失效关联和下载内容。 | 独立 JSON 尚无导入入口。列表恢复使用本机历史，整库恢复使用完整备份。双引擎交互与原生端回归待验。 |
| 备份、隔离恢复与合并 | [登记与导出](../tests/v3/backup-r704.test.mjs)沿用 `goals` 分区。[当前关联](../tests/v3/backup-gates.test.mjs)仍校验引用。[完整恢复](../tests/v3/backup-restore.test.mjs)保留历史，允许历史引用已删除清单或任务，兼容无历史的旧备份。[隔离覆盖](../tests/v3/isolated-overwrite-r705.test.mjs)核对保护副本。[合并](../tests/v3/isolated-merge-r705.test.mjs)只追加成功应用来源的历史，按清单顺序映射 ID，运行副本仍限 100 条，二次备份保留原始来源。 | [内容归档](../tests/v3/feature-recovery-r7.test.mjs)不含项目目标或历史。完整恢复与合并限隔离演练，不代表正式数据已验收。 |

<details>
<summary>复跑批次 14 沙箱专项（Bash，Node v22.14.0）</summary>

使用隔离合成数据。相关单测 **38/38**，完整 local **341/341**，r7-local 12 个文件分段合计 **57/57**。服务重启前原日志有 40 项明确通过，缺少最终汇总。补跑其余 **17/17**，按用例名核对无重复。R7 专项 **12/12** 和完整 `backup-restore` **6/6** 均包含在 r7-local 内。浏览器文件仅做语法检查。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" TMPDIR="$PWD/.todo-v3-tmp.local/b14" LANG=C.UTF-8
mkdir -p "$TMPDIR"
node --import=tsx --test --experimental-test-isolation=none tests/{v3-project-goals,v3-application-submission,feature-forward,feature-freeze,feature-deepen,v15-insights}.test.js
node --import=tsx --test --experimental-test-isolation=none tests/v3/local.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none tests/v3/backup-restore.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none --test-name-pattern='project goal history|R7-04 restore isolated generation|R7-05 merge all|V3 settings content|real repository logical export|rehashed invalid|rich 25-kind overwrite|changed source lineage|rich content export|registry exhaustively|cleanup markers' tests/v3/{feature-recovery-r7,backup-restore,backup-r704,backup-gates,isolated-merge-r705,isolated-overwrite-r705}.test.mjs
node --expose-gc --import=tsx --test --experimental-test-isolation=none tests/v3/{feature-recovery-r7,backup-r704,backup-gates,backup-capacity,backup-restore,conflict-resolution-r704,conflict-decision-r704,isolated-overwrite-r705,isolated-merge-r705,backup-encryption,complex-conflict-review,disaster-recovery}.test.mjs
for f in tests/v3/{project-goals-ui,preferences-goals-workflow-ui,review-goal-polish-ui,pg-integration}.test.mjs; do node --check "$f" || exit 1; done
```

本次中断后使用以下命令补跑未有逐项结果的 17 项。完整复跑时无需重复执行。

```bash
node --expose-gc --import=tsx --test --experimental-test-isolation=none --test-name-pattern='^(R7-01 legacy protocol|R7-05 |R7-06 |R706 |project goal history merge)' tests/v3/{feature-recovery-r7,isolated-merge-r705,isolated-overwrite-r705}.test.mjs
```

管理者沙箱外复跑 Chromium / WebKit、双主题截图矩阵及串行 core。下列命令不启动 PostgreSQL 集成环境。

```bash
node --test --test-concurrency=1 tests/v3/{project-goals-ui,preferences-goals-workflow-ui,review-goal-polish-ui,visual-baseline-matrix-ui,visual-consistency-ui}.test.mjs
TODO_WEB_FREEZE_LOG_DIR="$(mktemp -d "$TMPDIR/core.XXXXXX")" sh tests/v3/check-web-freeze.sh core serial
```

</details>

## 批次 13 · 设置、备份与导入导出

[settings](v3-ui-parity.json) 仍为 **partial**。桌面与窄屏兼容共用[设置弹窗](../src/platform/v3/WorkspaceSettings.tsx)，独立手机 Web 使用[手机设置](../src/features/mobile/v3/PhoneSettings.tsx)。下表区分工作区入口与隔离恢复工具。浏览器链接指向待管理者复跑的用例。

| 范围 | 已有行为与证据 | 尚缺的能力或验收 |
| --- | --- | --- |
| 设置分类与输入 | [Node 渲染](../tests/v3-settings.test.js)核对账号与同步、外观与布局、组件展厅、快捷键、任务默认属性、专注设置、本地数据、提醒与平台八类。修正账号、任务、专注、数据四处说明。[桌面设置](../tests/v3/preferences-goals-workflow-ui.test.mjs)覆盖主题和默认优先级，[手机设置](../tests/v3/mobile-settings-ui.test.mjs)覆盖主题、默认专注时长与跳转桌面。[SmartSelect](../tests/v3/smart-select-modal-ui.test.mjs)的批次 10 复验见下文。 | 工作台布局预设、清单默认显示已完成、忽略不足一分钟的专注、通用撤销与重做快捷键仍缺。手机跳转不计作独立手机功能。 |
| 模块与更新 | [工作区](../src/features/tasks/v3/TaskWorkspace.tsx)固定任务、日历、专注、习惯。[侧栏](../src/layouts/WorkspaceSidebar.jsx)分区可折叠、排序，顺序保存在[本机](../src/features/tasks/v3/sidebar-preferences.ts)。[Web 入口](../src/v3-entry.jsx)在生产构建中注册 Service Worker。 | 仍缺模块显隐、功能组合、桌面与手机自选固定项。侧栏排序不改变模块栏顺序。V3 设置未接入检查更新、渠道及安装状态，原生更新未验收。 |
| 本机偏好与同步 | [账号存储](../src/platform/v3/ui-preferences.ts)隔离外观、快捷键、专注周期和清单录入默认值。[SQLite 与合成传输](../tests/v3/feature-recovery-r7.test.mjs)验证改偏好不入待同步队列、不改变内容归档。创建任务后，命令携带已应用的默认值。初始快照与分页快照拒绝夹带偏好，合法页仍可发布。 | [完整备份](../tests/v3/backup-r704.test.mjs)可收录白名单偏好。仍缺跨设备偏好发布与应用，未用真实账号或设备验证同步。 |
| 内容归档 | [设置入口](../src/platform/v3/ContentArchivePanel.tsx)导出明文 JSON，上限 10 万条、24 MiB。[同源对照](../tests/v3/backup-restore.test.mjs)核对全部 25 类可见记录，含六类删除标记、待同步修改和附件元数据。仅普通待办可[复制为新任务](../tests/v3-content-archive-identity.test.js)或[同空间同身份选择性恢复](../tests/v3/local.test.mjs)，限标题、备注、优先级，每批至多 50 项。[下载与导入](../tests/v3/recovery-r7-ui.test.mjs)覆盖损坏文件与跨空间复制。 | 不含附件文件、偏好、待同步队列、冲突日志等。仍缺 CSV / Markdown 交换，日期、进度、积分、关系等其他属性和其他业务对象的导入、恢复。 |
| 备份历史与恢复 | [隔离覆盖](../tests/v3/isolated-overwrite-r705.test.mjs)切换前生成保护副本，最多三份，满额拒绝继续覆盖，支持显式删除和回滚。[隔离合并](../tests/v3/isolated-merge-r705.test.mjs)、[附件字节](../tests/v3/backup-gates.test.mjs)、[加密](../tests/v3/backup-encryption.test.mjs)、[容量估算与故障](../tests/v3/backup-capacity.test.mjs)、[独立副本演练](../tests/v3/disaster-recovery.test.mjs)均有合成用例。 | [原版 SQLite 历史](../src/components/BackupHistory.jsx)未挂载到 V3 设置。仍缺日常自动生成、保留轮换、历史浏览及按版本恢复。附件文件、加密和独立副本仍待正式入口、真实容量、异地介质、安全审查与原生验收。 |
| 冲突处理 | [本机归档](../tests/v3/multitab-ui.test.mjs)只确认所见队列，保留证据。[隔离单任务](../tests/v3/conflict-decision-r704.test.mjs)可按标题、备注、优先级与受支持的生命周期选择来源。[复杂冲突](../tests/v3/complex-conflict-review.test.mjs)五个样本均拒绝套用单任务字段合并，可人工保留基线并记录审计。 | 单任务字段决策未接入正式工作空间。多实体、硬删除、跨清单移动、附件引用仍缺实际合并和回写。隔离副本的整库合并不证明这些冲突已解决。 |

<details>
<summary>复跑批次 13 沙箱专项（Bash，Node v22.14.0）</summary>

三组依次为相关单测 **31/31**、local 子集 **18/18**、R7 子集 **4/4**。使用单进程显示逐项结果。下列用例已包含在串行 core 的测试文件中，不重复计数。

```bash
export PATH="$HOME/workspace/tools/node22/bin:$PATH" TMPDIR="$PWD/.todo-v3-tmp.local" LANG=C.UTF-8 LC_ALL=C.UTF-8
mkdir -p "$TMPDIR"
node --import=tsx --test --experimental-test-isolation=none tests/{v3-settings,shortcuts,studio-release,v3-focus-preferences,v3-capture-result,v3-content-archive-identity}.test.js
node --import=tsx --test --experimental-test-isolation=none --test-name-pattern='^discardRejected|^V3 local goal preferences|^V3 content archive|^archive |^application archive import|^fixed snapshot|^invalid fixed snapshot|^durable snapshot|^snapshot page checkpoint' tests/v3/local.test.mjs
node --import=tsx --test --experimental-test-isolation=none --test-name-pattern='^V3 (settings|bootstrap)|complex conflict classification' tests/v3/{feature-recovery-r7,backup-restore,complex-conflict-review}.test.mjs
```

</details>

## 验收基线与已知问题

### 浏览器套件

**浏览器套件基线为 158/160，保留 2 项既有环境或时序失败。** 这里取批次 3 记录中与[批次 1 浏览器套件](v3-web-baseline-7814a24.md#浏览器套件与复跑归因)相同的 160 项。原范围由 [R7 浏览器组](../tests/v3/check-web-freeze.sh)的 5 个文件和[清单](../tests/v3/web-freeze-browser.txt)中当时纳入的 62 个文件组成，排除 `pages-recovery`。同一 Node 测试内的两个引擎只计一次。

| 失败项 | 观察结果 | 对照与处理 |
| --- | --- | --- |
| [analysis-workspaces-ui](../tests/v3/analysis-workspaces-ui.test.mjs#L39) | 等待统计分段指示器移动，`page.waitForFunction` 在 12000 ms 超时。 | 改前对照同处超时，保留失败。 |
| [planning-ui](../tests/v3/planning-ui.test.mjs#L808) | 详情关闭后立即重开，等待 `.details.detail-enter` 挂载，在 10000 ms 超时。 | 改前对照同处超时，保留失败。 |

批次 3 的 `batch3-browser` 和 `batch3-r7` 历史运行日志中，新增的截图矩阵和手机录入终态冲突用例各通过 1 项，单列在上述固定范围外。两份改前对照日志与批次 3 的失败位置相同，具体根因尚未确认。后续批次还增加了用例，160 不能用作批次 9 全量复验的分母。

[批次 1 原始记录](v3-web-baseline-7814a24.md)为 **159/160**。当时失败的 WebKit 长下拉滚轮回顶用例在批次 2 改用有界重复滚轮操作后，保留原断言并通过双引擎复验。批次 2 的手机习惯 WebKit 部分因缺少系统库未能复验，详见[视觉基线验证记录](ui-visual-baseline.md#验证记录)。

### 已修复的交互缺陷

**设置弹窗内 SmartSelect 浮层键盘焦点异常已在批次 10 修复。** 2026-12-30 管理者在沙箱外用 Node v22.14.0、Chromium 和 WebKit 复核。修复前两引擎均复现选项无焦点和高亮、方向键与 Enter 无效、Escape 连带关闭弹窗并残留 `body` 指针锁。SmartSelect 将 Portal 内容注册到父 Dialog 的 FocusScope，由最内层下拉捕获 Escape。修复后键盘和指针打开均聚焦并高亮当前值，方向键可移动，Enter 选中或 Escape 取消均返回触发器并保留弹窗。关闭弹窗后指针恢复，弹窗外习惯状态筛选正常。

管理者实测初版 [SmartSelect 专项](../tests/v3/smart-select-modal-ui.test.mjs) **1/1**（同一用例覆盖双引擎），`running-recovery-ui`、`visual-consistency-ui`、`template-presence-ui` 合计 **7/7**。[截图矩阵](ui-visual-baseline.md#已登记问题) **1/1**，**80/80** 张生成并通过断言。与批次 9 相比 **73/80** 张哈希一致，差异 7 张包括双引擎双主题 `settings-overlay` 的 4 张预期高亮和焦点环变化，以及 3 张各有 2–7 个像素抗锯齿差异的 Chromium 手机图。收尾时针对输入法、长按 Escape、程序关闭父弹窗及整树卸载补强了实现。管理者已在[批次 10](ACTIVE.md)沙箱外复验收尾版本 `6071ff2`，专项含嵌套弹窗整树卸载，双引擎 **2/2**。批次 13 将该证据补入 settings 清单。

### Core 与包体预算

按[批次 1 Core 串行验收](v3-web-baseline-7814a24.md#core-串行验收)的分组列出历史结果。批次 8 一栏只填[该批明确复跑的分组](ACTIVE.md)，其余用「未记录」标示。

| 验收记录 | unit | local | series-epoch3 | scale | date | r7-local |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 批次 1 · `7814a24` | 838/838 | 326/326 | 6/6 | 9/9 | 2/2 | 52/52 |
| 批次 8 · `6a1a33d` | 855/855 | 336/336 | 未记录 | 未记录 | 未记录 | 未记录 |

批次 1 的 scale 首轮因临时盘写满失败，更换 `TMPDIR` 后分轮通过。批次 8 构建通过，项目归档、项目目标和多标签的双引擎专项合计 8/8。

**包体预算不放宽。** [批次 1 构建与包体](v3-web-baseline-7814a24.md#构建与包体)的比较值为 **dist 4459505 B**（全部文件原始字节）和 **JS gzip 1224170 B**（Node v22.14.0 的 `node:zlib.gzipSync` 默认参数对每个 JS 分别压缩再求和，含 `sw.js`）。[批次 9 复核](v3-web-baseline-7814a24.md#core规模复验与包体)的 JS gzip 为 1,227,284 B，批次 11 回落至 1,213,860 B，批次 12 为 1,214,079 B，批次 13 为 1,214,164 B。批次 14 管理者复核为 1,215,291 B。批次 15 沙箱构建的 71 个 JS 合计 **1,216,187 B**，增加 **896 B**，距上限还有 **7,983 B**。dist 共 4,429,899 B，批次 15 管理者已在沙箱外复核 JS gzip。批次 16 在隔离目录构建，dist 共 **4,432,170 B**，71 个 JS（含 `sw.js`）合计 **1,216,907 B**，增加 **720 B**，距上限还余 **7,263 B**。

批次 17 沿用同一口径。隔离构建 dist **4,434,467 B**，71 个 JS 含 `sw.js`，逐文件 gzip 合计 **1,217,872 B**，比批次 16 增加 **965 B**，距上限还余 **6,298 B**。

## 未验收范围与发布门禁

| 范围 | 结论及原因 |
| --- | --- |
| 原生 / Tauri | 不在 Web 支持范围。原生标识、文件、通知、签名、安装及更新隔离未验收，未运行原生应用或打包。 |
| 真实云与正式数据 | 未登录、未连接生产服务。独立身份、行级访问策略、设备撤销、真实跨设备同步和灾备仍需独立验收。 |
| 真机 | 390 px 视口及触控模拟不能证明真机输入法、后台计时、系统通知或安装更新行为。 |
| 原版 UI 等价 | [迁移清单](v3-ui-parity.json)仍为 0/15 complete、15 partial、0 blocked。11 个页面根中 6 个复用，任务详情、专注、习惯、每日规划、日历 5 个只共享布局。 |
| 正式发布 | **NO-GO**。[普通检查](../scripts/check-v3-ui-parity.mjs)退出 0 仅表示登记校验通过。`--original-ui` 和 `--release` 均退出 1。原版组件与全部交互、V3 数据语义、持久化及跨平台回归证据仍不齐全，[其他发布门禁](r7-release-readiness.md)继续有效。 |
