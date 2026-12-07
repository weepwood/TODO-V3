# V3 上线前数据架构审查（2026-12-07）

基准：独立 TODO-V3 main 8d06724。只读取源码、历史测试证据并执行临时合成 SQLite；不涉及 V2、正式账号、正式数据库、迁移或部署。

## 已验证证据

- schema/v3 共 1,950,513 字节，其中 24 个 upgrade 文件 1,712,442 字节（87.8%），core.sql 223,733 字节。升级文件内重复 21 个 push、15 个 life_apply 定义。已有旧仓库 migration 不得修改；独立项目可建立经 fresh/upgrade 差分验证的新基线。
- repository.ts 1712 行，contracts.ts 631 行，core.sql 2166 行；应按事务、投影、查询、维护、领域拆分内部职责，不为拆文件增加存储抽象层。
- 2026-12-07 独立项目 scale.test 100k 简化任务 bootstrap 4825.52 ms、单条本地编辑 0.43 ms、100条分页 9.41 ms；6 get、6 put、0 scan。不是生产/IPC/UI性能。
- 新基准 scripts/benchmark-v3-architecture.mjs：无匹配搜索 10k/100k 分别读取 10149/101499 次、50/500 次分页，88.43/861.66 ms；不是用户端到端延迟。
- 收到一个与待同步任务无关的权威提交帧，离线待同步 0/10/100/500 条分别触发 7/57/507/2507 get、6/46/406/2006 put、3/33/303/1503 remove，0.83/1.41/7.70/37.78 ms。重建工作随整个 outbox 长度线性增加；接收多个帧及逐条回执可能产生乘积成本。
- 单次观测、合成短任务、Node SQLite，时间有波动；记录操作计数更适合结构性回归。未进行真实 IndexedDB/Tauri IPC/网络 p95 测试。

## 重构顺序及验收

1. P0 独立初始 schema：明确迁移基线、收敛未部署的重复函数；保留 V2 与已部署迁移。按职责拆分 SQL/TS 模块，生成可审计 schema，保留双实现行为差分与权限回归。
2. P0 同步安全及性能：对 confirmed/view 投影引入明确读写依赖闭包；只重建受影响 pending 命令，跨实体依赖和全局约束需要保守退回完整重建。逐条回执不应无条件重写整队列；以已有完整重建为 oracle，随机比较最终 view、余额、索引、回执及冲突。先保留工作空间锁、游标顺序与不可变操作 ID。
3. P0 有界协议：当前 bootstrap 每页100条、头变化重试三次，全部收集到内存再原子重写；10万实体约1000次请求。考虑带明确到期的固定快照/流式暂存 + 增量追赶，原子发布 generation、保留 outbox。请求已有1MiB预算、提交最多1000行，但 pull 50帧/页、bootstrap 100行/页没有统一响应字节预算，长备注与跨实体事务需端到端字节上限、完整帧规则及明确超限恢复。
4. P0/P1 数据生命周期：compact 受最慢未撤销设备 ack 阻挡；receipt 全量 request、undo_patch、idempotency 本地 finished/identity 等需明确保留窗口和空间配额。只有旧设备过期并要求重新握手/引导、过期操作禁止重放后才可清理；未确认/冲突绝不静默删除；删除墓碑需独立安全保留策略。
5. P1 查询与索引：优先今天/未来/逾期/完成日、按 taskId+时间专注、会话根+阶段、习惯日、任务活动索引，避免全局扫描；统一 date/floating 与 instant/zoned 范围查询，不把绝对时间静默转换为本地日期；中文搜索评估分词/ngram、本地 FTS/倒排，保留短词与多语言语义。索引事务一致并可重建；比较扫描/读取次数、真实浏览器和原生 p95。
6. P1 同步吞吐/冲突：现有逐次 push，头冲突阻塞整个队列且 discardRejected 保留冲突但移出所有后续操作。独立操作批量传输和领域原子 transaction.apply 必须区分；确认依赖无关才允许独立进展，保留原请求和冲突，明确用户选择重试/重建，禁止自动盲重放。减少网络往返，保留服务端唯一权威顺序。
7. P1 历史建模：FocusSession 会话根与阶段分离，计划只冻结一次；习惯 Checkin 聚合与 append-only 明细分离，历史记录有稳定ID、发生时间与来源，目标/计划版本独立；事务内更新聚合与流水，不用完整事件溯源取代当前实体。避免全量 JSON 历史随每次修改重传。现有受限 JSON（如小型值对象）不必一律规范化。
8. P2 端到端 AI/CLI：统一领域服务、查询与命令目录、幂等/权限、dry-run、确认危险命令、结构化冲突、受限事务批次；现有 capture port 不是已上线通用AI API。多窗口/后台同步、独立原生身份及恢复机制另验收。

暂不引入全量 CRDT、微服务、Kafka、完整 Event Sourcing、自研数据库、分布式锁或多主复制。单人任务管理以简单可验证的权威写入为优先。工作空间锁需要实测等待和吞吐后再考虑拆锁。尚未进行真实部署、安全审计、性能分位或 V2 同条件基准；本轮无业务代码变化。

复跑记录：10k/100k 搜索 88.99/833.95 ms，0/10/100/500 待同步回放 0.98/1.28/7.49/36.89 ms；所有记录操作次数与第一次观测完全一致，断言通过。

## A01/A02 实施记录

