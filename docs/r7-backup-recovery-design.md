# R7-04 · 完整工作区备份与恢复设计

日期：2026-12-11；设计基线 main/50eb270。状态：设计待实施，不是已交付能力。仅独立 V3、隔离合成数据、离线本机 Web；SQLite 作为契约/故障测试后端，不代表原生验收。不操作 V2、真实 Supabase、账号凭据、部署或发行。本轮仅新增本文。

## 1. 问题与原则

依据 AGENTS.md、ACTIVE.md、feature-audit-r7.md、recovery-acceptance-r7.md：R6 Web 基线 883/883；R7-01 本地演练 5/5、界面两引擎 2/2，非完整恢复通过。8 条业务实体导出准确但只复制 2 个普通任务的 3 字段；项目目标 1→0；两场景共 4 条被拒及后续操作证据可在本机重启后读取，归档不含证据；重建后仍阻塞导入。对应 REC-01/02（P0）和 REC-03/04（P1）。完整备份必须能独立恢复，不以现有内容复制冒充。

- 保留旧 content-archive.ts 的 todo-v3-content/v1（24 MiB、100000 行、50 项命令限制）；新入口叫「工作区备份」，旧入口叫「内容归档/复制」。不放宽原同步、报告或命令预算。
- 逻辑备份，不复制数据库物理文件，不把派生缓存当真相；全域对账，不遗漏未知权威记录；不隐式连接云、不重放旧设备操作。
- 默认恢复到新的隔离本机工作区，覆盖与合并均需明确选择；任何错误、取消或掉电只留下不可见候选，当前可用工作区不变。

### 1.1 现行契约与关键缺口

contracts.ts 的 EntityRow 联合类型是实体注册表起点；repository.ts format:5 的 meta 含 cursor/sequence/viewVersion/pendingCount，scope 为 [workspaceId,deviceId,generation]。confirmed 与 view 分别代表确认镜像及含预测的可见镜像。contentImage 逐页检查 viewVersion 但累积全部 rows，不能作为新备份流；viewVersion 也不能覆盖每种回执、偏好和附件变更。snapshot-stage.ts 与 image-generation.ts 已有候选、分页、active/retired 指针；然而仅 confirmed/view/派生/钱包等前缀受 imageTransaction 映射，meta、outbox、identity、history、conflict、project-goals 等是共享键，publishSnapshot 还会 rebase 本地队列并清理旧镜像。**不得直接拿它做历史恢复或回退 cursor**。复用分段写、候选隔离、事务等思想及验证器，不复用其同步发布语义。

RecordStore.transact 只保证单 scope 内事务；attachment-cache.ts 是独立 IDB（owner/workspace），UiPreferences 是独立适配器。不能声称跨数据库/localStorage 原子事务存在。web-session.ts 有共享会话 lease、sync/delivery 独占锁、foreground/maintenance 协调和 BroadcastChannel；恢复还需持久化 fencing，不能仅靠广播或暂停按钮。

## 2. 备份契约（建议 v1）

新格式标识 todo-v3-workspace-backup，扩展名 .todov3backup；与 local format 5、同步 epoch 独立演进。第一版采用未压缩 UTF-8 NDJSON 记录帧（LF，禁止 BOM/重复 JSON 键/非法 UTF-8），附件为定长分块 base64 帧；不采用全文件 JSON 数组或 ZIP 解压路径。具体 byte codec/golden vectors 在第 2 批冻结。按 UTF-8 字节及显式长度编码，不依赖平台对象枚举或 locale 排序。

| 帧 | 内容 |
| --- | --- |
| header（唯一首帧） | magic/formatVersion=1、backupId(UUID)、createdAt、producerVersion、source workspace/device/generation（非认证）、source cursor/sequence/viewVersion、captureEpoch、profile=full-local、sectionSchemaVersions、requiredFeatures、来源范围（本机可见/确认数据，非云端全集） |
| section / record | 固定 section 顺序、section version、连续序号、逻辑 key、kind、payload；记录按 section + key 的 UTF-8 字节顺序，无重复；显式空 section 也要写 |
| binary-chunk | 附件实体 ID、chunkIndex、decoded length、base64、chunk SHA-256；由 manifest 绑定总长度和原文件 SHA-256 |
| section-end | section 名、实际记录/二进制块数、payload 字节数、section SHA-256（原始规范帧字节含 LF） |
| footer（唯一末帧） | backupId、所有 section 清单与逐 kind 数量、总帧数/字节数、前序所有字节 SHA-256、完整标志；footer 自身另有去除自哈希字段后的规范 SHA-256；EOF 必须紧随末帧 LF |

使用严格且长度有界的 canonical 编码（复用 contracts canonical 之前须验证数值/Unicode/键排序一致性），所有数值遵守已有 counter 字符串与安全整数规则。对 raw bytes 做增量 SHA-256（WebCrypto digest 非增量；评估经审查的流式实现，不能自创密码算法）；每 section 及全局同时校验；不允许只比 footer 声明数量。导入对实际帧序号、字节、记录数、摘要、唯一键逐项核验，禁止未知必需 section、缺失/多余 section、尾随字节、顺序错乱。SHA-256 检测损坏，不证明作者身份；攻击者可重算摘要，仍须通过完整领域验证，不能宣称防恶意篡改的真实性。

### 2.1 全域覆盖清单

