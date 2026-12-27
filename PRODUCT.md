# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

个人任务管理者在桌面上规划工作，在手机上查看安排、随手记下任务和更新进度。

## Product Purpose

TODO V3 让用户从收集、整理到执行和回顾都围绕同一份任务记录进行。重要操作要能核对结果，遇到冲突时保留用户输入。

## Positioning

工作区以任务为中心，把清单、日历、专注、习惯和统计串在一起。手机 Web 单独组织页面和操作，复用现有业务逻辑。

## Operating Context

常用路径是查看今天、快速添加、调整安排和完成任务。桌面工作区还承担多栏编辑、规划、批量处理等操作。

## Capabilities and Constraints

通过 V3 应用接口读写，沿用版本检查、本地持久化和原有同步边界。界面入口不改变账号或数据范围。原生包、正式账号和线上服务不属于手机 Web 的本地验收范围。

## Brand Commitments

保留 TODO V3 名称、中文任务术语和现有外观设置，遵循 DESIGN.md。

## Evidence on Hand

tests/v3/fixtures/ui-demo.tsx 提供隔离合成数据。界面预览和浏览器测试仅代表该环境，不能据此推断真实用户或云端运行情况。

## Product Principles

- 让当前要做的事清晰可见，主要操作易于触达。
- 在执行前呈现智能识别结果，允许保留原文。
- 保存失败时保留编辑内容，区分本机保存和同步确认。
- 手机与桌面使用同一套业务规则，分别组织交互。
