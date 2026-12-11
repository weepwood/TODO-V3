# R7 功能完整性审计与路线 · 2026-12-11

## 1. 范围、口径与结论

审计基线 main/2dc5938；R6 8/8、Web 回归883/883（567单元、272本地、9规模、2日期、33浏览器/演示）。本轮只读代码、UI入口、测试源码、既有日志及 ACTIVE 历史，重新运行静态 parity 检查，不重跑883项、不操作真实账户、不运行原生、不发布。证据是当前实现及此前合成数据回归，而非本轮重新进行真人端到端验收。路径均相对仓库根。

状态：**完成**＝列明的有限功能在当前本地 Web 范围内有实现及直接测试证据；**部分**＝已有核心路径但仍有明确覆盖、入口或能力缺口；**缺失**＝当前可用产品路径未实现/未接入；**有意不做**＝现有明确安全或范围限制（不是永久删除需求）。缺少测试证据不等于功能缺失。服务端契约、历史隔离PG测试、真实独立部署、原生验收分别计，不混同。

结论：本机捕获→组织→计划→执行→回顾主链已经可用；当前最大产品风险是完整数据恢复、冲突恢复的人机闭环、计划生命周期与真实平台/云端验证，而非继续增加预测图表。所有六个阶段都有实现；同步/数据安全的恢复闭环尚不完整。不建议以迁移百分比或测试数作为发布唯一依据。

## 2. Parity 15项逐项核对

重新执行 node scripts/check-v3-ui-parity.mjs，退出0，0/15 verified、15 partial、0 blocked；11个页面根均有实际 JSX 复用证据，6个 REUSED、5个 SHARED_LAYOUT_ONLY（详情/专注/习惯/每日规划/日历）。普通检查通过不是 --release 或 --original-ui 门禁通过。当前 TaskEditor 登记已在2dc5938修正，无未登记的过渡TSX入口；未重标 verified。ACTIVE 顶部部分历史内容不应覆盖后续R2–R6记录。

| 模块 | 已实现或已验证但旧登记不足/过时 | 仍 partial 的实质原因 |
| --- | --- | --- |
| shell | R6任务行、导航/加载连续性与尺寸回归；详情退出/恢复有 detail-interaction、entry-loading 证据 | 全局撤销重做、命名工作模式、完整跨端/视觉等价 |
| organization | 清单默认时长/优先级/积分/日期/提醒/分组已在 CaptureDefaultsPanel 与 local 测试接入；组织跨页和分组迁移有 planning-ui 成功标记 | 自定义Emoji、完整目录/跨页跨组、清单领域删除恢复等 |
| tasks | 依赖跨页查询、R2行动建议/等待、改期单槽补偿、R6任务行触区；现有分页及局部拖放有明确证据 | 任意距离重排、复杂批量/合并、全量视图交互等价 |
| detail | 标签、检查项跨页、子任务、活动记录与保存退出均有 local、planning-ui、detail-interaction 证据；R3相对提醒已创建/预览/启停 | 相对提醒编辑/删除、完整系列绑定、链接、移动任务内专注入口、历史审计 |
| notes | 旧登记仅列缺口；TaskEditor/AttachmentPanel 具备注工作台、附件添加/下载/归档/恢复入口，附件身份及GC已有本地测试 | 附件真实上传下载链路、预览/清理UX、链接与草稿目录，不能据源码宣称跨端通过 |
| search | command-search.ts / search-adaptive.ts 已有跨页检索及过期拒绝测试；WorkspaceSettings 实际接入快捷键配置（undo/redo排除）；智能清单保存有UI回归 | 完整查询语义、历史检索、超大目录交互与跨页定位；快捷键配置不应再笼统列未实现 |
| schedule | RecurrenceControls/BusinessWorkspace 已支持复杂规则、重置时刻、排除、自动策略与系列编辑；R3相对提醒与跟进通知已有隔离测试 | 现有普通任务原位绑定/解绑、相对提醒修改/删除、实例例外及系统真实投递 |
| planning | 旧“任务栏拖放待验”“年度/历史/预测待验”已被 planning-ui 的真实坐标、图层/年历测试及local验证部分消解；R6日历列表16场景 | 原根完整等价、周历边缘误触、ICS路径与真实触摸/跨端仍须单独核实；超预算完整视图 |
| habits | R5习惯历史目标、流水、周期趋势；专注会话重规划与绑定、任务投入来源已有测试；BusinessWorkspace具兑换/退款入口 | 原版完整奖励/目标体验、历史流水、重规划来源链接、真机计时与通知；不能把兑换笼统标为缺失 |
| goals | R5贡献来源导航、R5.9面板唯一性、R6空状态及保存有 project-goals/review-goal-polish 证据 | 目标跨设备、历史快照与独立导出/原生 |
| automation | workflow 版本围栏、原子执行/撤销、历史与超限拒绝本地测试已具备 | 定时/事件触发、完整条件/动作和跨设备历史 |
| review | 旧“超预算统计聚合和大工作区性能待验”需改为R5.8 P0–P4已收口、R5.9 100k Chromium回填实测；历史习惯目标/达标趋势已有R5.4证据 | 完整报告及积分明细等仍可能安全拒绝，真实ActivityWatch与跨设备基线 |
| templates | 快速录入、确定性语法、默认值、批量与组合模板现行代码及回归；QuickCapture 已有入口，非完全缺失 | 快捷入口与主录入语义不一致、跨设备组合模板和外部原生录入 |
| settings | 默认值、主题/布局、快捷键配置、归档部分恢复与导入已接；容量保护R5.9未反映 | 完整恢复、自动备份、偏好跨设备、附件备份/原生 |
| platform | 旧登记过于笼统；AccountRoot/AuthenticatedHost/DeviceManager、transport/sync-engine、native-session 已存在，multitab与snapshot-stage隔离回归 | 独立真实云、RLS、正式身份/设备、原生通知/文件/更新等验证未通过 |