- A01：新增 scripts/build-v3-fresh-schema.mjs，由现有 core、backend-role、edge-gateway、epoch2 gateway 生成单事务新库基线（236807字节）；不经过24个旧增量组件。拒绝已有 todo_v3 schema、公开网关或 V2 todo_workspaces 表；仅在需要时创建既有受限 NOLOGIN 后端角色，并检查其属性。新建库基线已通过本地 PostgreSQL 新建、晚期失败原子回滚、重复安装拒绝、V2 表模拟拒绝和历史升级函数定义一致性。仍保留旧迁移与组件作为历史回归对照；尚未物理删除，未部署任何数据库，Storage bucket/runtime 配置另验收。
- A02：仅在整个 outbox 都是 task.edit 时使用增量 replay（读取目标行，变更 title/notes/priority，无跨实体业务读写）；重放受本帧影响的任务以及已达到确认游标的操作，收到回执时纳入对应目标。其余命令、混合队列和 bootstrap 保持原完整重建。原顺序、冲突、回执、历史、版本、持久化原子性均不改变。不跳过 outbox 读取/校验，CPU 仍随待同步队列长度增长，复杂命令尚未优化。测试可显式使用 projection:'full' 作为 oracle；两个存储逐步比较全部 KV 记录。
- 实测（与前述复跑基准同一合成工作负载）pending 0/10/100/500 的无关远端提交均为 7 get、6 put、3 remove、2 scan，耗时 0.83/0.47/0.67/2.37 ms；500条原为2507 get、2006 put、1503 remove、2 scan、36.89 ms。记录操作（不含扫描）6016→16（99.73%下降）；单次测量非分位数，非真实端到端吞吐。
- 新增两项本地测试：回执先到/提交先到/重复任务链/无操作回执/冲突及混合命令回退；四组固定 seed、每组32轮远端与本地编辑交错，注入事务失败，逐操作比较全部持久记录，全部通过。首次随机测试夹具误生成两个不同操作ID，修正为相同ID后通过。539常规、161本地及容量、独立 Chromium/WebKit 综合、TypeScript、架构检查、生产构建通过；既有主包体积警告。
- PostgreSQL 综合首次因原版界面迁移后完成任务只读而旧夹具直接编辑失败；测试改为检查只读→恢复待办→编辑/撤销→重新完成，重新验收积分不变。第二次发现原备注区旧名称，修正定位为备注与标签；不改变产品代码或放宽断言。综合最终状态另记。
- 可复现: node --import=tsx scripts/benchmark-v3-architecture.mjs [--full]；node scripts/build-v3-fresh-schema.mjs > /tmp/todo-v3-fresh-review.sql（只生成，不应用）。原 V2 仓库保持 2762e0d，未修改。
- 最终本轮：独立无预置 backend 角色的新临时 PostgreSQL 安装通过，确认受限角色及网关执行权限（service_role可调用、authenticated不可调用）。539常规、161本地/容量、1独立双浏览器综合共701项不同测试通过。PG第三轮新基线、升级一致性、数据库业务专项及完整 Chromium UI 通过，但 WebKit 在离线重载后计划日期按钮 innerText 为空（pg-integration.test.mjs:941），未完成五设备综合/PWA最终退出门禁；不能确认是动画时序还是UI缺陷，留待专项复现。未重跑 Rust、Pages、真实部署，不宣称全量通过。

## A03 第一阶段：同步 HTTP 字节预算

- 统一请求 1 MiB / 响应 8 MiB 的 UTF-8 JSON 预算（含 JSON 转义与信封）；bootstrap-page 保留连续实体前缀和最后一个实际返回 ID，pull 保留连续完整提交帧与权威 head。允许非空短页继续；拒绝空页 continuation、错误 ID 及旧有游标/作用域错误。不拆帧，不返回无法推进游标的成功空页。
- 客户端对实际响应流计数，不依赖 Content-Length；超限取消读取，返回不可自动重试的 413，既有本机事务、回执与 outbox 不变。合法单帧若超预算仍会阻塞同步，需要专门的大帧恢复/分块传输协议；本次不自动跳过提交或删除待同步记录。8 MiB 是本地工程初始参数，不是 Supabase 平台保证。
- 目前限制 HTTP 输出及客户端单响应读取，而非 PostgreSQL 到 Edge 的内部 RPC 大小、整个 bootstrap 的累积内存或固定快照。后续 A03 继续推进数据库内预算、分片暂存/快照 generation、原子发布和大帧恢复；尚未完成端到端容量治理。此前未上线的客户端和服务需配套更新，旧客户端会拒绝非满的 bootstrap 继续页。
- 新增三项本地测试：36 条 100000 汉字备注合成记录分为两页；两个各18条记录的完整提交帧分两次拉取；单个30条记录的超预算帧明确 413；虚假 Content-Length 的流取消、8 MiB 边界、超限后全部持久记录逐字节不变（含已接受未确认回执）；空/伪造 bootstrap 锚点拒绝。TypeScript、架构检查、UI parity 静态门禁、539 常规及 164 本地/容量测试全部通过，Deno cached check 与生产构建通过（主包体积既有警告）。
- 上轮 WebKit 日期重载失败：测试新增持久化日期断言以及真实可见日期文字等待，避免把详情进入动画中的 innerText 当作最终显示；未更改产品控件或动画。综合结果以本轮最终执行记录为准。
- 本轮综合最终记录：独立 Chromium/WebKit IndexedDB planning UI 1/1 通过；PG 新建/升级基线与数据库业务专项通过，Chromium 完整 UI 通过；WebKit 已越过上轮离线重载日期断言，但在 pg-integration.test.mjs:1933 的 Board target 下拉项点击超时（其他 option 拦截 pointer events），未完成综合退出门禁。保留失败，不强制点击或放宽断言。未重跑 Rust / Pages，不部署、不推送。V2 HEAD 2762e0d 未变。

## A03 第二阶段：PostgreSQL 内部读取预算

- 新增 `sync-byte-budget.sql`，由独立 fresh schema 生成器在原子建库事务内安装；历史已部署 migration 不修改，临时升级测试库在旧数据/回执差分通过后应用同一文件。新库/升级库的 bootstrap、bootstrap_page、pull、预算函数定义比较一致。
- 数据库按 JSONB 文本实际字节（包含空格、分隔符、信封和续页 UUID 预留）累计 8 MiB，仅生成连续实体或完整帧，直到第一个超限项；最多生成返回项及一个超限候选，不先聚合全部候选实体。保留原 workspace SHARE 锁、成员/设备 generation 授权、head/floor、游标连续及快照头变更重启。旧无分页 bootstrap 仅允许一次不超过100实体且在预算内的完整快照（客户端实际使用 bootstrap-page），否则明确拒绝。
- SQLSTATE TV301 经 Edge 适配为 HTTP 413，不当作 503 进行重试。客户端持久记录及已接受未确认回执保持不变。预算函数仅授权后端角色；SQL 与 TS 的 8 MiB 常量由实际数据库查询自动比较，不由文档同步。
- 双数据库专项 `sh tests/v3/check-postgres.sh --budget-only` 通过：36条100000汉字备注和1清单，37个实体，首批27项，第二批10项，无重漏；两个18实体提交帧独立返回，第三个30实体超限帧前的合法前缀正常返回，随后明确TV301，历史/head不变。实际 service_role 网关、错误设备世代、非法成员、未授权角色权限及无分页旁路同时验证。SQL专项使用可回滚的直接合成提交记录，不表示正常业务写入已产生这些超限帧。
- 本地新增数据库拒绝→HTTP→同步引擎端到端适配测试，断言一次请求、不自动重试且所有持久记录逐字节一致。539 常规、165 本地/容量、TS、Deno cached check、架构及 UI parity 静态门禁、生产构建通过（既有主包体积警告）。
- 限制：当前仍须解码候选单个完整 JSONB 帧以判定大小，未限制 PostgreSQL 峰值内存或单个提交的写入大小。超限单帧仍会阻塞消费；后续采用同一 immutable cursor 下按实体序号分片并验证完整帧后原子发布，禁止用无条件跳过帧替代恢复。固定快照、总内存/暂存容量及清理策略尚待实现。未连接真实 Supabase/PostgREST；8 MiB 是项目预算，不是托管平台的保障。新协议与旧满页客户端不兼容，独立 V3 上线前同步部署，不修改 V2。
- 补充专项：人为制造提交序列缺口必须报错，恢复后 floor 前的 pull 必须返回 reset-required；双库均通过。首快照页实际 PostgreSQL JSONB 文本 8,115,588 字节（8 MiB = 8,388,608 字节）。完整综合第一轮 Chromium/WebKit UI 均通过（含之前看板点击失败点），后续旧无分页网关断言因超过100实体明确拒绝而失败；已将该验收改为验证拒绝且逐页直接 RPC 聚合结果与客户端全量镜像严格相等，未放宽权限或数据相等断言。
- 第二轮完整综合最终通过：真实临时 PostgreSQL + HTTP + 5 个 SQLite 设备、Chromium/WebKit UI、账户绑定/撤销、真实 PWA 入口、归档导入恢复、回执/墓碑/历史压缩；V3_PG_FIVE_DEVICE_OK cursor=204 rows=111，综合 1/1 通过。未重跑 Rust 与 Pages 专项，未连接真实云服务。V2 保持 2762e0d。