| section | 数据及保真要求 |
| --- | --- |
| confirmed/entities | 全 EntityRow 联合：Task/List/Catalog（文件夹、标签、分组等）、Checklist、Reminder、Calendar、Series、Habit/Checkin、Focus、Reward/Redemption、SmartList、Template、Field/FieldValue、Attachment、TaskTombstone/ChildTombstone；每个 kind 枚举完整，含状态、revision、时间/时区、软删/墓碑、业务唯一键、全部关系和历史字段 |
| visible/entities | view 作为本机尚未确认意图的独立逻辑镜像；与 confirmed 按 ID 对账，不能将两者合并后丢失差异 |
| pending/evidence | outbox 顺序、operation、at、receipt、blocked、beforeEdit、完整预测实体及引用、原 cursor/sequence、原设备/epoch、identity/finished 等保留的幂等证据；tail/batch-lock 仅验证活跃队列一致性，不恢复为可发送锁 |
| conflict/evidence + disposition | conflict、prediction 实体、history 中关联证据、来源 scope/原操作 ID 与指纹；处理状态和尝试日志独立版本化，原始证据字节不可改 |
| local/domain | project-goals（含历史失效关联）、bundle-templates、workflow-config/run、plan-baseline、project-archive、observed-task、现存操作/通知历史、其他用户可见的本机事实及保留的历史。保留现有保留策略下实际存在的历史，不声称恢复已清理历史 |
| preferences | 按账号/工作区白名单导出外观/主题/布局、快捷键、默认任务属性、计时周期、日历图层等用户配置；逐键 schema 校验及 ID 映射，明确缺省与未设置；无关账号/设备不扫描 |
| attachments | 全实体清单与可读二进制（包括仍应可恢复的归档附件），逐文件 size/hash，原始文件名仅元数据；禁止路径解包。缓存缺失/损坏不得伪造；full-local 若任何要求恢复的二进制缺失则拒绝完成，可另做明确不完整的证据导出但不可标 full |
| excluded / rebuild | search/browse/planning/statistics/review/P0–P4 索引、钱包投影、进度游标、临时锁/fragment/snapshot 候选、维护退避、缓存、认证/会话/token、OAuth/设备密钥/系统授权、外部 ActivityWatch 原始数据不导入；通知投递去重历史保留为证据，禁止历史通知重新投递 |

实现前以 repository 各 put/remove 前缀、实体 union、偏好白名单、附件 API 生成覆盖登记（每键族唯一 owner/codec/引用策略/排除理由）；未知逻辑持久族或新 kind CI 失败，运行时遇到未分类用户数据拒绝 full，而非静默遗漏。现存历史目标/基线允许已退休或缺失的历史引用，记录 missing/historical 状态与原 ID，不强行链接新实体；活跃关系须满足现有领域约束。若附件缓存仅支持活动 manifest、无法读归档字节，须增加经验证的本地读取适配器；不得拉取真实云补齐。当前每附件 10 MiB、缓存每 scope 50 MiB/每任务 20 个限制仍存在。

### 2.2 一致捕获、流式预算及演进

获取专用 maintenance/recovery 独占会话门禁（跨标签、同步、快捷捕获、后台计时/提醒、偏好及附件写者均纳入），等待已开始事务结束并捕获完整源标记。候选首版可在整个流式导出期间冻结业务变更；保留取消，不伪造可编辑状态；或先在独占期间复制一致候选再释放，需额外容量。每页短事务读取已锁定逻辑 scope，校验 active generation、meta、独立 evidence/preference/attachment revision 与 durable captureEpoch；导出前后再核对。没有覆盖全部写者的可靠 fence 就拒绝完整导出。不能跨 IDB 事务 await 文件 IO/hash。

逐帧读写、背压、分页最多 200 记录且目标页 2 MiB，超页记录单独处理；初始设计单文本帧硬限 32 MiB（需核对现存聚合历史记录边界，必要时按逻辑条目无损分片并重新冻结 codec），附件块 256 KiB，最多 1 页输入、1 页候选、少量哈希状态；不构造 100k Map/全文件字符串/Blob、全量 Promise 或递归图。导入 staging 中用持久 key 索引查重、查引用/业务键，图验证用磁盘标记/显式有界队列（父子/依赖/重复实例环），分页对账及取消点。worker 可分担解析/hash，主线程只处理有界进度/预览。

初始实验预算（待实测，不是已支持规格）：每 section 及全局限制，实体+证据总逻辑记录上限 2,000,000、文件 2 GiB、单文本帧 32 MiB、工作缓冲常态目标 ≤32 MiB（异常大单帧峰值目标 ≤128 MiB，不含引擎基线）；100k 任务加专注/打卡/历史和确认+可见双镜像必须纳入，不能只测试 100k 总行。记录实测峰值 JS heap/进程内存、事务耗时、暂停时间、磁盘高水位、失败阶段；未能可靠测量的平台注明，不以估算冒充实测。硬限先校验再分配；实际预算不满足即拒绝，不截断。

优先文件流 sink（支持时使用 File System Access）；否则验证 OPFS/worker 暂存并以可验证的有界文件交付方式导出。若浏览器只支持整 Blob 下载，则仅为小文件提供独立严格预算的降级，超过预算拒绝，不宣称跨浏览器十万级导出。输入 File.stream 或 bounded slice；不可用可移植 sink 的 WebKit 是明确验收风险。未完成文件无有效 footer；输出关闭后校验完整（覆盖前保护文件必须读回验证）；失败删除临时文件或明确提示不完整。导入断点记录 backup digest、section/offset、计数、候选 ID、事务进度及 fence；重启重新校验文件和已暂存块，不能信任用户可改的 offset；不具备安全续读时从头重试。

只支持显式注册的 (formatVersion, sectionSchemaVersion)；已知旧版经纯、确定、可对账的逐步迁移到当前逻辑 schema，保存原摘要及 migration trace；不改原文件。未知必需 feature/未来版本/语义丢失拒绝。新增可选 section 也须由读者明确理解忽略语义，full 恢复不容许忽略用户数据。旧 content/v1 不升级为完整备份，仅走原内容导入。golden fixtures 跨版本、坏版本与历史回退拒绝独立验收。

## 3. 恢复模式与提交边界

| 模式 | 用户可见语义 | 身份、版本及操作 |
| --- | --- | --- |
| 整区恢复 · 新空间（默认） | 完整重建备份时的本机可见业务、历史、目标、设置及证据；源和现有空间不动 | 新本机 workspace/device/generation，不继承授权；业务 ID 在空命名空间内保留，workspaceId 改写；来源 confirmed、cursor/revision/历史作为不可变证据 |
| 整区恢复 · 覆盖 | 以备份替换当前本机空间的可见内容；确认页列出将移除/变化的记录、待同步及冲突数量 | 仅本机隔离空间；创建新的物理 generation/数据命名空间，旧空间完整固定至可回滚；不把历史数据写回当前云权威 |
| 合并导入 | 将选定的完整关联闭包复制至目标，目标未选择的记录、历史、设置不受影响；不是还原旧版本 | 新实体身份、目标侧版本，记录来源映射；不同或冲突的业务键必须显式处理；整个已确认计划一次可见发布，不执行旧操作 |

