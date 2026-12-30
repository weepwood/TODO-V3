# TODO V3 · U3 详情栏卡片化

2026-12-30，基于 `codex/todo-v3-nine-batches` 的 `cc87d7c`。沿用 [U1 令牌](ui-u1.md) 与 [U2 任务行](ui-u2.md)。范围为桌面 Web 详情栏和同一工作区的窄屏抽屉。仅使用隔离合成数据。沙箱内验证完成，浏览器、截图和真机待管理者复核。

## 布局和数据口径

固定栏保留操作菜单和关闭。保存提示直接使用原草稿状态，优先显示版本变化、正在保存、失败及校验问题，再区分等待自动保存、手动未保存和已保存到本机。自动保存仍由原来的 900ms 定时器触发。失败由用户重试，旧草稿不能自动覆盖并发版本。只读任务显示「只读详情」。工作区待同步数和「有冲突」取自与底栏相同的工作区快照。只在详情版本一致且读取可用时附加这一行，数量为零也不推断云端已确认。

Studio 的清单路径仍打开「任务设置」。标题和完成按钮保留共享的 `data-detail-task-id` 与 `data-detail-shared`。下方六个表面按以下顺序排列。

| 区域 | 内容与操作 |
| --- | --- |
| 属性 `properties` | 原计划日期、优先级和时间设置保持原先的键盘先后顺序。安排一行显示计划时间或时间设置入口。追加截止期限、提醒和标签，沿用原弹层。标签可切换、新建和筛选。完整安排页继续提供日期、时间、截止、提醒和重复、预计时长、周期、积分、规划占位与时间块。 |
| 备注 `notes` | 原位文本、格式工具、预览、展开编辑和本地草稿。保留中文组字、长度校验、应用前冲突检测和恢复。 |
| 检查项 `checklist` | 直接使用 `detail.checklistSummary`，显示「1/3 检查项」。原生 `progress` 的 value 为完成数，max 为总数。详情分页每页最多 100 项，汇总最多 10,000 项。空清单保留标题与新增，不显示 0/0。汇总为 null 时显示「检查项待读取」，保留分页，不拿可见页推算。勾选、原位改名、拖动、键盘和跨页排序仍由原命令处理。 |
| 独立子任务 `children` | 单独的可展开区域，保留原「子任务」按钮、按需读取、父任务版本约束、创建草稿及选中跳转。任务设置中手动进度单独标为「手动进度」。两者都不影响检查项分子或分母。 |
| 专注 `focus` | 「前往专注」复用已有的任务绑定、正向计时、番茄倒计时和连续番茄周期。只在可用待办上提供跳转，草稿或写入期间禁用。工作台加载成功后窄屏移交任务并收起抽屉，迟到加载不得关闭其他任务。进入工作台需要用户另行开始计时。专注投入仅在展开时读取，保留刷新失败后的旧结果和重试入口，安排页也保留原入口。 |
| 附件与自定义属性 | 附件入口提示自定义属性和已有草稿。访问后保留原编辑器挂载，返回时不丢草稿。清单、分组、状态、执行搁置、关联任务、活动与系列历史、保存模式仍在任务设置中。现有 V3 编辑器没有单独的评论区，本批未添加评论数据或改动活动记录。 |

主页直接展示提醒，因此 Studio 打开任务时会通过原 `app.taskSchedule` 多读取一页有界数据。主页和安排页同一时间只挂载一套日期、截止和提醒编辑器。提醒读取检查任务 ID、任务修订与视图版本，错版禁用并可重读。提交继续经过原视图版本和命令校验。专注投入、子任务、历史和附件保留按需读取。

原版保留 `notes / checklist / plan / organization / children / relations / resources / activity` 八个 ID、原折叠与拖动顺序、手柄、导航和本机偏好。标签保留在备注分区，专注卡保留在时间分区。两种外观的状态都在固定栏，Studio 的保存和重试仍在顶栏，原版操作仍排在标题后。子页返回恢复入口与滚动位置。关闭详情沿用 `data-row-id`、`data-task-id`、行标题回焦和独立改期按钮。

