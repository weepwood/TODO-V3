---
version: 1
slug: "src-features-mobile-v3-mobileworkspace-tsx"
primary_target: "src/features/mobile/v3/MobileWorkspace.tsx"
related_targets: ["src/platform/v3/WorkspaceEntry.tsx"]
---

# TODO V3 手机 Web 工作区

## Direction contract

THESIS — 从今天的待办直接开始。独立单列导航把完成、添加和编辑放在手边，复杂规划留给完整工作区。

OWN-WORLD — 延用工作区的浅色纸面、深色主题、靛蓝选中态与 Lucide 线形图标。标题和操作对齐，任务行以圆形完成按钮、短元信息与细分隔线建立节奏。

STORY — 先看日期和待办，分辨延后与今天的安排，轻触完成或打开详情。新增后可马上核对任务，在原入口继续操作。

FIRST VIEWPORT — 左上是醒目的今天与本地日期，右上是查找和已完成入口。中间按日程分组，底部固定导航，中央新增按钮是唯一实色主操作。

FORM — seed: none (pinned) “先做独立手机 Web 界面，复用现有业务逻辑”

FINISH — unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