本轮只记录修订建议，不直接改 parity JSON，避免将局部功能证据误当模块等价。下一批更新剩余项时按功能证据粒度拆条，并保留未验证平台与原根条件。

## 3. 六段核心闭环：功能证据与边界

表中 local 指 tests/v3/local.test.mjs；其他测试文件均在 tests/v3/ 下。前端界面证据为真实渲染入口和已有浏览器断言，不仅仅是数据模型或组件名。

| 阶段 / 能力 | 状态 | 代码 / 界面 / 测试证据与限制 |
| --- | --- | --- |
| 捕获：主列表快速添加、连续录入、上下文 | 完成 | TaskWorkspace.tsx:316–332 + task-defaults.ts + TaskCaptureBar；回车、清单/今天/标签/优先级默认及IME保护，预览变化需再确认；local per-list capture defaults / parsed batch capture；ACTIVE templates记录及planning-ui批量实际写入。 |
| 捕获：自然语言/批量 | 完成（确定性语法） | singleCapturePreview/Command、parsedCapturePreview/Command；主列表实时识别、原文模式；ProfessionalCapture.jsx；planning-ui:358–363 输入“明天 09:30 !2 积分3”等并确认；最多50条原子批量。非通用LLM语义理解，不把未知语法强猜为日期。 |
| 捕获：全局/快捷/外部录入 | 部分 | platform/v3/QuickCapture.tsx 使用 captureTaskCommand（原文及默认值），不是主列表 singleCapturePreview；清单查询100条无续页入口，重试复用请求ID；capture-port.ts 与local capture port幂等；原生事件监听有代码，未验真实系统热键。建议统一预览与分页，非新造录入器。 |
| 组织：清单/文件夹/标签/分组/优先级 | 完成（基础） | TaskWorkspace、OrganizationDialog、TaskOrganization、TaskTags、BulkPropertiesDialog；planning-ui 实际清单颜色、跨页组织、分组拖动/删除迁移、批量属性标记；local organization、section migration、folder/tag colors、bulk priority。最多100选择/50属性事务，非完整任意批量。 |
| 组织：任务详情、子任务、检查项、回收站 | 完成（基础） | TaskEditor、DetailSupplement、TaskWorkspace；local:1915–2069 子任务分页/原子创建、检查项跨页排序/退休；planning-ui:273–286；secondary-workspaces-ui 回收站恢复；detail-interaction 草稿、版本、退出。普通完整清单内拖放，跨页跨组/任务合并仍部分。 |
| 组织：检索/智能清单/撤销 | 部分 | SmartLists、command-search、search-adaptive、TaskWorkspace；local:1204–1232 全局跨页与版本取消；planning-ui 保存筛选；操作历史已确认编辑可撤销、改期补偿与工作流撤销存在；WorkspaceSettings 明确排除全局 undo/redo 快捷键。缺统一的可撤销操作范围、重做、跨页定位与完整筛选。 |
| 计划：开始/截止/时长/日历/时间块 | 完成（本地支持类型） | TaskEditor、TaskScheduleProperties、CalendarWorkspace、PlanningWorkspace、TaskPlanEditor；local:1472–1746 锁定、时间块、容量、日历移动/resize；planning-ui 拖放与年度图层、calendar-touch-r6 16场景。绝对/命名时区只读保留是有意防止有损转换；网格密集边缘仍可能误选，使用44px列表。 |
| 计划：提醒 | 部分 | TaskScheduleProperties、reminder-service、reminder-delivery；relative-reminder-ui 创建跟随开始/截止、停启与改期；local due/去重/重启；固定浮动提醒可编辑、相对提醒缺完整原位修改/删除证据，真实系统投递/后台/休眠未验。跟进固定当地09:00为现行限制。 |
| 计划：重复 | 部分 | RecurrenceControls、BusinessWorkspace:71,184–195、recurrence.ts；local:178、659、934–971 月末/复杂规则/完成后原子推进/DST。独立规则创建编辑及生成、已有实例的完成后推进可用；TaskScheduleProperties:64–65 对未绑定任务仅引导独立规则工作区，不提供原位绑定已有任务；单次例外、历史规则迁移、自动云端调度仍缺完整产品证据。 |
| 执行：完成/等待/暂缓/下一步 | 完成（有限范围） | TaskExecutionHold、NextActionPanel、next-action.ts；next-action-ui 及 R2 文档，依赖与候选版本围栏、到期不改原计划；任务完成/恢复/积分为原子语义。 |
| 执行：专注/番茄/中断恢复 | 完成（本地 Web） | BusinessWorkspace、useFocusCycle、FocusQueueWorkspace、FocusSessionReplan、FocusHabitFinish、TaskFocusDetails；planning-ui 专注队列/连续会话/绑定/历史，running-recovery-ui、focus-habit-binding-ui；local:2257、2364 暂停与连续阶段精确时长。休息/取消不计有效投入；运行中改排采用保存并停止→新计划，而非无缝改写已冻结会话。 |
| 执行：习惯、奖励、真实计时 | 部分 | BusinessWorkspace 与 HabitScheduleSettings；local 历史目标、节律、流水、分钟贡献；secondary-workspaces-ui，R5.2–R5.4；兑换/退款入口及钱包事务已存在；原生休眠、后台通知、真机长期计时未验，完整奖励目标体验和跨日流水未完。 |
| 回顾：基础统计、趋势与报告 | 完成（有界） | StatisticsWorkspace、ReviewWorkspace、statistics-aggregate/partitions/evidence、review-partitions；statistics-evidence-ui、review-partitions-ui、analysis-workspaces-ui、scale 9/9；P0–P4精确聚合/分页/独立拒绝、R6口径披露；当前批次与不可用不作零。 |
| 回顾：历史基线、项目归档、目标 | 部分 | plan-baseline.ts、project-archive.ts、ProjectGoals、GoalsWorkspace；plan-baseline-ui、project-archive-ui 实际下载和重载、project-goals-ui、review-goal-polish-ui；冻结每日基线、周期对照、Markdown/JSON及历史目标已接；完整报告/打印/快照等仍可能超预算，跨设备历史、独立目标导出未完。ActivityWatch软件/AFK合成UI已验，真实桌面采集未验。 |
| 同步：本机事务、离线、跨标签、冲突保全 | 完成（本地与模拟传输） | repository、sync-engine、indexeddb、snapshot-stage、auto-sync；local:83–113、157、308、377、805、848等事务/幂等/重启/冲突证据；multitab-ui 2/2、snapshot-stage-browser、index-lifecycle-browser；拒绝队列不静默删除，TaskWorkspace:613/671 有归档冲突及查看原操作/预测内容。 |
| 同步：用户冲突恢复及真实设备 | 部分 | AccountRoot/AuthenticatedHost/DeviceManager、transport.ts；现有界面能恢复权威数据并保留原操作，但冲突详情仅JSON，没有字段对照、逐条安全重试/手工重建向导；已确认编辑有限撤销不能替代冲突恢复。独立云认证/RLS/设备撤销、真实跨设备端到端未验。 |
| 数据安全：内容导出与部分导入恢复 | 部分 | ContentArchivePanel、ArchiveImportTasks、ArchiveRestoreFields、content-archive.ts；local:1890、2070–2160校验、关系、选择、去重、事务回滚；设置可导出当前可见业务含未同步修改、SHA-256校验；100000行/24MiB拒绝部分导出，最多50项导入，仅普通待办标题/备注/优先级，选择性恢复同空间相同身份的三字段。归档未加密，不含队列、冲突、附件二进制或偏好。未找到本轮基线中对应完整内容归档导入恢复的独立浏览器端到端断言，不能将本地测试当UI验证。 |
| 数据安全：完整备份/恢复/附件 | 缺失（完整恢复）/部分（附件） | ContentArchivePanel:55/64 明示不是数据库备份、完整恢复未接入；AttachmentPanel:16–26 可添加下载归档/恢复，单文件10MiB；attachment-service/transport/cache 与local退休/GC证据。缺完整可验证恢复、自动备份历史、二进制备份及大工作区导出恢复；不得覆盖原空间或直接重放历史操作。 |
| 数据安全：容量保护和危险路径 | 完成（限定）/有意不做 | storage-pressure、index-maintenance；R5.9 80/90%保护与恢复，十万级隔离Chromium12/12索引就绪；权威写入不因保护主动阻断、不自动删除数据；原生和真实云操作当前禁止，不扩大查询预算或伪造缺失统计。 |