## 文件职责

| 文件 | 本批职责 |
| --- | --- |
| `src/features/tasks/v3/TaskWorkspace.tsx` | 将现有外观、同版待同步文案传入详情，复用专注路由并在窄屏传递任务 ID。 |
| `src/features/tasks/v3/TaskEditor.tsx`、`TaskDetailProperties.tsx` | 组合固定栏和卡片，复用原控件、权限、草稿与返回路径。 |
| `src/features/tasks/v3/TaskScheduleProperties.tsx` | 同一提醒编辑器在主页和安排页的键值行呈现、读取保护及重试。 |
| `src/features/tasks/v3/DetailSupplement.tsx`、`src/features/tasks/TaskDetail.jsx` | 检查项进度和原生复选框标签、独立子任务卡、可选手动进度标签。 |
| `src/features/tasks/v3/styles/inspector.css` | 双外观卡面、状态与键值行布局，标题圆勾、进度条、文本换行、触控和系统可访问性。见 [CSS 所有权](ui-css-ownership.md)。 |
| `tests/u3-detail.test.js` | 合成任务服务端渲染、全量汇总和边界、状态文案、原版偏好、触控和强制颜色静态契约。 |
| `DESIGN.md`、`docs/ACTIVE.md`、`docs/ui-css-ownership.md`、`docs/ui-visual-baseline.md`、本文 | 现行规格、状态、样式职责、预期差异与复跑步骤。 |

## 断言审计

改动前检索了 tests、e2e、scripts 中详情选择器、快捷属性、标签、子任务、保存及回焦断言。以下六个改动文件均在 `tests/v3/`。

| 浏览器文件 | 调整与保留门槛 |
| --- | --- |
| `detail-interaction-ui.test.mjs` | 主页两区改为五个命名分区和附件入口。标签、独立子任务改用各自作用域。保留自动保存、重试、错版、IME、入口回焦、专注读取和关联断言。新增错版提醒重读、检查项与子任务口径、桌面和抽屉进入专注。 |
| `detail-lifecycle-ui.test.mjs` | 继续验证读取失败、竞态、延迟关闭和搜索交接。关闭回焦额外核对原行 ID 和按钮身份，再用 Tab、Shift+Tab 验证改期和标题可独立访问。 |
| `inspector-targets-ui.test.mjs` | 原横排日期和时间设置顶边零误差改为键值行值列左边零误差。六行标签和值须居中，纵向误差 ≤0.5px。保留工具栏净距、输入高度、加号命中与格式回焦、溢出 ≤1px。增加宽屏触控、六色和三档字号密度抽样。 |
| `workspace-journey-ui.test.mjs` | 更新正常进入和子页返回后的完整可见分区顺序。保留安排页唯一日期控件、附件入口、断点切换不丢草稿和文档溢出断言。 |
| `demo-build-ui.test.mjs` | 横排三个子元素改为六行 grid，核对标签顺序、正宽度、溢出、16px 圆角、1px 线和无投影。 |
| `visual-baseline-matrix-ui.test.mjs` | 保留 80 张规模与原有内容、焦点、命中和溢出检查。增加六个卡面的计算样式、局部溢出、正文对比度 ≥4.5∶1 及「1/3 检查项」原生进度。 |

`detail-save`、`checklist-capture`、`planning`、`relative-reminder`、`shortcut-reminder` 等仍可通过原名称和分区找到控件。原版 `pg-integration` 的八区排序与关联任务、历史 e2e 的原版入口、scripts 的契约检查均未改写。未把历史用例作为本次运行证据。

## 沙箱验证记录

Node v22.14.0。仅使用项目内独立临时目录，未启动监听或浏览器，也未登录、触及真实数据或原生端。

