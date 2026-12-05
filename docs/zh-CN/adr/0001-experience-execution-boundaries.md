# Experience 运行边界

[English](../../adr/0001-experience-execution-boundaries.md)

**状态** · 根据当前实现记录的架构。

作者提供的计算在受限的 QuickJS Worker 中运行，预览在使用隔离资源的 Chromium 进程中执行。调用者可在发布前操作草稿，网络和宿主写入由宿主控制。服务端授权已声明的 Task、内容及附件动作。

SQLite 保存发布修订与持久 State。Workspace State 供工作区共享，Personal State 归已授权的用户，View State 随视图退出而清除。写入回执在事务内处理。异步等待 Worker 校验期间可能已有重试成功，因此写事务需要在修改前重查回执。

变更后用 [Experience HTTP 与浏览器场景](../TESTING.md)验证。