## 4. 差距优先级与 R7 建议路线（最多6项）

评分是审计判断，不是用户调研：价值 V=1–5（5=数据安全/主要工作流阻断），成本 C=1–5（5=多层协议/跨平台/迁移）；优先分 V/C，涉及不可恢复数据的P0不因成本高而降为可选；成本为相对复杂度，不是承诺工期。排序按分数，安全及发布门禁单独标注。每项先复用现有命令/组件，先做最小合成测试；不隐式扩大发布授权。

| 顺序 | 差距 / 价值 | V/C | 建议与完成条件 |
| --- | --- | --- | --- |
| R7-01 | 归档与冲突的现有路径端到端验收（P0） | 5/1=5 | 首先建立隔离恢复演练：导出、校验、同/异空间导入、冲突保留、重启、失败/容量拒绝；先确认实际界面可达，补齐浏览器证据；登记旧parity条目，不造新数据层。 |
| R7-02 | 全局捕获一致性（P1） | 4/2=2 | 复用主列表确定性解析/原文切换/日期变更确认，快捷清单支持搜索续页，保留请求ID与IME；桌面/移动与重试断言。 |
| R7-03 | 计划生命周期（P1） | 5/3=1.67 | 优先相对提醒编辑/撤销或停用策略、任务原位重复绑定的产品语义；版本围栏、历史不可变、DST与离线冲突测试；若需要同步新命令先设计契约，部署另批授权。 |
| R7-04 | 可操作冲突恢复与安全备份（P0） | 5/4=1.25 | 按字段显示权威/本地意图、版本及重建预览；不得自动重放旧命令。设计独立、版本化、可验校验的导出/恢复方案，先在空白隔离工作区演练；保留附件/身份/待同步证据与原空间。大数据分块、加密、自动备份分阶段，不把当前内容归档称全量备份。 |
| R7-05 | 日常组织/执行/回顾收尾（P2） | 3/3=1 | 按真实阻断选一小批：有限撤销反馈、跨页定位、移动详情专注、完整报告可用性；优先解决实际使用路径，不做任意批量扩容、新图表或全局撤销重做架构重写。 |
| R7-06 | 发布前验证门禁（P0，清单而非发布） | 5/5=1 | 完成下节证据及授权核对；独立云与原生不因本地Web测试通过而跳过。 |