## A03 第三阶段：大提交帧分片与原子恢复

- 保留 8 MiB 单响应预算；独立新库增加 64 MiB 完整帧 JSON 字节预算（SQL/TS 常量实际查询比较），普通 pull 继续返回完整连续帧；若首个待取帧超过单响应预算但未超过完整帧预算，返回 fragment-required manifest，含 from/to、head、total、服务端 SHA-256 指纹。先前可返回的连续完整帧仍优先返回。超过完整帧预算明确 TV301/413，不跳过历史。
- 新增 `sync-commit-fragment.sql`，通过 service_role 专用 SECURITY INVOKER RPC `public.todo_v3_commit_fragment_epoch2` 读取同一 workspace、cursor 下按实体数组序号的有界连续前缀。每次重新校验成员与设备 generation，并使用原 workspace SHARE 锁；返回最多100项且 JSONB 文本不超过8 MiB，未授权角色无执行权限。独立新建与临时升级 fixture 安装同一文件，历史迁移及原网关函数保持不变。压缩到该游标之后则返回 reset-required；非法 offset/缺失提交拒绝。
- 客户端验证 manifest、作用域、连续游标、offset/next、总行数、指纹一致性、head 单调、实体合法性、重复 ID 和累计字节；完整帧走原有 validateCommit/receiveCommit 本地事务，未收齐时不写入 confirmed/view、索引、cursor、回执或 outbox。断网后从该帧起始重新下载，不承诺跨重启的分片断点续传。fingerprint 是服务端完整 JSONB 指纹的跨分片一致性标识；客户端并未对 PostgreSQL 序列化字节独立重算 SHA-256，不能声称端到端加密或独立密码学内容证明。
- SQL 新建库/升级库验证：30条100000汉字备注的合成帧从 manifest 多页重建与原始 JSONB 完全相等，非法 offset、压缩重置、错误设备世代、角色权限及旧分页/缺口边界通过。新增独立真实临时 PG RPC→HTTP handler→SQLite 测试：27/3 个实体，响应 8,114,642 / 901,829 字节，收齐前 cursor=0、仅初始清单，收齐后 cursor=1，31个实体与权威快照逐条相等。复现 `sh tests/v3/check-postgres.sh --fragment-only`；合成帧通过直接 SQL 构造，不代表真实业务写入吞吐测量。
- 新增三个本地专项：中途失败、指纹不一致、分片 gap/duplicate、注入事务失败后所有 KV 记录逐字节不变，恢复后成功消费已接受回执且只 ack 完整游标；分片期间历史压缩及非法请求；单响应均有界但累计225条长备注超64 MiB时拒绝且全部记录不变。首轮 Deno 检查捕获新 RPC 适配漏传 actor/方法，修正后 Deno cached check 通过。539 常规、167本地/容量（后新增累计预算专项单独通过）、类型、架构、UI parity 静态门禁和生产构建通过，既有主包警告。
- 仍待解决：64 MiB 为项目初始 JSON 字节阈值，不是客户端堆内存上限，也不是 Supabase 平台保证；目前完整帧仍在内存中组装，数据库仍需解码并序列化完整 JSONB 以算指纹，单实体超过8 MiB或单帧超过64 MiB仍需后续更严格的写入边界、持久化暂存/流式协议。固定快照、整库初始化总容量和跨崩溃断点仍未实现。旧客户端不能识别新 manifest，独立 V3 预上线客户端/服务端需配套升级。未操作真实云服务、V2、正式数据或部署。
- 最终回归：完整本地与容量测试 168/168；完整临时 PostgreSQL 综合 2/2（包含原五设备、Chromium/WebKit UI、PWA 离线、归档恢复、权限及新增大帧链路）通过。原五设备最终 cursor=204、111实体；新大帧测试两次响应均在预算内。未重跑 Rust/Pages，未连接正式 Supabase；V2 仍为 2762e0d。

## A03 第四阶段：固定快照与服务端暂存生命周期

