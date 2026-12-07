# V3 同步 Epoch 2 升级操作手册（仅审核，未授权部署）

目标：累计的 V3 数据契约升级不可逐个开放给旧客户端。网络 epoch 与持久化操作的 protocolVersion 分离；后者仍为 1，不修改既有操作 ID、作用域、设备 generation、回执或游标。

## 兼容矩阵

| 客户端 | Edge | 数据库 | 结果 |
|---|---|---|---|
| 旧 | 旧 | 初始 | 原协议可用（维护前） |
| 新 | 旧 | 任意 | 新路由不存在，404 停止且保留待同步 |
| 旧 | 新 | 任意 | 未带 epoch2 路由，426 拒绝 |
| 旧 | 旧 | 维护/升级后 | 旧 RPC 权限撤销及拒绝桩，不能读取或写入 |
| 新 | 新 | 维护/初始 | 新 RPC 不存在，503 不写入；待同步留存 |
| 新 | 新 | 升级后 | 仅新 RPC，原账号/设备/授权规则继续执行 |

网络路由不是认证凭据。仍验证用户 token、成员关系、设备、generation、RLS；只有受信 service_role 可执行新 public RPC，保持 SECURITY INVOKER，无公开表权限新增。附件也使用新路由及新 RPC。旧客户端在尚未升级的本机仍可离线编辑，不能远程强制清空；升级打开本机 scope 后，原子升级 format 3/4→5 并新增专注开始时间索引（旧 JS 宿主拒绝 format 5，未知未来格式拒绝打开）。不改变数据库名称、绑定、已有记录索引、操作 envelope 或 outbox。旧原生二进制/CLI 对低层存储的直接访问并非由此完全隔离；不要混用版本或回滚已升级本机缓存。

## 发布前门禁

- 此流程仅针对已记录的初始部署 migration，若实际数据库已有部分升级、角色/所有者/默认授权发生漂移或运行了未登记脚本，停止并重新审计、生成专用迁移；不尝试忽略 DDL 错误或使用 IF NOT EXISTS 掩盖漂移。
- 固定经过验收的提交，获取可验证的完整数据库备份与恢复演练结果；保存所有设备未同步意图，确认附件备份与传输状态。明确维护窗口、管理员授权、升级客户端分发与回滚责任。
- 暂停旧客户端同步入口、所有 Edge/代理流量与附件传输，停止直接数据库写入、调度及管理/GC 作业；确认全部已接纳请求、连接事务、外部对象写入已经排空。SQL 权限围栏不承诺自动中断已经运行的请求或已授权的外部存储写入。

## 分阶段变更（必须经授权；本次未执行）

1. 先单独提交 sync-epoch2-maintenance.sql，验证旧 RPC 对 service_role 不可执行、新 RPC 不存在。即使旧 Edge 版本仍运行，也不能通过旧 RPC 获得新数据。
2. 使用 `node scripts/build-v3-epoch2-upgrade.mjs > reviewed-epoch2.sql` 生成仅供审核的 SQL，无连接/部署行为。核对完整顺序、基线、权限及校验和；通过正式迁移工具按实际环境登记独立维护与整批升级步骤，不能修改历史迁移。本地不生成或提交正式云 migration。
3. 将审核后的升级作为单个事务执行。组件 SQL 禁止单独执行；设备管理步骤也不重新开放旧 RPC。最后原子重命名已更新 dispatcher 为 todo_v3_sync_epoch2，保留旧名字的拒绝桩、撤销旧 RPC 权限。事务失败则所有结构变更回滚，已提交维护围栏仍保留。
4. 核对新 RPC 仅 service_role 可执行、旧 RPC 对服务角色拒绝、各业务函数结构、数据/回执一致性、PostgREST schema cache 刷新并真实探测新 RPC；检查 Supabase Data API 配置、Edge CORS、日志与 Advisors。部署匹配的 Edge 与新版客户端，在隔离账号通过握手、bootstrap、push、pull、ack、设备撤销、附件、离线升级/旧待同步操作重试之后再开放流量。客户端/Edge 之间不做 legacy fallback。Supabase 官方 schema cache 刷新指令参见 https://supabase.com/kb/troubleshooting/refresh-postgrest-schema 。
5. 若阶段2失败，继续维护、保留数据与本地队列并修复后重试；若阶段2已提交，不允许仅重新授予旧 RPC 或回滚旧 Edge/客户端。不执行破坏性 down migration。需要回滚时先重新封禁、排空并经批准用已验证的完整备份恢复/协调新写入的处置；优先前向修复。新版曾经打开的本机缓存不能被旧 JS 客户端读取，不得为回滚手改 format。

