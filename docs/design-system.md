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