所有三模式先检验完整文件，再构造候选（包括完整性、领域、关系及业务唯一键验证），最后一次短事务发布。首个实现仅支持新隔离空间；后续覆盖及合并分批实现，未完成前 UI 不显示可用入口。已连接或可能重连真实权威的空间禁止覆盖及整区合并；需要独立服务器协议、设备撤销与 epoch/版本迁移的另立设计、授权和测试。本地恢复空间 transport 必须永久禁用，不能因网络回来自动同步；未确认数据不能变成云端已确认的声明。

### 3.1 ID、引用、版本和执行状态

- 新空间中保留原实体 ID、createdAt/updatedAt、revision、墓碑及全部业务关系（仅改写活跃记录 workspaceId）；可见镜像作为离线恢复基线，源 confirmed 独立可查询，未确认/冲突来源和原值原封存证，不把 pending/outbox 填入活跃发送队列。UI 标记「来自备份的本机恢复基线」，显示原确认与未确认差异。禁止将原 receipt 当新设备回执。恢复基线 revision 与原值逐项对账；新本机 scope 的 cursor/sequence 由独立离线实现初始化（建议 0），只能单调前进，源 cursor 不进入同步游标。历史 revision 只读；新命令按目标当前 revision 递增。
- 合并先计算选择的引用闭包（父子、依赖、标签、清单/分组、重复系列与实例、计划、专注/习惯贡献、奖励/兑换、字段、附件及目标等）；界面解释自动纳入与无法独立拆分的记录。按 (source workspace, source entity ID, target lineage, kind) 生成稳定新 ID，复用现有 archiveImportId 的域分离思路但用新 namespace；持久映射，校验碰撞/墓碑，不用名称猜匹配。相同来源且规范内容相同可明确跳过；不同内容的既有映射默认阻塞，用户选择保留目标或另行生成独立复制分支（完整闭包重新映射）；不按时间戳覆盖。不允许仅以 UUID 相同认作同一对象。新导入业务记录建立目标侧初始 revision=1，生命周期、历史事件/冻结值及原版本另保存为来源证据；若现有领域约束不能支持该类型的复制，拒绝该计划，不丢弃字段。积分/习惯流水、重复业务键、运行中专注等必须按整组关系验证，不能造成重复计入。
- 引用映射由 schema 逐字段声明，包含嵌套命令/历史模板的活跃引用、目标 taskIds/listIds、设置默认清单、附件 taskId 等；历史原始 operation/receipt/prediction 不改写，展示时通过映射找到当前对象；记录映射和原指纹。禁止全字符串替换。保留已失效历史引用，不复活墓碑；活动缺失引用、环、重复业务键一律拒绝。合并的设置默认不应用，允许单独勾选安全偏好；历史/证据按来源去重并只读归档，不合并到现有幂等队列。
- 运行中的计时/提醒/自动化以原冻结状态作为证据恢复，候选发布时不得触发计时继续、历史提醒或工作流。将活动会话标为待人工恢复（显式恢复层状态，保留原业务字段），用户以当前版本选择继续/结束，计算时不得把备份间隔自动计为投入。若现有模型无法支持无损隔离运行态，则该模式拒绝而非隐式改写。历史时间、时区、DST、冻结基线不重新计算为当前日期。

### 3.2 物理原子性与回滚

采用新恢复协调层 + 全 scope generation（不是只扩展 imagePrefixes）；预置候选实体、meta、证据、目标、设置及二进制至全新不可见 scope。附件另库按候选 scope 暂存，设置迁入可事务提交的 generation-scoped 权威配置（旧 localStorage 仅迁移来源或可重建镜像）；所有外部资源完成写入/读回 hash 后才在一个本机事务中 CAS 发布权威根指针（含 logical workspace→active physical scope、backup digest、restoreEpoch、目标 fence、资源清单及 rollback root）。根指针所在 store 必须支持原子 CAS 并作为所有读取入口的唯一真相。若现有 account-host/guest 初始化不能选择该根指针，先改契约并验证；禁止用多个非事务性 active 指针拼接。候选附件、设置不能通过旧空间读取或清理；发布前关闭候选写者并验证 sealed 状态。读取者只绑定一个 root，在任何阶段不能混读；异常发现已发布资源缺失时进入只读恢复错误并提供回滚，不回退到半套数据。浏览器驱逐造成的跨库物理丢失不由事务保证，外部已校验保护文件为独立恢复手段。

状态：idle → inspecting → verified → planning → staging → validated/sealed → committing → committed → rebuild → ready。任何发布前失败 → aborted（可安全续读或分批清理候选）；发布事务失败仍指向旧 root；掉电重启读取 durable journal 和 root 决定继续/清理，不依赖 UI 内存。若提交成功但 UI 超时，按 restoreId/根标记幂等返回已提交，不能再次执行。提交后取消改为显式回滚，不混同普通撤销。

覆盖或整区合并前强制自动生成目标 full 保护快照（包含原设置、待同步、冲突、附件），持久化并读回完整校验；覆盖需要独立保存到用户选择的文件位置且验证成功，不能只依赖同一浏览器存储。文件交付无法验证、容量不足、快照缺失、用户拒绝保存则不允许覆盖；新空间无需替换旧 root。保护快照与被替换 root 固定，现有 collectRetired 不可回收；至少保留最近一次成功恢复的旧 root 直到用户明确删除或下一次已验证保护快照可替代且用户确认（不得自动删唯一恢复点）。候选+当前+保护+派生重建的容量预算先评估；参考 R5.9 的80/90%容量保护及实际 QuotaExceededError，估算非保证，实际失败事务回滚。不能为腾空间自动删除权威数据、证据或保护文件。

确认页显示来源/时间/hash、模式、目标名称、按 kind 增删改、未确认/冲突/附件缺失、设置差异及保护快照位置；覆盖要求再次输入目标名称并确认。确认绑定 backup digest + 目标 root/restoreEpoch + 数据/evidence/settings/attachment revision，任一变化使计划和确认失效。获取排他的 session lease（其他标签须关闭或结束会话）并在每个权威写事务验证持久 restoreEpoch/active root；过期旧 writer 不能在发布后写旧或新空间，未知旧客户端无法 fencing 时拒绝。维护/同步/投递与恢复串行，发布后所有标签重开应用、重置缓存/分页 token/搜索 hint；viewVersion 单调或使用复合 restoreEpoch+viewVersion 防 ABA。回滚同样 CAS 切回保留 root，但分配新的 fence，显示恢复后新增修改将失去，先保存当前保护快照；不降低同步 cursor 或原地覆盖旧 scope。

