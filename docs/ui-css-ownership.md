# TODO Studio CSS 所有权与审查门禁

## 单向职责

下表路径相对 `src/`。沿用 [共享入口](../src/app-styles.js) 和 [V3 样式清单](../src/features/tasks/v3/task-workspace.css) 的现有导入顺序。表格按职责归类，不代表级联顺序。

| 层级与所有者 | 负责内容与边界 |
| --- | --- |
| `design-system/tokens.css` | 色彩、字号、圆角、间距、密度及动效的基础与语义令牌，含主题和偏好映射。 |
| `design-system/controls.css` | 公共按钮、输入、选择器、开关等控件的内部视觉、交互状态及共享表面。 |
| `design-system/overlays.css` | 菜单、选择浮层与弹窗的结构、定位和进出状态样式。焦点管理和关闭行为沿用组件契约。 |
| `workbench.css`、`layouts/`、`shell-design.css`、`refined-ui.css` | 基础布局、工作区容器、外壳轨道和工具栏。桌面与窄屏兼容导航沿用各自布局。 |
| `selection-detail.css`、`workspace-ui.css`、`detail-sections.css` | 共享任务行基础几何和选中状态归 `selection-detail.css`，导航及工作区结构归 `workspace-ui.css`，详情属性与共享分区归 `detail-sections.css`。 |
| `features/tasks/v3/styles/` | V3 布局适配、容器查询和业务状态。任务、详情与编辑区分别由 `task-shell.css`、`inspector.css`、`editorial-task-canvas.css` 适配。 |
| 日历、看板与规划 | V3 目录内的 `planning.css`、`planning-agenda.css` 负责视图，共享时间块由 `planner-layout.css`、`business-design.css` 管理。 |
| 设置和业务模块 | 共享设置布局归 `components/settings-layout.css`，共享指标归 `business-design.css`。V3 目录内的 `settings-workflows.css`、`template-cards.css`、`analysis.css`、`life-workspaces.css` 分管分类与工作流、模板、统计、专注及习惯。 |
| `features/mobile/v3/phone.css`、同目录 `phone-*.css` | 独立手机 Web 的页面结构、触控目标、安全区及分功能布局。与桌面工作区的窄屏兼容布局分开验收。 |
| `design-system/native-appearance.css`、`design-system/glisse-theme.css`、`layouts/mobile/android.css` | 限定在对应材质、平台的例外，保留可访问性降级和平台兼容。 |

## 变更与审查

- 先定位属性所有者，在原层修正。保留导入顺序，不新增 `!important` 压过已有规则。业务布局复用公共控件与令牌，Portal 按挂载后的实际 DOM 检查祖先范围。
- 不机械合并等值不同义的令牌。保留 `--space-8`（32px）公开刻度，即使当前无静态消费者。
- 删除旧声明前，先核对相关主题和视口的计算样式、交互状态与[截图](ui-visual-baseline.md)，再复验变更结果。记录有意覆盖、回退和兼容规则的原因，保留未经验证的历史选择器。
- `npm run check:ui-css` 按[历史阈值](ui-css-audit-baseline.json)检查完整重复、同值和冲突组，分别为 0、1、53。出现增长先定位来源，不提高阈值过关。
- `node scripts/audit-ui-css.mjs --details` 使用 Vite 已锁定的 PostCSS 列出位置。[脚本](../scripts/audit-ui-css.mjs)当前读取共享入口直接导入的 28 个文件、V3 清单的 13 个文件和独立手机目录的 12 个 CSS 文件，共 53 个。历史 40 个文件的统计留在下文。未列入这三处的组件导入、第三方 CSS、其他独立入口和动态样式不在统计内。
- 同值与冲突仅比较根层完全相同的选择器和属性，排除 `:root` 和自定义属性。完整重复规则另按相同条件上下文统计。结果无法判断不同选择器特异性、简写与长写、动态类名、媒体查询的等价性或死代码。

## U8 空状态、动效与覆盖收敛（2026-12-30）

