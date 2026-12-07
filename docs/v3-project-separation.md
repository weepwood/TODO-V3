# V2 / V3 独立项目分离

2026-12-07，本地源为 TODO 的 V3 worktree aa11436（分离前76个V3提交），采用 --no-local --single-branch 克隆到 /Volumes/data/Project/TODO-V3，独立 .git/main、无 objects alternates、无远程、无共享依赖符号链接。原 TODO 的 integration/local-preview-20261205/2762e0d 和历史 V3 worktree 保留，未经授权不删除旧分支或工作区。后续只编辑独立仓库。

默认 V3 Web、4198 独立 origin、独立云配置，移除真实旧云默认值并明确拒绝旧 Supabase 主机。未迁移真实数据库、浏览器会话或本机SQLite。V2源界面作为参考保留，旧UI回归通过显式环境参数运行。当前生产构建仅作本地验证，不意味着可发布。

原生应用身份、CLI默认数据目录、OAuth、Android、更新源、旧GitHub Actions 等继承代码尚未迁移，暂不启动/安装原生或绑定远程、部署；不能将目录分离视作生产数据及发布隔离已完成。独立Supabase部署需要用户授权。项目名称选择 TODO-V3；版本号暂保留以避免无关版本变更。

验收：独立依赖可解析；539常规、159本地及容量、1历史Pages双浏览器综合通过；类型、架构和V3生产构建通过（V3 worker、无legacy capture入口），原版UI严格门禁仍为0/15 complete。真实默认构建在4198以Chromium/WebKit分别验证未配置V3安全提示、无V2 App挂载、无外部请求。npm原生前置及Tauri beforeDev/Build命令阻断；底层cargo/CLI直接运行仍禁止，未启动原生或迁移任何数据。原仓库HEAD 2762e0d、历史V3 worktree aa11436均保持干净。未重新执行PG、Rust全量及真实设备验收。