### 3.3 派生索引及完整性

候选验证复用 validateRow、relationshipError、businessKey、项目目标/本机契约和 staged validation 规则，增加全域闭包、环及逻辑版本校验；不能借 bootstrap 跳过产品恢复入口。发布时仅允许权威记录与必需基础查找一致；派生 wallet 由事实精确重算，不能沿用旧余额。索引按新 root/版本全部失效并复用 R5.9 12 族维护（search/browse/planning/taskFocus/session 等基础优先，统计/预测/回顾高级可延期）。缺失索引走既有有界正确 fallback 或明确不可用，不显示假零、不承诺十万级瞬间就绪。发布后逐实体/字段/关系/版本及来源对账完成才显示「数据已恢复」，索引单独显示重建进度；实际查询、统计/积分/习惯贡献与完整性 fixture 对照。失败不暴露半候选；已成功发布后索引异常是降级而非回滚权威数据。

## 4. 冲突证据生命周期与界面

现行 discardRejected 将 terminal rejection 后全队列保全至 conflict/history/prediction，再恢复 confirmed；archiveRestoreStatus 和两个归档命令按 conflict: 是否存在硬阻塞。新设计保留这条队列安全边界，拆分不可变证据与可变处理状态，不能以删除 conflict 解决门禁。每条证据键为 source scope + operationId，附 canonical digest；旧记录无状态时迁移为 open（不得推断为已解决）。多实体操作及因果组保留 predecessor 链，支持分页。状态及尝试日志写事务中使用独立 revision CAS；状态改变同步更新未处理索引/计数，索引未就绪保守阻塞。

| 状态 | 转移与约束 |
| --- | --- |
| open（未处理） | 可查看、选择放弃意图并明确确认 → resolved-discarded；可生成新命令预览 → planned；恢复的待同步证据也从 open 开始，accepted-but-unconfirmed 明确显示不确定 |
| planned | 保存临时计划、当前权威/恢复基线版本；取消、目标变动 → open；按新 operationId、当前 revision、既有领域命令/事务提交 → resolving（同时登记新命令身份） |
| resolving | 等待新命令达到现有确认语义（本机独立模式为本机原子提交）；失败/拒绝 → open 并留新证据/尝试原因；确认后 → resolved-rebuilt，记录新操作与 receipt/本机提交证据，不伪造确认 |
| resolved-rebuilt / resolved-discarded | 终态保留理由、时间、处理人本机身份、目标版本与尝试链；可显式重新打开为 open 并记事件；不得改原证据 |
| archived | 仅已解决记录可归档，保留原终态、证据及日志；可取消归档回原终态或明确重新打开；归档不是删除 |

门禁：现有归档复制/属性恢复仍要求 pendingCount=0、无活动拒绝/未决因果组、无 open/planned/resolving、目标 fence 有效；历史 resolved/archived 不再阻止。检查与实际写入同事务，不能只改 UI。只有用户确认放弃或新命令确实完成才解决，不能用字段相同/按钮点击猜测；历史冲突从备份恢复时保留已解决状态，但若合并无法验证终态关联，作为只读历史显示并说明来源，不生成活跃待重放操作。新隔离空间允许保全未决证据并恢复数据，之后通过处理界面重建；覆盖/合并若目标有未决，先解决或保存保护快照并明确进入独立恢复空间，不能绕过原有活动同步门禁。

界面复用 Settings > 本地数据、现有 ContentArchivePanel、Modal/SettingsGroup、冲突入口及字段组件，不新建设计系统：备份（范围/隐私提示→选择文件→进度/取消→校验结果）；恢复（选文件→校验→模式/目标→逐类数量与差异→确认→进度→结果/回滚）；冲突中心（未处理/已解决/已归档、分页）→ 权威当前值/源确认值/本地预测值三列或窄屏纵排，显示原命令、版本、时间、依赖及失败原因，字段差异优先、原 JSON 渐进披露 → 选择当前版本重建或保留当前/放弃原意图 → 预览、确认、真实状态反馈。删除/重复实例/多实体命令走对应既有领域预览；无安全重建命令则提供手动新建/编辑入口及显式确认关联，不支持自动重放。按钮具键盘/触摸与忙碌状态，取消/重载显示真实阶段；不可恢复部分不显示成功。

## 5. 安全、隐私与兼容边界

备份含备注、历史、删除内容、冲突、附件和设备来源标识等敏感数据；导出前提示全量范围、无加密时任何持有者可读、建议离线安全保存；不自动上传、无云依赖、无遥测/日志正文/密码，文件名不含任务标题/账号。导入只接受用户主动选择的本地文件；扩展名/MIME 仅提示，magic、schema、严格 UTF-8/长度/hash、业务校验及目标身份预览才是门禁；所有文本按文本渲染，不执行命令/HTML/脚本/路径，附件下载沿用安全策略。预览来源为自述，不能冒充可信签名；明文被攻击者重算 hash 的结构合法篡改无法仅靠 hash 判定，明确告知不可信来源风险。损坏、截断、校验错、非法引用、未知版本、容量/权限失败全部拒绝发布，无部分写入目标。

可选本地加密（后续独立 envelope version，不强制）：评估 WebCrypto AES-256-GCM 分块认证 + PBKDF2-SHA256（独立随机 salt、版本化迭代参数，实测设备耗时；Argon2id 需额外审查依赖和内存预算）。每文件独立密钥、唯一 nonce（随机前缀+单调块序号，禁止重用/计数溢出）、AAD 绑定版本/文件标识/序号/长度，末块认证及完整明文 footer 同时校验防删除/重排；密文头仅含 KDF 参数及必要标识，明文业务清单也加密；KDF 参数先做上限/下限检查防资源耗尽。口令不存储、不传输、无找回；错误口令/认证失败拒绝、清理临时数据。不要宣称保护已解锁设备、恶意本机程序或用户口令泄露。未通过标准测试向量、跨浏览器及密钥/nonce 审查前不开放加密开关；明文导出必须明确同意；加密快照使用用户提供口令，保护文件未验证不得覆盖。

## 6. 分批实施与退出条件（R7-04）

