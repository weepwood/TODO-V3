# TODO V3 累计代码与 CSS 所有权审查

日期：2026-12-09
基线：4a49a16（本地 origin/main 跟踪引用）
审查终点：9370abc（审查修复之前）
范围：12 个提交、38 个文件、678 行新增、296 行删除。独立 V2 项目不在审查和修改范围内。

## 结论

保留本轮累计实现，不整体回退任何提交。优先修复经静态差异、实际调用点或计算样式验证的冲突；不以选择器重复次数直接判定失效。未发现数据投影拆分改变事务边界的证据。

## 累计实现交叉检查

- b4378dc：record-json、view-projection、entity-continuity 的 3+12+1 个函数或常量声明，忽略 export 修饰后与基线 repository.ts 的声明文本一致；继续使用调用方事务，无新提交或重试边界。SQLite 本地与规模测试复核 200/200（包括原子回滚和 10k/50k/100k 合成任务）。
- 1f04214：图层选项共享，存储键加入账号 UI 偏好允许列表，失败不发布新配置；历史图层不误报为 V3 已支持。
- 0ecf760：专注时长、习惯状态复用展示组件，数据命令与状态仍由 V3 负责。
- 43d8afc、f3bb23b：事件 payload 保留只用于退出动画，逻辑关闭不延迟写入；智能安排/工作周读取取消与版本围栏保持。现有测试覆盖退出、草稿取消、迟到读取、重新打开。
- 1e6529b：日期控件复用后回调可返回拒绝原因，但导航按钮未处理不可表示日期范围；修复前后范围候选计算与禁用。直接文本输入遇到业务范围拒绝时仍只恢复旧值，提示语可进一步改善。
- 5ebf9ac、7d06869：保留复合控件/浮层嵌套几何和连续指示器。修复移动端分段内边距被更高特异性桌面选择器覆盖，以及下拉选项 min-height 被后加载的 product-ui.css 固定值覆盖；新增计算样式断言。
- f375237、6a5c03a：保留卡片布局与指标数值/单位分层。去除专注概览已被覆盖的旧 margin 规则；未改变统计或积分计算。
- 62fc1d8、9370abc：保留两种弹窗共同布局及独立提交机制，未将原生表单拆出提交边界。尚存共享 overlays.css 对 .v3-form 的上下文依赖和基于 className 判断结构化弹窗的历史契约，后续显式变体迁移时统一，不为清理而破坏稳定接口。

## CSS 所有权与修复

| 位置 | 发现 | 处理 |
| --- | --- | --- |
| task-workspace.css / 分段控件 | 移动端变量规则优先级不足 | 对齐桌面选择器，移动实际 padding-inline=6px |
| product-ui.css / 下拉选项 | 固定 34/46px 最小高度遮盖 overlays.css 的密度/触控令牌 | 删除旧 min-height，移动 padding 由 10px 调为 8px 以匹配触控高度 |
| task-workspace.css / 筛选工具栏、未选中批量栏、详情快捷区、日历图层 | 相同选择器跨段覆盖 | 合并现有生效样式，不增加 !important |
| task-workspace.css / 详情备注、同步文字、专注指标 | 分散或已被覆盖声明 | 合并或移除无效属性 |
| controls.css / 分段按钮与日期错误边框 | 同选择器重复定义 | 合并到公共控件规则，保留错误反馈 |
| business-design.css / review-toolbar、report-page-tools | 两个现有 Segmented 调用均显式 segment-track，旧 not(segment-track) 分支无对应调用 | 删除旧分支；保留 stat-card-heading 的独立调用规则 |
| task-workspace.css / 旧专属类 | 全仓跟踪 JS/TS/JSX/TSX 源码及非 CSS 非文档引用未发现下列类 | 删除对应选择器，保留仍使用的 v3-account-host、v3-plan-dot、v3-plan-task 和 v3-plan-event |

已删除的专属类：v3-form-field、v3-checklist、v3-account-toolbar、v3-plan-groups、v3-plan-card、v3-timeline、v3-timeline-scale、v3-timeline-track、v3-timeline-cell、v3-timeline-row。不是依据单次页面 CSS coverage 删除。

## 静态计数

使用项目已安装的 PostCSS 解析 Git 跟踪的 src 下 36 个 CSS 文件。普通规则计数不含 keyframes 的帧规则。选择器按原文拆分，以完整外层 at-rule 条件链与选择器文本为键，不规范化空白/等价表达式；同键多处定义计为一组重复，重复组内同一属性出现两次以上计为属性重叠组（不判断值相等、不展开 shorthand、不推断实际级联胜者）。这是审查线索，不是实际缺陷数或未使用 CSS 数。

| 指标 | 远程基线 | 审查前 | 修复后 |
| --- | ---: | ---: | ---: |
| 普通规则 | 4296 | 4318 | 4289 |
| 相同选择器/条件重复组 | 331 | 330 | 321 |
| 上述组中属性重叠组 | 161 | 154 | 148 |
| !important 声明 | 64 | 64 | 63 |

## 保留的历史风险（未验证前不得盲删）

1. 工作台入口导入多代历史样式；workbench、workbench-interactions、product-ui、refined-ui、polished-ui、visual-system、selection-detail 等文件对 heading、quick-add、detail-content、field 的规则存在跨文件级联。尤其移动端详情 content 的 padding 有多次同选择器覆盖。后续以实际入口的加载顺序、共享 V2 参考调用、桌面/移动/触控/主题计算样式快照逐个收敛。321 组不等于 321 个缺陷，仍需审查。
2. 主题有自己的合理覆盖；玻璃分段库并非原生 segment-track 的 DOM。保留主题、强制颜色、减少动态效果、弹窗退出与拖拽手势必要规则；不全局删除 !important 或提高选择器权重。
3. 部分共享 JS 组件仍通过 ComponentType<Record<string,unknown>> 桥接，运行时契约检查不等价于完整类型安全；UI 根组件等价性仍为 0/15。
4. 规划输入范围拒绝的显式提示、工作周异步预览的更多取消场景、全部页面/主题交叉覆盖与真实设备验证仍需补充。
5. 生产构建通过，但 AuthenticatedHost 仍约 1235.71 kB（gzip 383.07 kB），存在既有大分块警告；不通过改警告阈值伪装优化。

## 验证

- 541/541 常规测试，200/200 本地及规模测试。
- 分析工作台、次级工作台、多主题视觉、详情交互四套真实浏览器测试通过。第二轮去除确定无效的回顾兼容分支和合并剩余声明后，分析与详情两套重跑通过；常规测试及生产构建重跑通过。
- 经典/暖色原生/液态玻璃 × 浅深色 × Chromium/WebKit × 1440/390 的 24 组合，8 个密度字号组合通过；新增下拉密度高度、分段移动内边距及 1900-01-01 / 9998-12-31 每日规划边界检查。
- TypeScript、架构约束、git diff --check、生产构建通过。
- 本次未执行全套 13 个浏览器专项、完整原版 E2E、PostgreSQL 多设备、原生或真实云端验证。不发布，不推送，不操作真实用户数据。