- 空态的层次和动作归 WorkspaceState 与 PhoneRows，样式分别归 `features/tasks/v3/styles/secondary-workspaces.css` 和 `features/mobile/v3/phone.css`。看板继续复用 BoardView，完整空态与列内提示分开。退出层由 `workbench-interactions.css` 绘制，手机通知的安全区与按钮归 phone.css。
- 深色悬停底、开关滑块、遮罩归 tokens.css，暖色说明与手机渐变材质特例归 native-appearance.css，预览样片归 glisse-theme.css。设置长说明和换行归 settings-layout.css 与 phone-settings.css。手机文件继续只用 `.phone-` 选择器。
- 减少动态效果的统一规则在 tokens.css 中以媒体条件和重要声明兜底，涵盖行内排序过渡及后载样式。业务样式不增加重要声明。planning.css 只给月历事件列表定义 `--layout-deferral:1ms`，其 min-height 过渡时长保持 0 秒。
- 53 个文件的完整重复 / 同值 / 冲突 **0 / 0 / 45 → 0 / 0 / 1**。按 app-styles.js 顺序删除 48 条早期覆盖，原门槛不变。workbench.css 的轨道、导航、标题、日期与日程等保留后置值。看板和习惯的原声明让位于 visual-system.css、business-design.css 或同文件后置规则。详情、历史、数量习惯与组件展厅同样只移除被覆盖的属性。唯一保留组为 `[data-disclosure-moving]` 的 overflow 兼容回退。详见 [U8 文件职责和复跑清单](ui-u8.md)。
## U7 设置、菜单与反馈（2026-12-30）

- `components/settings-layout.css` 统一设置标题、导航、分组卡、键值网格、选中态、外观预览和兼容模块。移除 `features/tasks/v3/styles/settings-workflows.css` 中清零卡片和重画导航的规则，仅保留分类模式的章节几何与原业务区域。共享设置不依赖 Vite 与 esbuild 两种入口的先后次序。`clean-rows.css` 管快捷键行，`workbench.css` 管归档摘要和差异值，`business-views.css` 管清单状态与预设编辑，`selection-detail.css` 管属性编辑及任务菜单专用几何。
- `design-system/tokens.css` 提供遮罩、弹窗阴影、菜单内距、标题和提示浮层令牌。`design-system/overlays.css` 管弹窗外壳、描述、菜单几何、选中与键盘轮廓及兼容 toast 主体。原 `styles.css` 的 toast 层级 10 被 `workbench.css` 的 80 覆盖，合并后仍为 80。`workbench-interactions.css` 交出描述样式。`refined-ui.css` 继续管窄屏位置、动画和录入底部面板。`design-system/controls.css` 继续管六种共享浮层表面、开关、分段、操作按钮和危险确认。`detail-sections.css` 管属性浮层。`command-points.css` 仅管命令面板内部，搜索框仍由公共控件维护。
- V3 样式目录的 `foundation.css`、`task-shell.css`、`workspace-controls.css` 分管行内通知、状态栏、Portal 内设备与历史及平台表单。正文中的 `.v3-workspace` 不能作为 Portal 祖先。`design-system/glisse-theme.css` 和 `native-appearance.css` 只管理材质例外与样片。独立手机的设置、状态反馈和遮罩由 `phone-settings.css`、`phone.css` 负责。
- 审计覆盖 53 个文件。完整重复 / 同值 / 冲突由 **0 / 0 / 46** 降至 **0 / 0 / 45**，减少的是 toast 层级冲突。未改导入清单或阈值。审计范围外的 `calendar-productivity.css` 负责显示配置与日历弹层，`layouts/desktop-workbench.css` 管桌面设置入口。两者已随全部 24 个改动样式文件补做 PostCSS 解析。详见 [U7 复跑清单](ui-u7.md)。

## U6 独立手机 Web

- `features/mobile/v3/phone.css` 在 `.phone-app` 内派生手机字号、留白、触控和渐变端点。色彩、字号阶梯、密度、圆角和动效仍由 `design-system/tokens.css` 提供。手机文件负责独立标题栏、今天概览、分组、圆勾、清单副行、日期和时长、完成通知、底栏、安全区、详情与录入卡片、横屏和可访问性降级。清单目录卡面限于 `.phone-scroll>main>.phone-menu`，避免影响手机设置与选择器。
- 同目录 `phone-checklist.css` 负责检查项编辑，`phone-capture.css` 管自选日期与标签，`phone-advance.css`、`phone-move.css`、`phone-tags.css`、`phone-reminders.css` 管详情子页。日历、搜索、习惯、专注的局部布局归 `phone-calendar.css`、`phone-search.css`、`phone-habit.css`、`phone-focus.css`。日历七列保留至少 44px 的日期按钮。手机 `phone-settings.css` 只接令牌。
- 桌面与兼容窄屏、共享设置弹窗、菜单、日历图层与公共样式导入顺序不变。无新增 CSS 文件、依赖、字体或 `!important`。审计 53 个文件，完整重复 / 同值 / 冲突 **0 / 0 / 46**，阈值不变。实机与浏览器复核见 [U6 清单](ui-u6.md)。