| 批次 | 范围 | 退出条件与主要风险 |
| --- | --- | --- |
| 1（本轮） | 设计、审计、约束 | 本文；不改生产/测试/依赖。实现前审查方案，不标 REC 已解决 |
| 2 | 逻辑注册表、格式 codec、全域流式导出/检验、fixture | 全域 golden、逐 kind 对账、未知族拒绝、目标和证据纳入、附件 hash/缺失拒绝；100k 真实双引擎导出可行性与内存/文件 sink 验证。风险：偏好/附件一致捕获、WebKit 流式下载 |
| 3 | 隔离新空间恢复与 root/fence、候选事务、派生重建 | 全实体/字段/关系/版本/设置/历史恢复对账（包含未确认与冲突保全但发送队列0）；重启/故障注入/100k/容量；SQLite 与真实 IndexedDB 双引擎。REC-01/02/04 可在此范围具备证据；风险：跨 store publication、旧 writer、运行状态 |
| 4 | 冲突处理状态机、重建/归档 UI 与门禁 | 新操作身份及当前版本、失败重开、旧证据不可变、已解决可导入、未决仍阻塞、双引擎端到端；REC-03 收口。风险：因果组与异步确认 |
| 5 | 覆盖保护/回滚及合并导入 | 自动保护文件验证、原 root 固定、恢复后回滚及回滚前保护；映射闭包/去重/业务冲突/积分不重复、全部或无、并发围栏；独立本机空间限定。风险：空间与原子根设计、复杂业务复制 |
| 6 | 大规模收口、可选加密与安全门禁 | 100k+持久 profile 完整往返、容量/崩溃/重启、双浏览器 UI、格式演进、安全审查、883 基线+新增全量；加密若未通过单独保持禁用，不影响明文明确范围的验收。记录剩余 PG/原生/真实云门禁，不发布 |

每批先写独立合成 fixture/测试再接产品入口；不一次性重写 repository、同步或 UI。实际分批可按依赖调整（批2先完成全域覆盖清单及预算验证，批3前必须通过 root/fence ADR/故障实验，批5前必须通过批3原子性）。本方案新增协调层/逻辑格式/状态机为必要架构决策，不代表已实施；具体 SDK/哈希依赖、文件 sink、KDF 参数和容量预算均需评估后锁定。独立本机恢复的产品入口和身份生命周期为首个实现风险，若无安全隔离入口先完成基础契约，不接真实云替代。

### 6.1 对账与故障测试矩阵

| 验收族 | 合成覆盖 | 通过标准 |
| --- | --- | --- |
| 数据保真 | 全 EntityRow kind、已完成/删除/墓碑、复杂关系、奖励/兑换/积分、时区/DST、专注周期/习惯历史、目标与全部本机族/偏好、活动及归档附件 | 每 section/kind 数量一致；逐记录 canonical 比较（仅允许登记的 scope/ID/版本映射），关联边和业务键一致；原证据 digest、附件字节 hash 一致；已删历史不复活 |
| 版本与证据 | 双设备同版本编辑/删除、未确认接受、后续依赖队列、历史冲突、已解决/归档 | 原 operation/receipt/预测逐项比对；恢复前后来源版本一致；无旧命令发送、无新设备伪造回执；旧版/未知 epoch 拒绝 |
| 数据完整性 | 单字节变更、坏 hash/计数、截断各 section、尾随内容、重复键/帧/ID/业务键、非法 UTF-8、超限、伪造但重算 hash 的非法领域记录、缺引用/循环、未知 schema、附件损坏 | 每类明确错误；目标 root、全部权威/证据/偏好/附件映像完全不变；结构合法且重算 hash 不宣称可检测来源伪造 |
| 原子性 | 每阶段取消/断电/关闭/事务失败/QuotaExceededError、跨库候选失败、最后 CAS 失败、提交后 UI 超时、重启及重复恢复 | 只可见完整旧或完整新 root，失败前后逐实体对账；候选不可查询、清理幂等；提交后重启不重复导入 |
| 并发 | 两标签、旧 writer、同步/提醒/计时/维护/偏好/附件更新，确认后数据变化，旧分页 token | fence 拒绝过期写/计划，读者不混代；无历史副作用；新根版本失效后可重新查询 |
| 合并/覆盖 | 同源重复、跨源 UUID 碰撞、业务键冲突、关联闭包、部分不支持、备份过旧、保护快照失败、回滚后重开 | 显式映射及去重，拒绝不完整计划；目标无无意覆盖，重复不增积分/历史；保护读回失败禁止覆盖，回滚全域一致 |
| 大工作区 | 100k 任务+清单/标签+至少 43.4k 专注、另测90k打卡/500习惯、历史密集与大帧、附件边界；临时与独立持久profile分开记录 | 流式往返完整对账，无整文件/全库内存集合；记录墙钟、内存、磁盘、每批读取与事务、UI响应、12族索引就绪/降级及恢复；无静默截断；超预算安全拒绝 |
| UI 与回归 | Chromium/WebKit × 1440/390，下载/上传、预览/取消、重载、文件损坏、冲突解决、回滚/容量；SQLite 契约及真实IDB | 产品真实入口，不用直接 bootstrap 冒充恢复；typecheck/contracts/现有883及新增测试、构建、diff 按批记录退出码；未跑段及平台明确列出 |

参考现有 tests/v3/feature-recovery-r7.test.mjs、recovery-r7-ui.test.mjs、snapshot-stage-browser.test.mjs、multitab-ui、local/scale、index-lifecycle、storage-quota-recovery.md；新增专项纳入 check-all.sh。数据只使用隔离合成 fixture、临时 SQLite、独立 loopback/持久测试 profile，禁止读取用户真实数据。最终报告区分旧基线复用与实测新增项，记录 P0/P1 风险、实际限制及失败日志。R7-04 在覆盖矩阵具证据后才能收口；真实云、原生、真机及正式发行仍按 R7-06 单独授权与验收。

## 7. 阶段02实施证据与边界

基线 4ad76f3。新增 backup-registry.ts（25种实体kind、23个逻辑记录族、2个外部section、28个固定偏好键及动态草稿）、backup-codec.ts（服务层，不放宽纯领域依赖门禁）、backup-export.ts（RecordStore 分段扫描、调用方独占捕获 lease）。新增锁定依赖 @noble/hashes 2.0.1 用于增量 SHA-256，并以 Node crypto 独立校验各段及全文件哈希。实体注册表以 satisfies Record<EntityRow['kind'],1> 保证新增 kind 未登记时 typecheck 失败，测试同时验证25种实际 fixture 和现有偏好白名单；未分类的活跃记录拒绝导出，派生/临时键明确登记排除。原 content archive 不变。

