# 备份和恢复 Workpane

[English](../BACKUP.md)

备份前停止一切会写入数据目录的进程，包括应用和调度器。复制整份数据目录，其中包含 Workspace 和任务数据库、待投递提醒、投递状态、设备订阅与 VAPID 密钥、Experience 保存状态、文件原件和操作员凭证。私下保存备份。预览 socket 在启动时重新创建。

本机安装可运行：

```sh
node scripts/data-backup.mjs backup /path/to/stopped/data /path/to/new-backup
node scripts/data-backup.mjs restore /path/to/new-backup /path/to/new-data
```

目标目录必须不存在。工具在将暂存副本放入目标位置前验证数据库。恢复时为实例配置单独的数据目录和端口。演练期间保持 `WORKPANE_PUSH_DISABLED=true`。避免原实例和恢复实例同时向同一批设备调度提醒。备份中可能包含停机时已经到期的计划，恢复真实推送前先核对待投递计划与历史记录。

Compose 下先执行 `docker compose stop`。创建容器用户可写的备份目录，再使用 `docker compose run --rm --no-deps -v "$PWD/backups:/backups" app node scripts/data-backup.mjs backup /data /backups/workpane-archive`。恢复到新的已停止数据卷，先写入空目标，再让恢复实例使用该数据。回读已知 Workspace、任务和附件后再处理原备份。

`scripts/backup.js` 是旧版单库 SQLite 快照工具。
