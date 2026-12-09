# TODO 设计系统：可执行契约入口

组件、令牌与交互的现状以实现、运行中的组件展厅和测试为准。

| 契约 | 权威实现 / 检查 |
|---|---|
| 主题、尺寸与动效 | `src/design-system/tokens.css`、`motion.js`、`tests/design-ownership.test.js` |
| 公共控件与浮层 | `src/design-system/Controls.jsx`、`controls.css`、`src/ui.jsx` |
| 表单反馈及可访问关系 | `src/design-system/FieldFeedback.jsx`、`e2e/ui-design-system.spec.js` |
| 视图偏好与隔离 | `src/core/view-preferences.js`、`tests/view-preferences.test.js` |
| 展厅 | `src/design-system/ComponentGallery.jsx` |

应用页面应优先复用现有控件，按实际用途选择即时提交或表单草稿。视觉和操作体验须以真实视口验收，不能从代码结构推断通过。组件展厅演示不能变更用户工作空间。

旧版本的几何数值、迁移细节和验收记录保存在 `bf7e314:docs/design-system.md`，不作为当前规则。


## 嵌套几何（2026-12-09）

圆角由主题语义令牌提供；不统一强制为固定像素。对于均匀内缩并且内外角相邻的容器，内层圆角采用 max(0, 外层圆角 - 内边距 - 边框宽度)。数字/时间复合控件的子按钮与菜单选项分别由 controls.css 和 overlays.css 负责，移动端改变内边距时同步计算内层圆角。普通独立控件保留语义圆角，不强迫远离卡片边缘的图标使用同心公式。视觉验收使用浏览器计算样式，覆盖主题、颜色、密度、视口；不能仅凭 CSS 声称通过。

### 分段控件

有内缩轨道的分段控件使用显式 `segment-track` 变体，轨道内缩由 `--segment-inset` 管理，按钮及连续指示器共用 `--segment-inner-radius`。只有轨道变体应用嵌套圆角，普通按钮组与第三方玻璃组件不强行套用。连续指示器定位、选中态、减少动态效果与强制颜色规则归属 `controls.css`；页面仅指定宽度、布局及局部语义变量。连续控件取消按压缩放，避免指示器与目标按钮的边界错位。

### 业务卡片

图标、内容和操作分别占据独立布局区域，文字区域使用 minmax(0,1fr) 并允许长文本换行。智能清单图标背景桌面 36px、移动 32px，图形分别 18px、16px；图标位于背景中心，远离外层边缘时保留语义圆角，不强套同心公式。标题与操作区域共享 v3-card-title / v3-card-actions，模板、重复规则和奖励将归档操作与主要业务动作分开。间距由既有空间令牌负责；移动端操作保持至少 44px。

### 指标卡片与边界文本

共享 WorkspaceMetrics 将标签、数值、计量单位分层；保留等宽数字和完整显示值，单位使用辅助字号。V3 统计、回顾、专注概览使用同一组卡片几何，桌面内边距 12px、移动 8px，间隙 8px，主题表面圆角。字号由外观设置控制。长词允许断行，模板卡片的网格轨道最小宽度为零，操作不应撑破卡片。真实业务边界与人工注入的极端展示数据须分别记录。

### 表单弹窗

显式使用 form-layout-dialog 的原生表单，标题与底部操作保持可见，只有 dialog-body 滚动。字段间距 12px、标签间距 4px、操作间距 8px，移动端触控高度至少 44px，窄屏底部按钮等宽。保留原生 form 提交、业务校验和草稿保护；避免为了固定底部而拆开提交边界。页面不得重复定义通用字段和弹窗几何。

结构化预览弹窗与原生表单共用标题、滚动正文及固定操作区的布局规则，不共享提交机制。智能时间安排和工作周预览通过 planning-preview-fields 管理字段组留白，保留独立的查询取消、禁用和提交逻辑。

### V3 样式所有权与加载顺序（R1）

V3 唯一入口是 `src/features/tasks/v3/task-workspace.css`，内部按明确级联顺序导入 `styles/`。不要在各懒加载业务组件中再次导入这些工作区样式，避免加载顺序随导航改变。共享控件边框、复合输入内部几何、浮层进退场和结构化弹窗骨架仍由 design-system 的 controls.css / overlays.css 与 ui.jsx 负责，V3 只处理业务布局和必要的上下文约束。

| 文件 | 所有权 |
|---|---|
| foundation.css | 工作区表单、筛选、分页及基础布局 |
| inspector.css | 详情属性与提醒浮层 |
| task-shell.css | 快速录入、选区、任务列表与框架 |
| life-workspaces.css | 专注与习惯 |
| planning.css | 规划导航、日历网格与 FullCalendar 接合 |
| analysis.css | 指标、统计、回顾 |
| settings-workflows.css | 设置、目标、自动化 |
| template-cards.css | 模板与业务卡片 |
| navigation-motion.css | 导航指示器与行操作命中 |
| secondary-workspaces.css | 次级工作台、状态反馈与重复实例 |
| workspace-controls.css | 工作区操作对齐及菜单 portal |
| planning-agenda.css | 待安排任务栏、时间轴列表、拖放入口 |