建议先执行01→02→03，若01暴露数据丢失/不可恢复风险则立即将04前移。05按试用反馈裁剪。06与开发并行维护检查表，但本轮不执行。保留R5.8完整报告/容量上限、WebKit网格边缘触摸、真实云与原生的已知限制。

## 5. 发布前验收清单草案（未执行、非发布授权）

- [ ] 产品：合成任务从捕获到完成、回顾、归档恢复单一真实路径，桌面/移动、键盘/触摸、空白/错误/取消/重载；明确每项支持与不支持的功能。
- [ ] Web：重跑当前883基线及新增R7测试，TS/契约/静态parity/生产构建/演示预算通过；原始失败与复验独立记录；独立检查 --release / --original-ui，所有partial须经明确产品范围决策，不自动提升 verified。
- [ ] 数据：隔离空库恢复演练、损坏/版本/重复导入拒绝、附件完整性、待同步与冲突保全、失败原子性；十万级真实IDB及容量保护，WebKit长期回填、资源竞争/持久profile/迁移风险。
- [ ] 独立云（需授权）：单独测试项目的PG迁移/回滚、RLS、设备隔离与撤销、重复/提醒调度、跨设备并发/离线重连、备份恢复与日志；不接原TODO生产Supabase。
- [ ] 原生及PWA（需授权）：独立身份/存储路径/更新源/回调、macOS/Windows/Android/PWA真机、文件附件、通知/休眠/系统时钟、安装与升级回滚；不运行历史发布脚本。
- [ ] 发行准备：版本说明、能力边界、数据安全警告、隐私与权限、回滚策略、独立发布授权；只在明确确认后部署/发布，不因打勾自动发布。