当前 codec 是明确标识的 logical-metadata-v1 基础档，不是设计中的 full-local 成品：保留实际业务、队列/冲突预测、目标及本机逻辑记录，外部偏好/附件元数据由冻结适配器提供；附件二进制、产品级跨存储捕获围栏、全关系/证据关联验证、真实浏览器文件 sink 和恢复候选发布未实现。inspectBackup 的逐条回调只允许不可见候选暂存，只有最终返回才表示帧/hash/计数/EOF 校验完成，不能当作恢复授权。当前不接用户入口，不允许覆盖、云端同步或声称 REC 已解决。后续 full-local 应使用独立 profile/版本，不能把该基础档自动当成完整备份。原始字段保真采用 canonical JSON；记录键限定 ASCII，因此 key 顺序无 locale 差异。

隔离 SQLite 合成验收（/tmp/todo-r704-final.log、.exit）：新增4/4、既有R7-01 5/5，共9/9；25种实体在真实 repository bootstrap、实际拒绝/归档及后续pending 后，62条仓库逻辑记录+2偏好+1附件元数据=65条逐记录精确对账；两段实体镜像各25条、冲突/待同步各1、预测2。11项损坏/截断/重复/版本/顺序/校验及源变化拒绝（另有未知持久族拒绝）。未覆盖每个非实体本机记录族的实际生命周期，也未执行完整业务引用图拒绝实验。

万级实验：10,000任务+1清单，确认及可见各10,001实体，meta 1条，共20,003条；任务逐条深比较20,000/20,000，文件13,956,008字节，导出1,610ms。隔离SQLite真实磁盘文件，单记录读取、逐帧写文件、64KiB读回，未全量收集文件或实体；每100帧采样、导出前GC。JS heap 15,013,008→40,718,672 B（采样增量25,705,664 B）；RSS 97,201,000→133,430,248 B（导出采样增量36,229,248 B），往返RSS峰139,970,008 B。并行旧专项有资源竞争；采样非真实瞬时峰值/浏览器内存上界，未验证十万级、Chromium/WebKit sink、完整附件或真实持久profile。为严格控制单帧边界暂用单记录扫描，后续评估有界批量读取减少事务次数。

typecheck及contracts退出0；新增专项纳入check-all.sh。本轮不重跑883基线、不操作V2/真实Supabase/原生、不发布。阶段02基础实现检查点，完整导出交付门禁（跨存储 fence、二进制和真实浏览器规模）保留，须在接产品入口前关闭。

## 8. 阶段02导出门禁专项（2026-12-11）

- 独立 full-local-v1 profile（保留 logical-metadata-v1 兼容解析，不把旧档当完整备份）；26段，增加 attachment-binary。附件 manifest 从确认/可见/预测三镜像联合派生，重复身份须一致；256KiB 分块、每块 SHA-256、顺序/长度、原文件 hash 与总长度核对，缺失或损坏不写有效 footer。归档附件也要求实际二进制。现有缓存 ArrayBuffer 读取仍会物化单个至多10MiB的文件，不加载整个缓存。逻辑记录和二进制候选在独立 IDB/SQLite scope 暂存；解析完成和关系校验才返回成功，不接生产恢复入口。
- Web 捕获：owner 级共享写者 lifetime lease（认证工作区设置及账号会话，包括附件服务；偏好同步写入检查 lease）；导出需 owner + 现有 workspace session 独占锁，活跃写者先关闭，竞争请求拒绝，不排队写入。header.capture 声明并发写入排除与账号级本机偏好；捕获期间同时校验 active image 与 meta。双引擎各2种竞争（已有写者拒绝导出、导出期间另一标签试图写IDB/附件/设置被拒）均通过，导出中保留原偏好/附件/记录。未声称未采用锁的历史/原生客户端或任意开发者工具直接写库受保护；旧workspace会话锁覆盖同空间活跃旧客户端，正式开放仍须明确旧客户端隔离及独立身份验证。
- 全域校验：全部25种实体的直接引用、父子/依赖及完成后重复环、业务身份、专注队列、习惯流水；本机目标、组合模板标签、规则、已知任务相关设置键、历史基线/项目档案、操作身份/回执/历史、预测对应及因果前驱、尾锁和批锁；确认/可见不解释差异拒绝。逐记录持久查找、不保存全库实体；图仅保留ID/边（250000任务/1000000边硬上限），超限明确拒绝。悬空引用按section/key/ID报错并拒绝；历史中可能合法的失效引用也保守拒绝，尚未实现可恢复的历史缺失标记。偏好白名单中非领域的原版UI值仍以原始字符串保留，不声称全部偏好字段语义验证。
- 本地专项11/11（R7-01 5、上一批4、此次新增2）；全25 kind 完整档66条记录校验通过，另含归档附件700001B/3块、1冲突+1待确认+2预测的29记录往返；缺失/损坏附件2/2拒绝。重新编码、所有hash正确但语义错误的档案11/11拒绝（清单/标签/习惯/专注/循环/目标/预测/附件/镜像/命令/偏好）；上一批万级双镜像20000/20000、20003记录，14MB逻辑元数据仍通过，非本次full-local十万级验收。
- Chromium + WebKit 真实浏览器按钮触发文件下载与上传解析（隔离loopback，真实IDB/附件缓存/设置）：每引擎2附件830010B、5块逐个独立Node SHA-256与内容比对、27记录；4/4拒绝（截断、损坏附件、缺失附件、悬空标签），2/2竞争拒绝。最终Chromium OPFS 1127001B/193ms导出/108ms解析，JS heap帧采样7001215→25832863B；另9MiB附件的大文件13722967B/66记录，1507ms导出、1107ms解析，heap 35648246→54756197B。WebKit 小文件1127001B/130ms导出/66ms解析，8MiB有界Blob降级；大文件安全拒绝、无可用文件，WebKit无heap接口。不是WebKit大规模流式通过，不是浏览器瞬时内存峰值或十万级全档性能证明。OPFS文件封存后才生成下载URL；失败清理候选，未发布生产入口。
- 883项历史Web基线重新执行通过（567单元、272本地、9规模、2日期、33浏览器/演示）。并行四队列单项退出码均0，规模282.77s（有资源竞争）。账号锁/设置/附件适配变更后再跑567+272、planning、multitab、entry-loading、demo-build全部退出0；此次新增及旧R7专项另12/12（本地11、浏览器1含双引擎），共895独立测试项，不重复计算复验。typecheck、contracts、parity（15 partial，未放宽）、生产构建与diff检查退出0。日志 /tmp/todo-r704-gates/，保留首次新浏览器夹具缺UTF-8导致按钮定位失败，修复夹具后复验通过（browser-last.log/.exit、new-local-last.log/.exit），未将原失败改为成功。
- 结论：满足隔离 Chromium/SQLite 阶段03新空间恢复原型开工条件（格式、完整性、受支持会话围栏及安全拒绝验证）；不满足正式产品完整备份开放/REC收口门禁。仍需 WebKit 大文件流式交付或明确支持范围、十万级 full-local 持久profile、历史合法缺失引用标记与全偏好 schema、旧客户端/原生隔离及真实账号身份边界。阶段03只建立独立候选和原子根发布，不引入云端、不开放覆盖/合并、不重发旧操作。V2/真实Supabase/PG/原生/发布未操作。