- 新增 `supabase/schema/v3/sync-snapshot.sql`，独立新库和隔离升级夹具采用同一安装文件，保留历史 migration。`sync_snapshots` 与 `sync_snapshot_rows` 私有表、RLS、受限后端角色、service_role 专用 SECURITY INVOKER RPC；快照绑定 workspace/device/generation，读取及关闭均重新授权。新旧建库函数定义和 SQL/TS 128 MiB 常量一致性自动验证。
- 默认客户端先获取原有有界 bootstrap-page；若一页完整则直接应用，否则以该页 cursor 为最低版本打开固定快照。数据库在 workspace FOR UPDATE 锁内物化单一 head 对应的全部实体，提交后分页只读不可变暂存记录，不再受后续正常写入影响。按 UUID keyset 顺序分页，单页最多100实体及8 MiB，manifest 固定 cursor/total/snapshotId，客户端校验范围、顺序、数量、重复及终止条件；完整快照再走原有 repo.bootstrap 原子应用、后续 pull 追赶。不静默跳过旧版本。历史 floor 超过快照 cursor 或 TTL 到期则明确 expired，客户端最多重新打开3次，不混合版本。旧实时分页路径仅通过显式测试选项保留。
- 初始工程配额：单快照100000实体、128 MiB JSONB 逻辑字节；每 workspace 最多8份、总256 MiB；10分钟有效期从物化完成起计；每个实体需能放入单响应。配额超限 TV301/413，整次创建回滚。客户端同样限制实体总数和累计 JSON 字节；不把逻辑字节当作实际磁盘/堆内存占用。关闭按设备绑定删除快照和子记录，finally 尽力释放；异常退出或失联后不可访问过期快照，下一次打开同工作区时清理。另有仅运维角色可调用的 cleanup_sync_snapshots(1..100)，SKIP LOCKED 批次清理；尚未配置定时执行，过期数据不保证十分钟后立即物理删除。
- 数据库专项：新建及升级夹具均通过 106实体分页、并发修改不混合、floor过期、错误锚点、跨设备读取/关闭、错误世代和撤销、8份配额、第9份拒绝、过期清理及真实 service_role RPC，匿名/认证客户端及后端清理权限隔离。低阈值8192字节的回滚夹具验证部分物化失败时头及行记录数量不变（测试事务内替换预算函数后回滚，非生产预算调整）。首次夹具 SQL 变量 i 与列名冲突，明确别名后通过。
- 真实 PostgreSQL RPC→HTTP handler→SQLite 专项：106实体，固定快照页1后另一设备通过正式 push 命令修改第105个任务，页2仍读原 cursor=0；repo.bootstrap 后 sync 追到1并读到新标题，服务端暂存头/行均为0。复现 sh tests/v3/check-postgres.sh --snapshot-only。新增2个本地测试：快照过期后重建且不混合旧版本；伪造cursor/id/锚点、缺页、重复数据拒绝，全部持久KV记录不变，已打开快照正常关闭。539常规、170本地及容量、TS、Deno cached check、架构/UI parity静态门禁及生产构建通过（既有主包体积警告）。
- 限制：物化期间仍持有 workspace 排他锁，创建耗时、数据库写放大/磁盘及大规模并发尚未实测；多页初始化额外读取一次探测页；客户端仍在内存收集完整快照，尚未完成磁盘流式暂存、跨崩溃续传及原子 generation 发布。TTL 约束访问而非物理删除保证，快照可能暂存历史已删除内容，后续应将撤销/硬删除/清理纳入数据生命周期专项。100000是总实体上限，不是100000任务加关联实体的保证。未部署云端、未改V2、未重跑Rust/Pages。
- 最终完整回归：临时 PostgreSQL 综合3/3通过（原五设备、双浏览器 UI、PWA、账户及归档恢复、大帧及新固定快照专项），退出码0；新增撤销及低配额回滚测试另在最终双库专项重跑通过。V2 HEAD仍为2762e0d，未操作正式环境。

## A03 第五阶段：客户端持久化快照下载与断点恢复

- 新增 `src/services/v3/snapshot-stage.ts`，复用 RecordStore 单作用域事务，不新增数据库或改变 V2/原生 scope 格式。每个设备 generation 只允许一个暂存快照；`snapshot-stage:meta` 保存服务端快照 ID、cursor、total、count、bytes、afterId、complete，`snapshot-stage:row:<id>` 保存逐实体数据。分页验证、写入实体和推进检查点同事务提交；旧检查点 CAS 拒绝重复/并行覆盖。暂存不进入现有 confirmed/view/索引/outbox，未初始化工作区不会因为存在合法暂存而变为已初始化。
- 默认真实 transport 增加 bootstrapInto(target,minimum,resumeMinimum)，应用初次打开和同步历史 reset 使用持久化路径；普通单页初始化及其他 Transport 实现仍走既有 bootstrap。多页时先检查本地 checkpoint，恢复不重新探测或打开快照；每页重新经服务端身份/floor/TTL 校验。若新 authority head 高于已下载快照，仍可在服务端保留且不早于本地确认 cursor 时继续；过期明确丢弃暂存并重新获取，新 manifest 不低于已观测的最低 head。完成后仍需再次校验服务端租约（包括崩溃发生于最后一页保存后），才允许原子发布。最终本地事务成功后才 best-effort 关闭服务端快照。失败保留检查点而非清除 outbox；重试受原服务端 10分钟 TTL 限制。
- 重构 repo.bootstrap 共用 applyBootstrap 校验/原子事务。发布逐批读取暂存、验证 count/bytes/id/实体和旧确认数据约束、关系/业务索引，再使用既有事务重建视图和 outbox，最后同事务删除暂存。未完成、失败或过旧的快照不会改写 live 数据。直接 bootstrap 成功也原子清除旧暂存；过期时按检查点匹配清理。新增双浏览器 IndexedDB 专项加入 check-all.sh。
- SQLite 测试：含已接受未确认回执的初始工作区，保存第一页后503，重开数据库从第二页继续；最后一页后注入发布事务失败，全部原 live KV逐字节不变，完成检查点仍在；再重开并向服务端校验最终锚点后成功发布、确认回执、清除暂存。另验证单页失败回滚实体及进度、旧 checkpoint 拒绝、未初始化工作区不提前初始化。真实 Chromium/WebKit 的 IndexedDB 页面重载后仅请求剩余两页与 close，结果一致。真实临时PG→HTTP→SQLite专项106实体：100条后503，重开同一SQLite从原锚点继续剩余6条，另一设备提交后增量追到cursor=1，服务端暂存已清除。测试命令 node --test tests/v3/snapshot-stage-browser.test.mjs、sh tests/v3/check-postgres.sh --snapshot-only。
- 限制：目前减少的是网络下载期间的累计内存，最终发布仍构建完整实体Map并沿用旧 confirmed/view 原子重建（本地旧确认数据也可能全量读入）；还不是独立 generation 的 O(1) 指针切换或全程有界内存。原生 IPC 提交批量/单记录预算及实际堆内存需后续真机性能评估；本轮未运行原生应用。未完成大提交帧的持久化分片暂存、长期闲置本机快照自动回收、服务端定时清理和快照撤销/硬删除生命周期。有效期/历史已压缩时需重新下载；不承诺任意时长断点续传。新增 staging 的128MiB字节预算为逻辑JSON值，不是磁盘大小。V2/正式Supabase未修改。
- 最终回归：539常规测试、172本地及容量测试、双浏览器断点恢复专项、TS/Deno类型及架构/UI parity检查通过；生产构建通过（原有主包体积警告）。完整临时PG综合3/3通过，含原五设备、双浏览器 UI、账户/归档/PWA恢复、大帧及新持久化快照断点恢复。完整综合启动后补充了恢复最低游标与新 authority head 分离的边界修正，最终本地及浏览器专项、类型检查重新通过；综合的其他路径不宣称重新运行。未重跑Rust/Pages，V2保持2762e0d。

## A03 第六阶段：本地数据世代与原子指针切换