## U5 每日规划、看板与四象限

- `design-system/tokens.css` 复用 U1 的卡面、边线、字号、密度、间距和优先级色，补齐两种视觉偏好的列头与栅格令牌。四个 `--planning-quadrant-*` 仅为象限小圆点配色。`--planning-block-radius` 负责每日时间块与移动预览，短块使用小圆角。
- `features/tasks/v3/styles/task-shell.css` 为 U2 行和 `.v3-planning .v3-plan-row` 共用的按钮提供真实命中区、圆环、优先级、按压、完成与强制颜色。保留原列表的选择、拖柄和详情选择器。`editorial-task-canvas.css` 继续独占 `.v3-today-overview` 的布局、数值与窄容器换行。
- 同目录 `planning.css` 负责规划行双按钮栅格、焦点与完成标题，以及看板和四象限的列、计数、卡片、清单彩点、元数据和落点反馈。`planning-agenda.css` 仅在 `.planner` 内提供进度带的强调边、时间轴和待安排卡面、时间块与预览、列表和日期标记。移除 `foundation.css` 失去使用者的优先级点和旧三卡列数适配。原时间块的定位、手柄命中与冲突轮廓保持原所有者。
- U4 的 `.v3-calendar-surface`、`rounded`、图层与浮动镜像边界保留。本批无新增 CSS 文件、导入、字体、依赖或 `!important`，未调整审计阈值。详见 [U5 记录](ui-u5.md)。

## U4 · 日历（2026-12-30）

- `features/tasks/v3/styles/planning.css` 管理月历、周历的选项行、图层复选框、显示预览、事件与图例、今日和选中态、周时间刻度、全天分隔、更多日程、年历及当日日程。沿用原网格的吸顶、无裁切外框和列表高度更新时序。未改同文件的规划、看板或四象限规则。
- `PropertyActionPopover` 的定位、视口碰撞和回焦由共享组件负责。`.property-popover.v3-calendar-options` 在 Portal 中按两列排布，沿用共享可用高度与滚动，层级 49 低于显示配置遮罩 50 和对话框 51。FullCalendar 7 的 `popoverClass` 和 `eventClass` 给挂在 body 的浮层和事件镜像保留作用域。使用公开 hook、`aria-current=date` 和 `--fc-event-color`，不引用库生成的压缩类名。保留共享 `calendar-productivity.css` 的标题行数、事件密度和未知月份底纹。
- `features/tasks/v3/styles/planning-agenda.css` 单独拥有 `body>.v3-agenda-drag` 的浮动拖柄外观。原位置、尺寸和触摸监听不变。未新增样式导入、依赖或 `!important`，未改审计阈值。53 个文件的完整重复 / 同值 / 冲突为 **0 / 0 / 46**。应用与演示夹具加载次序不同，两种入口的计算样式按 [U4 复跑清单](ui-u4.md) 核对。

## U3 · 详情栏卡片化（2026-12-30）

- `features/tasks/v3/styles/inspector.css` 负责 `.v3-inspector` 的固定状态栏、标题勾选、属性键值行、备注、检查项进度条、子任务、专注、附件及子页卡面。原版 `.detail-section-card` 和 Studio `.v3-inspector-card` 共用 U1 的 `--card`、`--line`、`--radius-surface` 和 `--inspector-gap`。移除原先压平卡片和裁掉属性标签的 V3 规则。玻璃面板底色继续归 Glisse，拖动中的卡片使用共享拖动反馈。
- `detail-sections.css` 保留共享编辑器、原版排序、折叠及拖柄定位。`task-shell.css` 的详情顶栏间距和原版摘要兼容规则保留。容器窄至 280px 时，为步进和多操作控件留出整行。兼容窄屏与粗指针使用 `--control-touch-height`，复选框通过关联标签扩展点击区域。强制颜色使用系统勾选色、焦点轮廓和原生进度条。未改独立手机、公共控件、导入清单与 CSS 门槛，未新增 `!important`。
- `npm run check:ui-css` 覆盖 53 个文件，完整重复 / 同值 / 冲突为 **0 / 0 / 46**。Vite 和演示夹具的样式顺序仍有差异。按 [U3 复跑清单](ui-u3.md) 分别核对两种入口的计算样式、键盘及触控。