| 检查 | 实际结果 |
| --- | --- |
| `npm run typecheck`、`npm run check:contracts`、`node scripts/check-v3-ui-parity.mjs` | 均退出 0。普通 parity 仍为 0/15 complete、15 partial、0 blocked。正式发布门禁仍为 NO-GO。 |
| `npm run check:ui-css`、`git diff --check` | 53 个 CSS 文件，完整重复 / 同值 / 冲突 **0 / 0 / 46**。未调整门槛。空白检查通过。 |
| `node --import=tsx tests/u3-detail.test.js` | 初次测试夹具未传入筛选标签回调，标签按钮断言失败。补齐真实入口所传回调并增加偏好用例后，终版 **8/8**。 |
| 相关单测与 `node --import=tsx tests/v3/local.test.mjs` | 相关单测 26 个文件逐文件汇总 **176/176**，含 U3。合成 SQLite **349/349**。无跳过或取消。未运行完整 npm test。 |
| `node --check`、esbuild | 6 个变更和 11 个相关浏览器脚本语法检查通过。`tests/v3/fixtures/ui-demo.tsx` 内存打包成功。均未执行浏览器断言。 |
| `npm run build -- --outDir "$out"` | 独立新目录，3528 个模块，产物 4,442,841 B。按[工程基线](v3-web-baseline-7814a24.md#构建与包体)对 71 个 JS（含 sw.js）逐个用 Node zlib 默认参数 gzip，合计 **1,220,379 B**，较 U2 的 1,219,347 B 增加 1,032 B，距上限 1,224,170 B 余 **3,791 B**。 |

相关单测使用 Bash，逐文件执行可得到用例总数。

```bash
export NODE_OPTIONS=--import=tsx
for file in tests/{u1-shell,u2-task-list,u3-detail,design-ownership,detail-density,detail-motion,disclosure-motion,inline-focus,task-draft,task-list-motion,task-progress,task-schedule,relative-reminders,v15-motion,v3-checklist-capture,v3-entity-reader,v3-focus-preferences,v3-focus-reader,v3-note-draft-store,v3-reminder-rules,v3-schedule-reader,v3-tag-selection,v3-task-page-request,v3-workspace-ui}.test.js tests/{v3-task-relationship,v3-workspace-route}.test.ts; do
  node "$file" || exit 1
done
```

## 管理者沙箱外复跑清单

1. 按[工程环境](v3-web-baseline-7814a24.md#环境前置清单)准备 Chromium、WebKit、中文字体和独立临时输出目录。使用隔离合成工作区，按[矩阵步骤](ui-visual-baseline.md#复跑与比较)生成两轮各 80 张图，逐张标注差异。重点看 12 张打开详情的场景。禁止借用生产数据或账号。
2. 先复跑下列专项。检查 320、390、861、1000、1024 触控、1440px，含详情宽度 280–540px。检查滚动到末尾仍可保存和关闭、长提醒与标签换行、44px 触控、焦点环、加号命中和窄屏底栏。覆盖双主题、六色、三档字号和密度、Studio、原版及可选材质，抽测强制颜色和减少动态效果。

```bash
node --test --test-concurrency=1 tests/v3/{detail-interaction,detail-save,detail-lifecycle,inspector-targets,workspace-journey,demo-build}-ui.test.mjs
node --test --test-concurrency=1 tests/v3/{checklist-capture,relative-reminder,shortcut-reminder,planning,secondary-workspaces,entry-loading,palette-selection,task-row-geometry,touch-interaction,visual-consistency}-ui.test.mjs
```

3. 抽查关联、分组、附件、扩展字段、保存模式、冲突恢复、只读和回收站，核对原版折叠和拖动的偏好持久化。再跑 `multitab-ui`、`parity-attachment-ui`、`mobile-workspace-ui`，建议完整复跑 `web-freeze-browser.txt` 与 r7-browser。U2 已登记的备份恢复计数差异单列。PostgreSQL 集成需另备授权的隔离环境。

## U4 衔接

后续从日历、规划、看板或四象限打开任务时继续走共享详情入口。保留原视图滚动与返回、详情版本锁、时间浮层草稿、按需专注读取，以及列表的原行身份与改期焦点。详情卡片和样式均不要求改动这些视图。不要把工作区待同步数量当作单条任务回执，也不要用可见检查项或独立子任务推算任务进度。本批未变更数据格式、同步协议、依赖、字体、设置、独立手机布局或发布配置。