- 新增 `src/services/v3/image-generation.ts`：同一 workspace/device/generation 记录作用域内，`image:<snapshotId>:` 隔离确认实体、业务视图、视图索引、业务唯一索引及 wallet。`image-active` 为当前本地数据世代指针（不同于授权用 device generation）；无指针继续读取原 flat 格式。所有 repository 读写事务在同一存储事务内获取指针并统一映射逻辑 key/分页 anchor。meta、outbox、identity、receipt、history、conflict、prediction、tail、batch-lock、观察活动与其他本地配置仍共享、不复制。
- 每页直接写入候选世代的 confirmed/view/索引/wallet，和 snapshot-stage:meta 的下载检查点同事务提交；候选未发布前业务读取仍指向旧世代，页面失败不推进检查点。旧 pre-release flat snapshot-stage 下载中断时安全重启该次下载（不修改 live 或 outbox，服务端旧租约按 TTL 失效）。普通单页 bootstrap 继续使用原原子路径，但映射至当前世代。
- 发布前分批读取候选实体并校验完整行数、字节、顺序、业务身份、关系、完成链及旧 confirmed 的单调性/不可变约束；旧 confirmed 改为分页读取，不再单独全量构建旧实体数组。发布事务仅更新共享 meta、对尚未确认的 outbox 执行原 rebuild、处理必要的退役活动记录、切换 image-active、记录 image-retired 并清除 stage meta。原始实体及索引不在发布事务重新写入；异常回滚整个切换。旧世代/弃用候选仅通过持久化 image-retired 标记回收，每事务最多100记录，拒绝删除当前世代或当前候选；回收失败不撤销已成功发布，标记保留，后续 bootstrap/snapshotProgress/begin/discard 继续清理。正常只允许一个候选和一个待回收标记，开始下一候选前须完成回收。
- 原生 Rust 直接读 SQLite 的通知和 CLI 读取同一 active pointer（共享身份/回执 key 保持不变）；原有无指针格式仍可读。新增原生库测试验证通知在候选阶段不可见、切换后读正确标题、错误指针拒绝；CLI 只可绑定当前世代 list，仍拒绝已占用的共享操作身份。未启动或安装原生应用。
- 实测：SQLite 合成1001实体，逐100条构建后（无 pending），最终切换事务 3 put（meta/pointer/retirement marker）+1 remove（stage meta），0 投影写入；不含分页构建或发布后的独立清理事务。普通编辑因指针读取由6 get变7 get，6 put/0 scan保持。专项验证双世代切换、未提交操作重新投影、后续回执及增量帧、历史/身份/finished 逐字节保持、注入发布失败全KV不变、回收失败后恢复、弃用候选与后续单页 bootstrap、不接受过期 cursor；双浏览器实际 IndexedDB 断网/重载及发布后再次重载，实体与索引可见性正确。真实隔离 PostgreSQL→HTTP→SQLite 固定快照106实体断点续传及增量追赶通过。
- 限制：切换事务不再全量写业务数据，但关系验证仍需全量候选 EntityRow Map 和读取旧数据（O(n)读/CPU，非O(1)整体时延）；存在待同步操作时重新投影仍可能增加写入。旧代物理回收在独立事务中批量完成，当前调用会等待这些清理事务，异常回收仅在后续快照相关流程触发；未增加周期任务。世代间临时空间放大、最大实体体积、原生 IPC 缓存、全程峰值内存及大规模恢复性能仍需评估。旧版无世代映射客户端不能读已切换的新格式，预上线项目需配套升级；没有宣称向下兼容或磁盘密码学完整性保证。提交帧分片持久化恢复、服务端定时物理清理、硬删除相关生命周期仍待处理。
- 最终验收：539/539 常规，176/176 本地及容量，真实临时 PostgreSQL 综合3/3（五设备、双浏览器、PWA、归档、分片及快照），Chromium/WebKit持久化快照发布后重载专项、独立规划UI综合、Pages恢复专项均通过。Rust离线库42通过、6原有忽略、0失败；TS/Deno、架构和UI parity静态检查、生产构建通过（既有721.5kB主包告警）。所有产品代码在完整回归前已落定，后续仅追加测试及记录。未启动原生应用、未操作V2及正式云环境。

## A03 第七阶段：大提交帧持久化暂存与断点恢复

- 新增 `src/services/v3/fragment-stage.ts`，统一提交帧清单及暂存检查点校验。同步引擎默认向 transport.pull 传入 repository 暂存接口；直接调用 pull 不提供 target 时保留原内存组装路径。服务端协议、历史迁移及数据库结构不变。
- 每 workspace/device/generation 只保留一个 fragment-stage，meta 绑定 workspace/from/to/total/fingerprint/head/offset/bytes；数据按数字 offset 独立存储，另有实体 UUID 唯一索引。每页校验清单身份、严格连续偏移、head 单调、行数量、实体形状、重复 ID、累计 64 MiB 逻辑 JSON 预算；行数据、唯一索引及进度同事务提交。旧检查点 CAS 拒绝重复提交。超过预算拒绝 413，已确认业务数据和待同步操作不变。
- 每次恢复先请求权威 pull 重新验证不可变帧清单；相同 from/to/total/fingerprint 可从已持久化 offset 续传。完成下载后应用失败，保留完整暂存，下次验证清单后无需请求任何数据分片。最终按精确 offset 读取并核验实体索引、总字节及完整 Commit，继续复用 receiveCommit 的关系、版本、回执及 outbox 原子校验。成功应用帧、单页 bootstrap 或世代快照发布时，在同一事务中清除暂存记录。历史压缩导致 reset 时保留暂存直到权威恢复成功；不提前 ack，不把暂存写进 confirmed/view。清理按已保存 offset 和有界 ID 索引进行，无须重新读取大实体正文。
- 故障验收：真实临时 PostgreSQL/HTTP/SQLite 30 大型任务、两次成功分片响应 8,114,642 与 901,829 bytes，第一批27实体后503并关闭/重开SQLite，恢复仅下载 offset=27 的3实体，最终31实体（含Inbox）与权威完全一致、游标1、暂存清理。另验证非法 fingerprint/偏移/重复实体、超过64MiB、单页事务失败、最终原子应用失败后重开仅验证清单、历史压缩恢复及已接受未确认操作正确结算。新增 Chromium/WebKit 实际 IndexedDB 世代发布后增量分片重载恢复，两端都仅从 offset=1 请求并在完成后清除暂存，未提前 ack。验收通过 `sh tests/v3/check-postgres.sh --fragment-only`、`node --test tests/v3/snapshot-stage-browser.test.mjs`；常规539/539、本地及容量178/178、架构/UI parity、TS/Deno、生产构建通过（既有721.5kB主包告警）。
- 限制：本轮解决下载阶段累计内存和重启重传，不宣称最终应用全程有界内存；最终仍组装完整帧并进行原有原子事务，原生IPC峰值内存/延迟尚未实测。fingerprint 是服务端清单一致性标识，客户端未独立复算 PostgreSQL JSONB SHA256；损坏/不一致清单 fail closed，尚无显式暂存修复工具。长期闲置设备的暂存自动回收、服务端定时物理清理、硬删除/撤销联动与 A04 历史保留专项仍待处理。本轮未重新执行完整三项PG综合、规划UI、Rust及Pages专项；未改服务端SQL/Rust/UI、未启动原生应用、未推送发布、未接触正式云端。V2 HEAD仍为2762e0d。

## A03 第八阶段：分页快照验证与机会式本地回收