## U2 · 任务行与列表（2026-12-30）

- `features/tasks/v3/styles/task-shell.css` 管理专属任务画布的真实按钮与视觉圆圈。按 `--task-hit`、`--task-disc` 分开命中和绘制，`--task-title-start` 供分组、分隔线和录入对齐使用。兼容窄屏仍用原双轨及无元数据回退，宽屏粗指针单独留出拖柄位。仅在 V3 宿主内给挂到 body 的退场层复用圆圈。删除已由画布接管的经典材质实线表单、纸面组和选中内阴影覆盖。
- `features/tasks/v3/styles/editorial-task-canvas.css` 管理 Studio 页头以及两套桌面外观共用的今天概览、虚线录入、分组卡片、选中、按钮显隐、桌面副行和徽标。宽窄判断使用工作区容器和真实指针能力。继续保留 `selection-detail.css` 的行高、留白、虚拟行和标记基础，`desktop-list-interaction.css` 的精细指针拖柄定位，以及 `focus-appearance.css` 的键盘轮廓。业务页与独立手机不匹配画布选择器。
- 独立手机仅调整 `features/mobile/v3/phone.css` 里已完成圆圈的填充、描边与勾色。共享优先级、颜色、动效和字体均取自既有令牌。未更换导入清单、引入新依赖或添加 `!important`。
- 本批 `npm run check:ui-css` 统计 53 个文件，完整重复 / 同值 / 冲突 **0 / 0 / 46**，与 U1 持平。门槛文件未变。应用与 esbuild 夹具的加载次序仍有差别，实际计算样式及拖放命中待按 [U2 复跑清单](ui-u2.md) 复核。

## U1 · 双端令牌与单侧栏（2026-12-30）

- `design-system/tokens.css` 统一主题、状态与优先级，提供 `--card`、`--accent-soft`、`--radius-badge`、`--font-task-title`、`--font-badge` 及标题字重。经典材质的表面别名在含 `.v3-workspace` 或 `.phone-app` 的文档根生效，Portal 同源。删除 Studio 蓝色二次覆写、独立圆角与密度高度表，保留其控件字重、字号、局部间距和可选材质。控制高度统一 32/36/40px，任务操作槽仍为 28/32/36px，待 U2 与行几何一起验收。
- `styles.css`、`product-ui.css`、`workbench.css`、V3 `task-shell.css` 与 `phone.css` 分别将旧描边、窄屏伪元素、圆点、桌面及手机勾选映射至 `--priority-low/medium/high`。保留勾选形状与原拖放命中区。手机只接色彩。普通表面取消投影，`--v3-paper-shadow` 保留零尺寸透明值以兼容叠加边线与焦点环的阴影列表。原生与玻璃材质继续拥有其装饰。
- `shell-design.css` 管桌面三列及折叠，负列号从详情端定位，兼容入口仍为四列。`features/tasks/v3/styles/foundation.css` 管共享页标题，`editorial-task-canvas.css` 取消标题额外减 3px 并处理任务页工具栏外壳。`navigation-motion.css`、`workspace-controls.css` 清除 V3 桌面模块栏专属规则。`design-system/glisse-theme.css` 将玻璃导航选中层接入单侧栏。设置色板六项栅格由 `components/settings-layout.css` 管理。
- **审计外**的 `layouts/desktop-workbench.css` 负责桌面品牌、搜索、侧栏标题与计数、底部账号及工具、焦点、工具栏和侧栏动效，独立于未改动的 `layouts/sidebar-sort.css` 拖动与折叠规则。仅在桌面覆盖 `design-system/disclosure.css` 时长。旧的暗色模块栏样式已移除。未调整清单、审计脚本或门槛。详见 [U1 改动与验证](ui-u1.md)。

