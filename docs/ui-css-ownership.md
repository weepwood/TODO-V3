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

## R6 审查结果
相同选择器的同值声明组 9 → 1；冲突值声明组 67 → 53；完整重复规则组 0 → 0；声明 10969 → 10939；规则 3837 → 3825。
归并主要集中于 workbench.css 的历史多轮尺寸声明、refined-ui.css 的任务字号/数字输入及钱包重复规则，以及业务视图的重复声明。最终所有者和原导入顺序保持不变。目标、工作流指标表面与模板边界改为复用已有统计表面令牌，不新加组件。
剩余 53 组是待审查候选（包含有意 fallback 和业务覆盖），不等于 53 个 bug；不直接删除 V2 兼容选择器。


## 第二轮 R10 · 累计修改收敛
- 40 个直接导入的 CSS 文件不变。累计 3893 条规则、11144 条声明；与 R9 结束的 3895/11154 相比，收敛净减少 2 条规则、10 条声明。精确重复组 0、同值组 1、冲突组 53，均未超过原审查基线，未更新基线。
- 只被 Studio 使用的规划令牌不需要 legacy 默认值；热力图响应式令牌回归 tokens.css。保留不同语义的等值令牌，不为了减少计数机械合并。
- 任务页面 origin 与侧栏 section-label 脱钩；普通工作区、任务页、日历吸顶例外分别有明确所有者。公共外壳移动端 14px 规则对 Studio 任务页的覆盖由必要的 profile 特异性解决。
- 静态选择器重复统计不证明没有级联问题。保留 53 组历史候选，不全局删除未经验证的业务/平台兼容规则。详见 TODO Studio 设计规范的第二轮记录。
