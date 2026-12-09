# UI 组件选型实验

本地实验，不是正式工作台迁移。首次运行 `npm run ui:compare:install` 安装实验专属依赖，再运行 `npm run ui:compare`，打开
http://127.0.0.1:4201/comparison.html 。同端口的组件展厅可跳转到实验页。
现有 4198 合成数据演示保持独立，实验不进入 Pages 或正式构建入口。

四个独立 iframe 使用同样的任务场景，保留各库自身默认尺寸与配色：
- TODO V3：真实共享控件。
- Radix Themes 3.3.0：Indigo / Medium。
- shadcn/ui New York v4：官方 registry 源文件（各文件标明来源、附 MIT 许可证），仅调整本地 import，使用 Neutral 主题与 Tailwind v4。
- Mantine 9.9.0：Indigo / Medium。

展示按钮、输入、下拉、开关、复选框、视图切换和弹窗；主题与重置仅作用于实验 iframe。
`node scripts/test-ui-comparison.mjs`（服务运行时）验证 Chromium / WebKit 两主题下的操作。
生成的 Tailwind CSS 不入库，由启动命令重建。不要将候选库直接引入业务组件，先确定主方案；候选依赖由实验目录独立 package.json / lock 管理，根项目锁文件保持不变；正式迁移前需独立审查选定库依赖。

初步测量（默认按钮，桌面）：原版 36px / 8px，Radix Themes 32px / 4px，shadcn 36px / 8px，Mantine 36px / 8px。尺寸并非统一强制，后续选定方案再对齐。