- 抽出 `entityReferences` 与 `directRelationshipError` 共用业务引用规则，旧完整Map校验保留作为直接bootstrap路径和差分基准。新增 `snapshot-validation.ts`：候选世代逐32条读取，校验实体、严格排序、count/bytes、业务唯一索引所有者、各类直接引用；引用按需读取并使用256条/4MiB估算字符串字节LRU，任务依赖/父子及完成重复链分别构建仅含ID和边的图，迭代DFS检查循环。候选旧确认记录的版本/不可变/退役约束仍在同一原子发布事务逐页核验，通过候选索引定位记录，不再持有完整候选实体Map。原有完整校验、接收帧、世代指针和共享outbox语义不变。
- Native SQLite TypeScript适配器读缓存限制512条/4MiB估算UTF-16字符串大小；淘汰后重新执行CAS保护的exact读取，移除依赖全量缓存的completePrefixes推断；暂存写集及最终CAS不变。单次无界scan、原生IPC响应和最终写集仍可能占用较多内存。
- 本地会话打开及同步开始时，只有存在image-retired标记才机会式回收，最多4个事务、每事务100条，失败保留标记且不阻止有效状态打开；新快照开始前仍完整清理上一退役代。不会按不可信客户端时钟删除尚可恢复的候选或帧，不修改其他账户/世代。定时服务端物理清理、闲置未打开的本地作用域回收、损坏暂存显式修复及撤销/硬删除联动仍待处理。
- 差分及边界：240组随机任务关系图与原同步全量oracle的接受/拒绝一致（含父子/依赖混合环、缺失引用及list）；损坏业务索引拒绝发布且KV不变；原生缓存大扫描淘汰、负查询、写集及CAS验证通过；离线打开有450条退役记录的合成工作区，一次最多清400条、再次维护完成，当前世代及内容不变。第一次新增测试脚本有两处多余右括号，修复后专项及完整本地测试通过。1,001实体切换仍3 put+1 remove、0业务投影写入。
- 可复现合成内存实验：`node --expose-gc --import=tsx tests/v3/snapshot-memory.mjs whole-map` 和 `node --expose-gc --import=tsx tests/v3/snapshot-memory.mjs streamed`，分别独立Node进程，300条大正文任务+Inbox，90,152,560逻辑JSON bytes。GC后采样额外保留heap 76.64→12.65 MiB（约83.5%下降），基线各7.49MiB，分页100→32，scan 4→10、get 0→1，测得668→682ms。仅模拟关系/实体验证阶段，GC采样不是真实峰值，不涵盖原生进程/RSS/IPC、业务投影和完整发布事务；新路径额外检查字节/索引，不能视为严格等价的延迟基准。图元数据仍O(V+E)，单实体引用集合/旧确认批次/最终大帧组装/写集仍占内存，不宣称全程O(1)内存或速度提升。
- 本轮常规539/539、本地及容量182/182、双浏览器快照/帧恢复、TS/Deno、架构/UI parity及生产构建通过（既有721.5kB主包告警）。未改SQL/Rust/UI、未运行原生应用或正式云环境；未重跑独立Rust/Pages/规划UI专项。V2保持2762e0d。

- 最终完整回归：临时 PostgreSQL 综合3/3通过，含五设备收敛（cursor=204，111实体）、Chromium/WebKit真实UI、PWA离线与归档恢复、大帧续传、固定快照并发追赶；退出码0。

## A04 第一阶段：服务端快照清理、设备确认租约及有界历史保留

- 独立 V3 新增 `supabase/schema/v3/sync-retention.sql`，进入 fresh schema 单事务生成和隔离升级夹具，不修改历史迁移。devices 增加服务端 `last_ack_at` 与保留租约索引；现存及新注册设备获得初始30天宽限。原 ack 网关保留授权/世代/工作区锁/单调确认游标；仅非倒退且不低于当前 floor 的有效确认续期，低游标不能延长旧租约，不依赖客户端时钟。
- 新增仅运维所有者可调用的 `compact_retained(w,batch_size)`，一次一个工作区、1..1000帧，保留至少最近1000个已存在提交游标范围（既有floor不会倒退）、最近30天有效确认的非撤销设备的最小ack、有效固定快照的最小cursor，在工作区排他锁内计算cut、删除连续前缀、检查实际删除数=游标差再原子推进floor。缺口导致事务回滚。返回head/beforeFloor/floor/deleted/recentDevices/dormantDevices/devicePin/snapshotPin运维指标；不自动撤销长期离线设备，不删除回执、操作身份、墓碑或业务数据。旧手工compact接口继续保持原有明确授权语义（可不受新保留尾部/快照策略限制），自动历史维护尚未开启，后续部署应优先使用新接口。初始30天租约/1000帧不是按提交创建时间保留30天，也不是存储字节硬配额；活跃慢设备仍可长期pin历史。
- 扩展 `cleanup_sync_snapshots` 除TTL外清理低于floor、不可逆撤销及世代失配的快照，仍使用SKIP LOCKED，级联清理子记录，不允许匿名、认证、service_role或请求后端执行新维护接口。可选 `install-snapshot-cron.sql` 单独提供部署步骤，验证独立V3、pg_cron已启用、运维权限，每分钟最多1份快照，45s statement_timeout/2s lock_timeout；不在新建schema中自动注册，不自动安装扩展，也不注册历史压缩job。参考 https://supabase.com/docs/guides/cron/quickstart 与 https://supabase.com/docs/guides/cron 。本机临时PG无pg_cron，实测缺失扩展时拒绝安装，未验证真实调度、超时效果或监控；一次快照的级联行数/字节仍可能很大，真实云部署前评估。
- SQL新建/升级双库测试：合成3000连续帧，初始未读设备pin floor=0，模拟31天未确认后分批推进1000、1500；新鲜设备ack保护、低floor/倒退ack不续期、正常重复ack续期，休眠设备reset后可恢复而不撤销；有效快照pin至1750，关闭后floor=2000保留1000帧；人为缺口回滚；撤销/低floor快照清理且不影响有效快照；权限与无扩展安装guard通过。首次两个SQL夹具问题（同一表达式内删除和读回的可见性、变量r别名冲突）修正后通过。未测真实pg_cron并发或大规模删除。
- 真实临时PostgreSQL→HTTP→SQLite专项：设备B一个已接受未确认操作+一个未发送本地任务，模拟31天未确认及连续2001帧（历史填充为合成数据，不是业务吞吐测试）；两批压缩floor=1001；原操作精确幂等重试返回同一回执；关闭重开SQLite，正常同步先恢复快照再发送未提交操作，最终cursor=2002、pending=0、两个任务正确、两份原回执保留、设备仍未撤销且续期。命令 `sh tests/v3/check-postgres.sh --retention-only` 通过；独立快照和大帧PG专项均重跑通过；本地及容量182/182、TS/Deno、架构/UI parity通过。本轮未重跑539常规、完整五设备/UI/PWA综合、Rust、Pages和生产构建（没有应用源码变更）。未连接任何正式Supabase、未运行原生、未修改V2。
- 后续A04：长期回执/undo/finished/identity保留模型，撤销与硬删除的内容级生命周期、损坏本地暂存修复、维护调度实际部署验收、活跃慢设备和历史字节压力、备份恢复及跨设备安全性。不要仅通过删除身份记录释放空间，否则会破坏幂等和旧操作重试语义。