## 9. 阶段03：独立新工作区恢复原型（2026-12-11）

### 9.1 实现与安全边界

- 新增 `backup-restore.ts` 隔离恢复协调层：仅接受 `full-local-v1`，流式解析，以最多32条/目标512KiB事务批写（超目标单记录独立批，仍受codec帧上限约束）。先保留source:中的26段原始记录及验证证据，完整footer、关联图及附件校验后逐记录重新编码，核对原全文件SHA-256、各段摘要和计数；不将未验证候选暴露给查询方。以可见镜像为离线业务基线，保留实体ID/版本/引用/字段，仅改写工作区ID；原confirmed独立存证。新runtime:的cursor/sequence=0、viewVersion=1、pendingCount=0；本机目标、组合模板、流程配置、基线与项目归档按原值投影，操作/回执/冲突/预测/身份/通知历史仅保留于source:，设置及二进制由隔离只读接口访问。
- 每次reserve随机生成恢复ID、workspaceId及deviceId。物理scope为backup-restore-generation:<id>，不进入普通账号/同步scope。原证据、附件块、设置、运行态与派生索引同属一个代际存储，避免跨IDB和localStorage的非原子双指针。每个候选事务检查building marker；基础投影复用现有写入器的fresh-row-only路径，钱包重新求值，12族派生就绪标记初始全false，经正常维护方法逐族重建至全true，逐实体回读对账后封存。
- durable catalog backup-restore-catalog:v1 的单事务CAS由building改为published（新工作区的独立根，不改原工作区或已有恢复根），唯一可见性边界；open只允许published且seal匹配的代际，绑定单根、只读、无transport、拒绝execute/sync。源操作永不写入可发送队列。中断后listPending可分页发现reserved/building/cleaning尝试，清理先在catalog抢占cleaning状态，再在候选scope封住写者，逐记录删除，保留单条代际墓碑及aborted journal；重复清理幂等，published不可清理，迟到写者和迟到发布均拒绝。本批只允许从头重试新reservation，不实现断点续写或覆盖/合并。冻结时间记录源header.createdAt；原活动状态按源字段保全，本原型没有计时器/通知执行/流程执行接口。
- 取舍：当前恢复是隔离只读原型，非正式可编辑产品入口；为满足完整可见性与可验证索引门禁，本批在发布前重建全部12族（未实现发布后高级索引延迟就绪策略）。未将本机基线解释为云权威。阶段04须先实现独立本机新命令提交和证据状态的事务契约，仍禁止旧操作重放、覆盖及真实云连接。

### 9.2 对账、故障注入与真实浏览器

本地4项专项全通过，源25种实体（含墓碑）/66条记录逐字段深比较；confirmed 25、visible 25原值保留，可见快照的本地confirmed/view各25逐条比对，仅workspaceId变化；1历史冲突、1未同步意图、2预测及相关原身份/回执/历史记录原样对账；项目目标、主题及计时设置、附件哈希一致。12族派生全部ready，实际目标查询、清单任务及积分钱包验证；普通源工作区逐记录不变。恢复port无transport且拒绝sync；实际同步泵在只读隔离镜像+假transport的实验中push=0、pull=1、ack=1（非真实云，不代表真实联网）。新队列pending=0、nextPush=null。

| 故障 | 注入方式 | 重启观察 |
| --- | --- | --- |
| 事务中断 | SQLite第二批提交前强制ROLLBACK | 仅前一批32条留在不可见候选；旧工作区、已有完整恢复根不变 |
| 损坏段 | 修改有效NDJSON字段，不重算段hash | checksum拒绝，不发布 |
| 校验失败 | 重新编码并计算正确hash，但标签引用悬空 | 全域关联校验拒绝，不发布 |
| 容量不足 | runtime写入时注入QuotaExceededError（非实际填满磁盘） | 当前事务回滚，候选不可见 |
| 根切换前崩溃 | seal完成后、catalog CAS前抛错 | 根未发布 |
| 根切换事务中断 | catalog put之后、commit之前抛错 | CAS回滚，根未发布 |
| 根切换后崩溃 | CAS已提交后模拟异常 | 新根完整，12族ready，拒绝误清理 |
| 清理与迟到写者 | 暂停流式输入，显式清理后恢复输入 | 旧writer fence拒绝；残留只剩一条代际墓碑 |

上述前6种失败重开数据库后均只见旧空间，显式清理及重复清理后仅剩一条候选墓碑，未污染源或此前已发布的根。发布后异常按恢复ID可重开，不能再次执行该reservation。两浏览器另各5场景（真实关闭恢复页、中断根事务、根前/后模拟异常、成功），每次新页面/连接检查原空间精确不变；失败3/3不可见且清理只余墓碑，成功/根后异常2/2完整可见（27条源记录、8可见实体、12族ready、2附件独立SHA-256、theme、pending=0、sync拒绝），共10/10场景。浏览器关闭为真实页面卸载；未声称整机断电或磁盘物理损坏实验。初次浏览器夹具暴露缺少preference接口，补齐后双引擎复验通过，保留原失败日志。