## 九批计划批次 7 · 任务行与选择状态

### 入口与级联

- `src/v3-entry.jsx`、兼容入口 `src/main.jsx`、演示 `tests/v3/fixtures/ui-demo.tsx` 和测试入口 `tests/v3/ui-entry.tsx` 均导入 `app-styles.js`。相关共享文件的先后顺序为 `workbench` → `workbench-interactions` → `refined-ui` → `workspace-ui` → `visual-system` → `shell-design` → `selection-detail` → `business-design` → `clean-rows` → `desktop-list-interaction`。兼容入口仍渲染 `.app.v2`，保留 `:is(.v2,.v3-shell)` 的两个分支。
- `WorkspaceEntry` 的桌面及窄屏兼容布局都使用 `TaskWorkspace` 和 `task-workspace.css`。独立手机分支另载 `MobileWorkspace` 和 `phone.css`，根为 `.phone-app`，不匹配上述前缀。共享层的胜者不依赖桌面分支加载。
- Vite 应用先加载全局样式，再按需加载桌面样式。esbuild 的演示、矩阵和拖柄夹具把 V3 清单排在共享清单之前。两份清单各自的内部顺序一致。已选栏同时带 `.bulk-bar.v3-bulk-bar`，`task-shell.css:17` 和 `selection-detail.css:48` 的已选规则同为 `(0,3,0)`。前者在应用中胜出（间距 6px、控件圆角），后者在这些夹具中胜出（7px、9px）。保留这个既有差异。

### 删除与迁移

下表均省略 `:is(.v2,.v3-shell)` 前缀。删除和迁移前的行号以 `11082fe` 为准。每对声明都在根层，选择器、属性和重要性相同，只删除靠前的一条。第三列记录同选择器胜者及迁移后位置，特定视图仍可再覆盖。

| 选择器与属性 | 删除的早期声明 | 胜者及职责 |
| --- | --- | --- |
| `.task-body` 的 `gap` | `workbench.css:11` 2px | `workbench.css:41` 3px 移至 `selection-detail.css:233`，与正文收缩、截断同处。 |
| `.task-group` 的 `margin` | `workbench.css:2` 12px 0 24px | `workbench.css:11` 10px 0 19px 留在原位。`refined-ui.css:10` 再设下边距 22px，后移简写会覆盖它。 |
| `.list-caption` 的 `font-size` | `workbench.css:11` 11px | `workbench.css:46` 12px 移至 `selection-detail.css:43`。任务模块在同文件第 163 行使用 `--font-body`。 |
| `.list-caption` 的 `letter-spacing` | `workbench.css:11` .2px | `workbench-interactions.css:8` .01em。`workspace-ui.css:16` 的 `.task-group .list-caption` 特异性更高，保留分组字重与字距。 |
| `.list-caption` 的 `border-bottom` | `workbench.css:46` 1px 实线 | `selection-detail.css:33` 的 0 现位于第 43 行。保留 `workbench.css` 的 `padding` 原位，避免跨过 `visual-system.css:50` 的 `padding-block`。 |
| `.bulk-bar` 的 `gap` | `workbench.css:38` 8px | `refined-ui.css:15` 12px 为基础值。已选和未选分支由 `selection-detail.css:48–51` 分别设为 7px 和 14px，再按入口处理 V3 覆盖。 |
| `.task-content` 的 `container-type` | `selection-detail.css:34` inline-size | `business-design.css:455` 同时定义 `work-area` 和 `inline-size`，统一提供查询容器。 |
| `.task-content>.heading` 的 `gap` | `selection-detail.css:35` 12px | `business-design.css:456` 的 `var(--space-3)` 胜出。保留共享对齐、下内边距、容器查询及 V3 标题适配。 |

**迁移时核对的中间规则**