## A04 第二阶段（部分）：撤销证据只读盘点与摘要反例

- 服务端实际清理修改的工具调用被安全检查拦截，未写入维护SQL或执行删除；本轮转为独立只读诊断，不绕过该限制。新增repository/application的 inspectUndoRetention(limit,after)，每页1..100条历史、返回viewVersion与续页游标、examined/obsolete/protectedCount/unverified/reclaimableBytes。仅当已确认task或task-tombstone的revision严格大于原回执entityRevision且身份/finished证据齐全一致，才计为可回收；不依据乐观视图或客户端时钟；缺失或不一致证据不计收益；无写入。跨页报告需考虑viewVersion变化，不是独立固定快照。
- SQLite专项：待同步编辑不导致原补丁标记失效；权威确认后才标记；仍可撤销记录、capture状态保留，全部持久KV逐字节不变。10万汉字备注合成记录潜在逻辑JSON减少300008字节；不代表磁盘实际释放。回执不一致归类unverified，收益0。新增两项本地测试通过。
- 新增只读SQL探针 receipt-fingerprint-probe.sql，纳入新建及升级双库回归。实际PostgreSQL验证JSONB等价的1和1.0产生不同的SHA256(jsonb::text)，键顺序变化则一致。故不采用直接序列化哈希替代原请求；版本化规范编码、碰撞假设与跨版本语义尚需单独验证，原请求/回执/身份不变。
- 182项既有本地/容量+2新增=184/184通过；TS/Deno、架构/UI parity、临时PG双库及离线恢复专项通过。未重跑常规539、完整PG五设备UI、Rust、Pages、生产构建；未修改服务端schema、未实际清理、未部署、未推送或运行原生，V2保持2762e0d。实际失效撤销补丁回收仍未实施；A04尚未完成。

## A04 第三阶段（部分）：暂存结构诊断及规范化编码实验

- 新增 staging-diagnostics.ts 与 repository/application 的 inspectStaging()，同一只读本地事务检查 active/retired 指针与游标、快照及分片检查点，输出固定错误代码、检查数量和 absent/partial/complete/legacy/invalid/stale 状态。检查分片精确偏移、实体合法性、累计逻辑字节、正向身份索引和额外索引；检查候选快照记录数量、排序、锚点、累计字节、wallet形状、对应view与业务身份所有者，按32条分页，发现不一致停止。旧格式、孤立flat暂存、pointer alias、过期本地游标均可诊断；不调用具有回收副作用的snapshotProgress/maintainLocalImages，不写入或删除任何记录，不返回实体正文及ID。
- 边界：complete仅表示已收齐且本轮结构检查通过，并不代表服务端租约/权限/指纹真实性或全部业务关系校验通过；不扫描所有未知世代、全部投影索引、活动镜像/共享元数据完整性，也不自动修复。单次只读事务仍可能扫描整个合法候选，32条是批次行数而非实际内存或耗时上限。未接入UI或自动维护。保留原发布/同步校验及之前工具拦截后不执行实际清理的限制。
- 在既有 PostgreSQL 摘要反例探针追加仅pg_temp会话内的候选 receipt_normalize_v1：数值trim_scale递归归一化，对象和数组分别保持JSONB对象语义、数组顺序。新建及升级双库各2015组比较（15固定边界+1000组相等及1000组不等生成样本），覆盖数值尾零、负零、指数、嵌套、对象键序、重复键解析、Unicode、null、类型、数组顺序及超JS安全整数的区分。与本地PostgreSQL JSONB等价判断一致。不是形式证明或跨PostgreSQL版本编码稳定性承诺；未安装生产函数、未修改原请求、未采用摘要替代幂等证据，仍需跨版本、资源上限及碰撞安全性评估。
- 验收：新增4项SQLite专项（分片/快照断点重开、候选与live隔离、身份/多余索引/视图损坏、孤立/旧格式/指针别名、无效checkpoint、字节/游标异常及只读全KV一致）；188/188本地及容量测试通过；Chromium/WebKit实际IndexedDB断网重载和发布前后诊断通过；临时PG双库2015组各自通过，离线保留恢复专项通过。TS、架构/UI parity、生产构建通过（既有721.5kB主包警告）。未重跑539常规、完整PG五设备/UI、独立Rust/Pages或原生；未修改服务端schema/正式云，未推送部署。V2保持2762e0d。
- 仍待：服务端容量统计、实际失效撤销补丁清理（上轮工具拦截，未尝试绕过）、经验证且显式授权的暂存修复、墓碑与回执保留边界、长期存储压力及真实Cron验收。

## A04 第四阶段：服务端容量报告与百万历史记录基准

- 新增独立只读运维脚本 scripts/v3-storage-footprint.sql（全库物理分配、索引、估计行数及死元组、最近维护时间；15s statement_timeout/2s lock_timeout）和 scripts/v3-workspace-history-capacity.sql（显式workspace_id、单工作区精确计数与UTF-8 JSON逻辑字节，30s statement_timeout/2s lock_timeout）。后者统计请求/回执/undo、提交帧、快照声明与实际行数/字节、失效快照、设备确认租约、实体身份及墓碑数量；以唯一游标及数量/首尾边界核对保留区间。只返回聚合数值，无业务正文，无新表/函数/RPC/授权；以具有现有读取权限的运维账号在独立V3环境执行，不对普通客户端暴露。不存在的工作区无结果，空工作区正确返回零历史。
- 物理报告区分主heap、含TOAST及辅助fork的tableBytes、普通表索引indexBytes与totalBytes，不是每工作区占用；统计行数及死元组可能滞后。精确报告须扫描历史，不适合高频调用；逻辑字节不等于磁盘回收量，物理分配不包括WAL、备份或整实例总占用。报告各自为只读repeatable-read事务，目录大小/统计仍会受并发与维护影响；无持续采样任务。
- 复现：sh tests/v3/check-postgres.sh --capacity-only；在现有私有Unix socket一次性新建夹具中执行，脚本严格限制v3_fresh，先通过已有新建/升级一致性、字节预算、固定快照、保留与摘要实验。以真实seed任务和快照验证聚合，之后直接填充合成容量记录（变动的128字符notes、32字符undo、请求/回执/完整任务帧；不是可重放业务历史或业务吞吐）。两档分别50k+50k及500k+500k回执/提交。空工作区、未知工作区、百万条下跨工作区隔离、快照实际行数及声明字节、游标完整区间、物理分项相加均通过。两次基准物理大小一致，最终结果如下（十进制MB）：
  - 100k历史总记录：receipts 54,501,376 B，commits 44,302,336 B，合计98,803,712 B；逻辑字段总量74,805,335 B（请求24,038,826、回执13,227,788、undo 2,249,955、提交35,288,766）；精确报告200ms、物理报告16ms。
  - 1m历史总记录：receipts 545,013,760 B，commits 431,308,800 B，合计976,322,560 B；逻辑字段总量750,055,338 B（请求240,888,826、回执133,277,790、undo 22,499,955、提交353,388,767）；索引合计53,313,536 B；精确报告2253/2673ms、物理报告23/27ms（两次单次测量，含psql启动，非p95）。请求正文约占回执表逻辑JSON的60.7%，undo约5.7%；不据此承诺压缩收益或硬配额，不改变原回执与身份保留策略。