### 9.3 万级恢复实测

隔离SQLite文件与64KiB输入流，10000任务+1清单、20003条源记录，原文件13,956,467B；全部10001可见实体实际回读逐条比对，源26段摘要/计数复核，12族ready。恢复至根发布7623ms（源校验2653ms、投影与对账4947ms、索引ready 7557ms），不含之后外部逐条测试断言。每100事务及关键阶段采样，2465次：JS heap 17,255,320→97,138,664B，RSS 112,210,592→300,907,360B（采样涵盖恢复与后续逐条验证，非瞬时峰值；不满足此前常态32MiB目标，不声称硬上界）。151852次事务含外部对账读；当前单记录读回有显著事务放大。

源验证暂存12,488,387B；投影及对账后27,756,791B；索引就绪43,635,806B；封存43,636,959B/130032物理记录（source 12,488,310B含校验辅助索引，runtime 31,147,419B，seal 1230B），约输入的3.13倍。SQLite数据库/WAL/SHM文件采样57496→88310464B（含存储引擎开销，非浏览器配额预测）。单批有界，但全图校验仍存储受限ID/边集合；万级SQLite采样表明JS内存与事务优化仍必要。没有全量物化文件/任务对象数组；不宣称真实浏览器万级/十万级或真实配额耗尽验收。

### 9.4 最终回归与阶段04开工门禁

最终代码分段实跑：567单元、272本地、9规模（269.77s）、2日期、33既有浏览器/演示、12既有R7专项、5新增恢复专项（4 SQLite含万级，1双浏览器含10场景），合计900/900独立测试项，原895基线全部覆盖。typecheck、contracts、parity、生产构建、git diff --check退出0。原并行复验中relative-reminder-ui和ui-polish-r6各退出1（等待定位/披露切换超时），后者并行单项复验亦退出1；规模及其它浏览器全部完成后，未更改业务代码、测试断言或超时，串行ui-polish-r6八组合全部通过（34.11s、退出0）；relative-reminder-ui单项四组合通过（退出0）。保留全部原失败日志，不将初跑改写为成功；提示既有UI测试存在间歇性时序风险，未证明唯一原因。日志 /tmp/todo-r704-restore-final/（status.log、各项.log/.exit、relative-reminder-ui-recheck、ui-polish-r6-recheck、ui-polish-r6-serial），新增SQLite最终日志 /tmp/todo-r704-restore/restore-local-final.log/.exit。最终退出码按分段补跑汇总，不重复统计。

阶段03隔离只读原型验收通过，可进入阶段04隔离冲突处理原型：必须先落实新本机命令的独立身份及原子提交、证据不可变、冲突决策状态机，不能将恢复源历史操作重放到服务端。正式产品仍不开放；万级heap增量超过32MiB设计目标、事务数/写放大需优化，真实万级/十万级持久IDB及WebKit大档交付未验，阶段02历史缺失引用/偏好schema及旧客户端隔离门禁仍保留。没有实际整机断电、物理配额耗尽、真实云、PG、原生或覆盖/合并验收；不发布，不操作V2、真实Supabase。

## 10. 阶段04第一轮：冲突状态、审计与归档门禁（2026-12-11）

- 新增独立 conflict-resolution:（终态指针）及 conflict-audit:（不可变事件）。既有 conflict: 无状态视为 unresolved；仅允许从未处理显式进入 adopted-local / adopted-remote / merged / ignored，一条冲突一个终态事件，不允许覆写、重开或重复事件ID。事件记录设备身份（当前模型非个人实名身份）、时间、说明、处理前viewVersion、原冲突与逐条预测canonical SHA-256、新确认操作ID（本机/合并必需）。本机/合并确认要求后续独立已接受操作、同工作区/设备/代际、命令目标相交及已确认回执；只证明有新确认操作，用户仍须显式确认手动重建含义，非自动字段合并或内容相等证明。远端/忽略仅记录显式理由，不执行命令。状态、审计及viewVersion单事务写入，待确认队列非空、版本失效、重复状态、旧操作证明拒绝。原conflict/prediction/history/identity/finished保留，归档重复写拒绝；不是对任意直接改数据库或恶意重算哈希的密码学防篡改保证。
- archiveRestoreStatus、importArchiveTasks、restoreArchiveFields改为同事务检查未处理冲突；历史终态需状态/事件/原证据摘要及确认回执有效才不阻塞。缺状态仍开放待处理，缺失/损坏证明安全失败。手工重建并同步本身不自动关闭冲突。R7-01复现：原冲突在、手工重建后仍拒绝；显式确认后原证据逐字节不变，真实归档新任务导入1条、属性恢复1条成功；pending=1时仍拒绝。注入SQLite提交失败后完整记录逐字节相等，旧viewVersion及重复处理拒绝，重开状态一致，新队列0/nextPush=null。保留原R7-01测试对未经确认手工重建的拒绝断言。
- 新注册2族/2段，含处理状态的完整档使用full-local-v2（28段），无处理记录时继续full-local-v1（26段）；旧档默认未处理，不能将新档降级成逻辑元数据档。新档校验状态和事件双向关联、源设备、提交版本、原冲突及预测SHA-256、已确认操作身份/回执；重算有效文件哈希但缺审计、缺状态、改证据摘要、状态不匹配四类均拒绝。独立恢复沿用原子根与只读源证据，不向runtime注入旧操作，新增sourceConflictResolution点查。合成完整档51记录，5冲突+5预测+4终态+4事件逐条深比较，4终态和1未处理点查一致；独立Node Crypto复核4个摘要；源工作区不变、队列0。实际新v2专项为SQLite，既有v1真实IDB双引擎回归通过，v2浏览器UI/决策执行留下一轮。
- 最终分段实跑：local 272/272、R7本地17/17（含新增2/2、原15/15）、R7浏览器3/3（原归档UI、备份门禁、恢复根，双引擎），共292/292；typecheck、contracts、diff退出0。日志 /tmp/todo-r704-state-final/。未重跑900全量基线及生产构建，本轮仅状态与门禁专项，新增测试已纳入check-all。阶段04第二轮继续独立本机决策命令原子提交、字段级合并、删除冲突策略及UI；未开放生产处理入口/覆盖/合并导入，不改变设备重绑定安全门禁，不发布，不操作V2或真实Supabase。