- 正文和焦点归 `selection-detail.css:29,233–235`。原 `workbench.css:15,41,113` 的最小宽度、截断、间距和行轮廓在跨过的规则中没有同目标同属性竞争。`shell-design.css:29` 设正文行高，`workbench-interactions.css:7` 设正文按钮焦点。分组字号迁移跨过的规则只调整该标题的字重、字距、颜色及内边距。
- 行操作显隐归 `selection-detail.css:33–41,80–81`。原 `workbench.css:44–45,71` 与 `workspace-ui.css:17–18,21` 的多选、拖柄、更多按钮保持各自静止透明度，合并同为 1 的悬停、聚焦和勾选反馈。中间的手势和触控尺寸规则不设这些按钮的透明度。在 `@media(max-width:860px)` 内，只有更多按钮的显隐规则还要求 `.compact-mobile`。
- 已选栏及其文字按钮由 `workspace-ui.css:25–27,30` 移至 `selection-detail.css:48–50,82`。中间的 `shell-design.css:23` 只管隐藏栏的 `display`，其他文字链接规则限于历史或规划区域。积分输入结构留在 `workspace-ui.css`。
- Studio 编辑画布的 `[data-task-canvas=editorial] .task-row[data-row-id]` 及子规则从 `task-shell.css:354–383` 整块移至 `editorial-task-canvas.css:86–115`，保留嵌套、精细指针条件和桌面限定，仍在多选与日期按钮之前。中间九份清单样式中仅 `navigation-motion.css:32` 直接命中任务行正文，设置的是此块未声明的 `min-height`。目标文件前部只处理标题、录入与分组。

### 保留的交互边界

- `selection-detail.css:24–32,78–92,226–227` 使用行高和内边距令牌，管理虚拟行间距、选中标记和分隔线。`workbench.css:2` 的 `.task-row.checked` 不限定祖先，保留在按住和拖动背景规则之前。窄屏 `.task-row:not(.checked).selected` 仍在 `refined-ui.css:77` 之后恢复选中底色。`clean-rows.css` 隐藏未选标记，`desktop-list-interaction.css` 再显示桌面仅勾选标记并保留 21px 拖柄区域。
- `task-shell.css:109–176` 保留窄屏元数据网格与无元数据回退、Studio 拖柄命中和桌面 32px 完成按钮。`product-ui.css:45–49` 保留窄屏 44px 完成按钮。`editorial-task-canvas.css` 管理画布选中、勾选、焦点和多选替换槽位。保留基础字号及其窄屏、大字覆盖，也保留导航 `.sidebar` 间距和详情首组内边距，后两项属于其他区域。

本批 53 个文件，527376 → 527107 字节，4578 → 4573 条规则，13405 → 13396 条声明。完整重复、同值、冲突组从 0/1/53 降至 0/0/46。8 条早期声明被删除，合并显隐规则再少 1 条声明。阈值不变。沙箱外双引擎复验已完成：任务行几何、拖柄、长按选择与点按完成、视觉一致性通过，80 张[截图矩阵](ui-visual-baseline.md)改前（11082fe）与改后逐张哈希一致。

## R6 审查结果
相同选择器的同值声明组 9 → 1；冲突值声明组 67 → 53；完整重复规则组 0 → 0；声明 10969 → 10939；规则 3837 → 3825。
归并主要集中于 workbench.css 的历史多轮尺寸声明、refined-ui.css 的任务字号/数字输入及钱包重复规则，以及业务视图的重复声明。最终所有者和原导入顺序保持不变。目标、工作流指标表面与模板边界改为复用已有统计表面令牌，不新加组件。
剩余 53 组是待审查候选（包含有意 fallback 和业务覆盖），不等于 53 个 bug；不直接删除 V2 兼容选择器。


## 第二轮 R10 · 累计修改收敛
- 40 个直接导入的 CSS 文件不变。累计 3893 条规则、11144 条声明；与 R9 结束的 3895/11154 相比，收敛净减少 2 条规则、10 条声明。精确重复组 0、同值组 1、冲突组 53，均未超过原审查基线，未更新基线。
- 只被 Studio 使用的规划令牌不需要 legacy 默认值；热力图响应式令牌回归 tokens.css。保留不同语义的等值令牌，不为了减少计数机械合并。
- 任务页面 origin 与侧栏 section-label 脱钩；普通工作区、任务页、日历吸顶例外分别有明确所有者。公共外壳移动端 14px 规则对 Studio 任务页的覆盖由必要的 profile 特异性解决。
- 静态选择器重复统计不证明没有级联问题。保留 53 组历史候选，不全局删除未经验证的业务/平台兼容规则。详见 TODO Studio 设计规范的第二轮记录。