- 539/539常规测试、架构契约及UI parity检查退出0；后者仍记录0/15完整、15部分，不宣称UI等价已完成。未改应用源代码，本轮未重跑188本地/容量、完整PG五设备UI、Rust、Pages、生产构建或实际Cron；未执行实际清理、未修改服务端schema/正式Supabase、未推送部署。之前工具安全检查拦截的撤销补丁回收仍未实施，不绕过该限制。后续可在A05优先处理已有查询基准暴露的中文子串搜索线性扫描，同时保留A04未决项。

## A05 第一阶段：搜索字符签名预筛选

- 新增 search-prefilter.ts，按原 view-active:list:rank:id 顺序保存每条活跃任务256位字符签名与标签ID，签名只覆盖ASCII字母/数字及BMP汉字，按原NFKC与小写语义保守筛选，其他字符不用于否定；清单/标签名称在同一读事务动态合并，原 taskSearchHit/commandScore 仍决定完整匹配、模糊子序列及排序。每次200/100条分页，原viewVersion、顺序与最后检查锚点语义不变。索引在writeView/removeView同事务维护，直接bootstrap和新候选快照生成完整索引；旧格式每次200条回填，完成前走旧扫描，应用启动/同步机会式推进。旧候选发布后无ready则走旧扫描。无新服务端协议或存储格式变更；不支持旧客户端在已启用索引的作用域继续写入，预上线配套升级。
- SQLite 450条、21种查询差分原全扫，覆盖中文/全角/NFKC/重音/emoji/补充平面/模糊匹配/标签改名、乐观编辑与冲突回滚，匹配ID、顺序、examined、排名完全一致。旧索引回填断点、注入失败、锚点之前更新通过。十万任务合成基准 scripts/benchmark-v3-search.mjs：无匹配完整任务读取100499→499，967.47→172.83ms；稀有中文100499→509、937.83→172.79ms；普通高命中1132.52→1230.66ms（+8.7%）；索引键和值逻辑字节17,786,719，仍O(n)扫描轻量记录，不是倒排索引。以上首次基准在最终Unicode双重归一边界修正前运行；最终回归重新通过。单条文本编辑7get/7put/0scan，比旧路径多一次索引写。未做真实原生IPC延迟或磁盘测量，密集查询需进一步优化。
- 上轮最终日志：190/190本地及容量，Chromium/WebKit真实IndexedDB快照/分片恢复、TS、架构契约、UI parity检查、生产构建通过（原有721.5kB主包警告）。UI仍0/15完整。上一轮远程状态查询延迟，实际未提交，本轮核实后补交；V2仍2762e0d且干净。未重跑完整PG/Rust/Pages或539常规，未操作正式环境、推送或部署。

## A05 第二阶段：自适应搜索与状态分区

- 以 viewVersion+查询文本为键保留最多16个内存提示；签名页实际匹配>=80%且检查>=16条时暂时绕过8页，然后重新采样。命令面板提示限于单次调用。两条路径匹配与分页不变。十万任务无匹配947.41→178.06ms、稀有中文933.09→172.08ms、高命中1126.41→1138.21ms。单次合成SQLite对照，不是端到端延迟。
- 新增 view-browse:status:list:rank:id 与轻量日期/优先级/标签/重复属性，按状态分区且保持原排序。共享 browseStructuralMatcher 日期语义，纯状态查询无需日期投影和轻量正文重复解析。每代独立ready标记，旧格式每批200回填，未完成继续原路径，写入与回填同事务维护。跨分区旧anchor可继续，分页examined计数按实际检查候选改变。新增索引逻辑字节17,035,000/10万任务。
- 最终隔离基准（90%已完成、10%待办，合成SQLite）：全部待办1114.79→156.25ms，task reads100499→10199；今日高优先级1048.48→48.78ms，reads100499→1049；已完成1374.76→1367.06ms，reads101800→91799。并行测试曾导致耗时严重波动，不采用并行耗时作为结论。普通文本编辑仍7get/7put/0scan。新增3项差分/回填测试：193/193本地容量，双浏览器IndexedDB快照与分片恢复（含索引查询）、TS、契约、UI parity、生产构建均通过，原有主包警告。UI仍0/15完整；未跑完整PG/Rust/Pages/常规539。未改V2、正式数据库或部署。

## A05 第三阶段：日历月份区间候选索引

- 新增 planning-index.ts，按月份/任务与事件类型保存原生命周期/目录排序键；保守包络覆盖起止点、执行周期、计划分段、绝对时间与浮动时段的跨日余量。最长6个月分桶，超跨度或超有效日期范围走单个wide桶；无计划任务/删除任务/归档事件不索引。按月范围最多3个月+wide，各取201条，去重后按原顺序取201条；最终原planningMatcher精确判断，旧token可续接。board/matrix保留原路径，原全日期timelineWorkspace不变。代际ready及100实体/批回填，与writeView/removeView事务联动；未完成回退原扫描。无服务端schema变化。
- 差分：451任务/240事件、三时区、6种模式、跨月/跨午夜/倒置起止/计划分段/执行周期/长跨度/范围结束排他/旧分页续接，结果与原扫描一致；回填失败、重开与冲突回滚通过。原测试的examined计数按实际候选调整，未排除任何匹配结果。195/195本地与容量测试、Chromium/WebKit真实IndexedDB恢复（含日历查询）、TS、契约、UI parity、生产构建通过。UI仍0/15完整，原主包警告未处理。
- 独立基准 scripts/benchmark-v3-planning.mjs：10万任务+1万事件，仅100任务/10事件匹配，日历日视图1204.59→2.35ms、月视图1291.69→3.79ms，110548→111次完整实体读取、500→2页；月历原boardWindow因检查上限返回续页，新路径完整返回110条。新增100100条索引、14,485,000逻辑字节。单次稀疏合成SQLite基准，不代表密集月份、wide大量累积或真实浏览器/原生延迟。未运行完整PG/Rust/Pages/常规539，不操作正式数据/V2/部署。上轮未确认提交，本轮核实补交。