## 本地证据及未验收范围

`tests/v3/check-postgres.sh` 使用私有临时 Unix socket，验证未维护拒绝升级、独立组件拒绝、维护期旧 RPC 拒绝、晚期故障回滚、初始 schema 中已有任务及幂等收据保留、新建/升级函数一致、旧 HTTP 路由及 RPC 拒绝、新 RPC 授权和完整五设备/双浏览器回归。真实 Supabase/PostgREST、运维停流排空、线上备份恢复、真实账号、真实原生版本分发及完整功能等价尚未验收。本手册不是生产执行授权。

补充：未部署的 `period-inheritance-upgrade.sql` 纳入同一 epoch2 生成器，位于 gateway 切换前，增加 series/templates 的可选周期长度和统一实例投影；无历史回填。不得将先前开发中间版本的 epoch2 客户端或 SQL 当作已发布兼容版本混用。若曾部署中间版本，必须另行审计并建立新兼容边界。

补充：未部署的 `focus-clock-upgrade.sql` 纳入同一 epoch2 生成器，在周期继承之后、gateway 切换之前。含专注计时、习惯首次目标快照/增量、task.create 初始属性契约，共十一项待部署组件。初始数据及旧队列不重写；无历史目标伪回填。仍不兼容此前未发布的 epoch2 中间版本。

补充：template-capture-upgrade.sql追加模板内容、实例覆写及任务初始分组契约，共十二项未部署组件。老模板无内容字段不回填。整批升级与客户端版本必须一致。

补充：focus-cycle-upgrade.sql 增加可选番茄周期及原子阶段切换，共十三项待部署组件。旧专注记录不回填，休息不计有效专注。自动推进由前台联网客户端发起，不代表服务端后台调度；必须使用匹配的客户端和整批升级。

补充：habit-lifecycle-upgrade.sql 追加习惯可选日期生命周期及校验，整批 Epoch2 组件再增加一项。旧习惯不回填，已有 archived 字段继续兼容；存在生命周期后必须用 habit.lifecycle 改变归档状态。未部署至真实数据库。

补充：habit-schedule-upgrade.sql 追加可选习惯周期与每日规划版本序列，纳入整批待部署 Epoch2 升级；旧习惯无规则不回填，规划默认不启用。未部署生产。

补充：habit-reminder-upgrade.sql 追加可选习惯提醒时间及严格 revision 命令，纳入统一 Epoch2；不回填旧习惯，不修改历史迁移。投递身份和去重记录仅在设备本机，原生宿主需要同步升级以识别习惯通知。未部署生产。

补充：focus-habit-upgrade.sql 增加可选专注习惯贡献记录与原子 focus.finishHabit 命令，纳入整批 Epoch2。既有专注及打卡不回填。现有客户端须协调升级，未部署生产。

补充：habit-target-upgrade.sql 增加可选定量习惯目标版本序列及日期目标解析，纳入整批 Epoch2；保留旧基线与首次记录快照，不回填或修改历史迁移。已版本化习惯必须通过新命令调整目标，新打卡要求明确习惯版本。未部署生产。

补充：habit-journal-upgrade.sql 追加定量打卡可选追加式日流水和手动单笔更正命令，纳入统一待部署 Epoch2；旧汇总不回填，须匹配能够读取新行字段的客户端。未部署生产。

补充：focus-queue-upgrade.sql 追加可选跨任务队列会话快照及任务版本检查，纳入整批待部署 Epoch2。旧计时不回填，所有客户端需协调升级。

补充：focus-habit-binding-upgrade.sql 为普通计时追加可选习惯绑定，纳入统一待部署 Epoch2；旧记录不回填，需要协调客户端升级。未部署生产。

补充：focus-cycle-habit-upgrade.sql 扩展已有 habit_binding / habit_credit 约束及 focus.advance 可选贡献字段，纳入待统一部署 Epoch2；旧无绑定周期行为不变，生产未部署。

补充：focus-queue-budget-upgrade.sql 支持可选全成员独立分钟目标，保留旧等长会话语义；纳入统一待部署 Epoch2，生产未部署。

补充：focus-queue-split-upgrade.sql 扩展已存在的冻结队列验证与启动累计预算校验，显式 split:true 允许同任务连续多轮；保留旧计划语义，纳入统一待部署 Epoch2。生产未部署。