本轮未改生产代码、测试、迁移清单或依赖；只新增本审计文档。未声称当前版本达到 Beta 或正式发行条件。

## 6. R7-02 首轮隔离验证（2026-12-11）

全局快捷录入与主列表共享单行确定性解析、意图指纹、原文切换及预览。清单/标签有界搜索续页、跨日变化确认、IME组合事件阻断、同请求重试已接入；默认清单空值回调缺陷修复。Chromium/WebKit × 1440/390 4/4组合，每组5任务、5待同步操作、重复0；历史927+新增专项1=928/928，静态门禁通过（parity仍partial），详见ACTIVE.md。自由文本清单/标签推断、原生全局热键、真机输入法、跨重启草稿重试、真实云仍不在本批验收范围。R7-04生产门禁不变。

## R7-03 首轮隔离复验（2026-12-11）

提醒：固定浮动时间此前会隐式选DST重复小时的首次瞬间，现与相对提醒统一拒绝不存在/重复本地时间；明确指定时区的两个绝对瞬间均可保留。24小时任务补发窗口、当日习惯/跟进、持久去重与投递复核仍沿用；原位相对提醒编辑保留ID、历史、启停状态，陈旧版本拒绝。外部成功但本地回执失败、休眠/后台/跨设备、真实通知、删除/撤销仍待验或设计。
重复：固定/复杂月度及排除、完成后原子推进、系列版本与既有实例保留已有实现；本轮未修改，原位绑定、单次例外/跳过、历史规则快照、真实服务端自动生成仍待实施/验收。
实测：确定性3/3，双浏览器双宽度4/4，统一930/930（新增2项，非重复计数）；静态及构建门禁通过。详细证据见ACTIVE.md及/tmp/todo-r703/。未开放生产门禁。

## R7-03 系列操作现有协议范围复验（2026-12-11）

手动固定系列单次排除及后续生成已接UI，已有实例保留；现有任务编辑只改实例，生成版本及当前规则明确区分，不冒充完整历史规则。确定性2/2、双引擎双宽度4/4、全量932/932；具体证据见ACTIVE.md。原位绑定、权威不可变规则快照、自动/完成型跳过仍未实施，扩展建议和开放门禁见 r7-series-lifecycle-design.md；未扩同步命令或部署。

## R7-05 / R7-06 最终隔离核对（2026-12-11）

有限撤销弹窗反馈与跨页搜索点查详情已关闭限定缺口（双引擎双宽度4/4）；不承诺全局撤销重做或任意分页位置滚动。移动详情专注入口、完整报告超预算、其余产品/协议/真实环境门禁见 r7-release-readiness.md 的15模块逐项矩阵及发布、回滚清单。全量933/933（新增1项）；普通parity与CSS、TS/契约/构建/diff通过，严格 --release / --original-ui 均退出1，15 partial。正式发布 NO-GO，未降低断言或预算，未开放生产备份或发布。