拆分保留非重复规则的原顺序，避免用重新排序制造新的级联回归。跨领域历史规则保留在原有顺序区段，后续只有确认 computed style 等价后才进一步迁移。不要使用空白覆盖或重复选择器修正同一属性。原生输入的布局规则排除 date-control、time-control、number-control、shared-search 的内部 input，复合控件内部边框与尺寸只能由公共控件管理。

### 类型化弹窗入口

V3 功能组件统一使用 `src/components/TypedDialog.ts` 的 SharedDialog（底层仍是 ui.jsx 的 Modal）。原生提交表单继续使用 form-layout-dialog；没有外层原生提交 form 的长内容弹窗使用显式 layout="structured"，让标题、滚动正文、末尾 dialog-actions 由共享布局处理。旧 professional-form-dialog 兼容入口保留。不得再以 Record<string,unknown> 为各弹窗私自声明一份类型。逻辑关闭时终止请求与提交能力，useRetainedDialog 保留必要视觉快照至 Radix 退出，不保留可操作业务草稿；页面或权威业务状态变化导致宿主本身卸载的路径还需专门验证。

### 全局样式入口与长事务弹窗

恢复入口 main.jsx、独立 V3 入口 v3-entry.jsx、隔离同步测试入口 ui-entry.tsx 统一引用 app-styles.js 的28项全局样式清单；不在业务页维护第二份清单。第三方日期选择器样式仍在原入口位置加载。工作区样式仍由 task-workspace.css 清单负责，两层不能相互重复导入。

跨清单组织工作台采用单一 Modal、固定可用高度、独立滚动正文和统一操作区。目录加载、错误及就绪仅切换正文，不更换 portal。操作完成及取消均关闭逻辑会话并保留退出画面；分页选择与批量原子命令的版本校验保持不变。普通专注的启动/结束绑定宿主独立于计时状态条件分支；业务状态刷新只隐藏不可用触发器，不直接卸载正在退出的弹窗。

### 共享基础控件契约

V3 日期、日期时间、时间、数字草稿、搜索、单选分段、操作按钮和复选框统一通过 TypedControls.ts 声明类型，仍调用原控件。选项选择继续使用 TypedSelect.ts，不另建运行时组件。TimeControl 的 disabled 同时约束输入、触发器、内联及 portal 选择动作；禁用时关闭选择层且不提交旧草稿。SearchField 的 disabled 同时约束文本和清除按钮。

选择器 trigger 的文字/箭头/表面属于 controls.css，选项、滚动区、选中与高亮属于 overlays.css；页面只负责上下文宽度、布局和必要的密度变体。原生按钮直接 SVG 归共享控件中心线约束（Glisse 材质变体不纳入此规则）。原生表单默认几何排除复合控件内部输入以及 hidden/range/file 等非文本输入；不得用更高优先级的页面通用规则覆盖这些控件内部。

### 稳定型表单反馈

有即时验证的创建表单与设置表单可采用 SharedFeedbackField / FeedbackField 的 layout="stable"。标签和反馈位于控件上方同一行网格，反馈靠右；头部始终预留两行提示高度，普通短提示变化不改变输入控件位置。禁止绝对定位覆盖输入框或以省略号隐藏错误；较窄视口、放大字体、超长译文允许自然换行并增加高度。原有横向 Field 和全局/业务错误保留其语义。原生字段及共享控件通过 label/id、aria-describedby、aria-invalid/required 关联，稳定提示区域使用 polite live region，避免重复 assertive 宣告。整数即时校验和提交转换共享同一严格语法及上下限。

### 视觉密度与空间节奏

卡片内边距使用 card-padding / card-compact-padding，卡片间距使用 card-gap，指标使用 metric-padding / metric-font。紧凑、标准、舒展由 tokens.css 赋值，窄屏采用受限的留白和指标字号；触控最小尺寸独立于密度。原生/Glisse 专属主题仍可通过明确的材质变体保留独有外观。侧栏图标槽 nav-icon-slot 与实际 glyph icon-control 分离；指标、菜单尾部采用 icon-caption，智能清单图标块使用 icon-tile / icon-tile-glyph。页面不再以固定行高覆盖共享 task-row-height，或重新规定 DateControl 内部尺寸。使用宽度约束适配上下文，不复制公共控件内部几何。

### 历史选择器退役与语义可见性

删除历史类名须先检查当前仓库全部源码引用、动态拼接、第三方渲染及共享旧入口；文本搜索缺失只作为候选，不能作为自动 purge 的充分依据。混合选择器仅删确认废弃的分支，保留有效分支和级联顺序。统计面板由 StatsView 声明 hidden，WorkspaceMetrics / PointsStats 接收可见性属性，面板不卸载，避免丢失筛选状态。共享 .stats > [hidden] 和 .settings-section[hidden] 仅为语义隐藏提供必要的 display 防护。保留 reduced-motion、打印隔离、退场隔离、第三方兼容等明确用途的 important；不以消灭 important 数量为目标。
