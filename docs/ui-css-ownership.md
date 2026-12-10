# TODO Studio CSS 所有权与审查门禁

## 单向职责
| 领域 | 样式所有者 |
| --- | --- |
| 全局语义、尺寸、主题、密度 | design-system/tokens.css |
| 共享控件内部视觉 | design-system/controls.css |
| 菜单、弹窗结构及状态 | design-system/overlays.css |
| 工作台基础布局 | workbench.css |
| 外壳、工具栏 | shell-design.css / refined-ui.css |
| 导航、任务选择与行结构 | selection-detail.css / workspace-ui.css |
| 详情属性与共享分区 | detail-sections.css |
| V3 专用任务布局、详情适配 | features/tasks/v3/styles/task-shell.css / inspector.css |
| 日历、看板与规划 | features/tasks/v3/styles/planning.css / planning-agenda.css；共享时间块由 planner-layout.css 与 business-design.css 管理 |
| 设置 | components/settings-layout.css；V3 分类模式由 settings-workflows.css 管理 |
| 指标、统计、专注、习惯 | business-design.css / analysis.css / life-workspaces.css |
| 目标、工作流、模板 | settings-workflows.css / template-cards.css |
| 材质与平台例外 | design-system/native-appearance.css / glisse-theme.css / layouts/mobile/android.css |

共享样式导入次序由 src/app-styles.js 持有；V3 专用次序由 task-workspace.css 持有。不得随意调换导入顺序、增加 !important 或为 Studio 新建第二套组件。业务文件可拥有布局、容器查询和真实业务状态，但应优先消费令牌，不重复实现公共控件。Portal 必须验证实际 DOM 所在范围；不要依赖不成立的祖先选择器。

## 审查方式
- npm run check:ui-css：比较当前精确选择器重复组与已审查基线，超过基线失败。仅是局部回归门禁，不是 CSS 正确性证明。
- node scripts/audit-ui-css.mjs --details：列出重复和冲突位置。使用 Vite 已锁定的 PostCSS 解析器，无新增依赖。
- 统计范围：共享全局入口与 V3 样式清单直接引入的 40 个文件，不含候选库、第三方 CSS、其他独立入口或动态样式。
- 只统计根层完全相同选择器和属性的重复/冲突；完整重复规则另计同条件上下文。不能推断不同选择器特异性、简写与长写、动态类名、媒体查询的等价性或死代码。
- 保留 --space-8（32px）作为公开间距刻度，即使当前无静态消费者。相同值但不同语义的令牌不机械合并。
- 变更涉及有意覆盖时，在审查中记录原因；不要为了通过门禁盲目更新基线或删除兼容回退。

## R6 审查结果
相同选择器的同值声明组 9 → 1；冲突值声明组 67 → 53；完整重复规则组 0 → 0；声明 10969 → 10939；规则 3837 → 3825。
归并主要集中于 workbench.css 的历史多轮尺寸声明、refined-ui.css 的任务字号/数字输入及钱包重复规则，以及业务视图的重复声明。最终所有者和原导入顺序保持不变。目标、工作流指标表面与模板边界改为复用已有统计表面令牌，不新加组件。
剩余 53 组是待审查候选（包含有意 fallback 和业务覆盖），不等于 53 个 bug；不直接删除 V2 兼容选择器。


## 第二轮 R10 · 累计修改收敛
- 40 个直接导入的 CSS 文件不变。累计 3893 条规则、11144 条声明；与 R9 结束的 3895/11154 相比，收敛净减少 2 条规则、10 条声明。精确重复组 0、同值组 1、冲突组 53，均未超过原审查基线，未更新基线。
- 只被 Studio 使用的规划令牌不需要 legacy 默认值；热力图响应式令牌回归 tokens.css。保留不同语义的等值令牌，不为了减少计数机械合并。
- 任务页面 origin 与侧栏 section-label 脱钩；普通工作区、任务页、日历吸顶例外分别有明确所有者。公共外壳移动端 14px 规则对 Studio 任务页的覆盖由必要的 profile 特异性解决。
- 静态选择器重复统计不证明没有级联问题。保留 53 组历史候选，不全局删除未经验证的业务/平台兼容规则。详见 TODO Studio 设计规范的第二轮记录。
