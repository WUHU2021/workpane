# Back up and restore Workpane

[简体中文](zh-CN/BACKUP.md)

Stop **all** processes that write Workpane data before copying it, including the app and scheduler. Back up the entire data directory. It contains the Workspace and Task databases, pending reminders and delivery state, browser subscriptions and VAPID keys, saved Experience state, file originals and the operator credential. Store backups privately. Preview sockets are recreated at startup.

For a local installation, run:

```sh
node scripts/data-backup.mjs backup /path/to/stopped/data /path/to/new-backup
node scripts/data-backup.mjs restore /path/to/new-backup /path/to/new-data
```

The destination must not exist. The tool verifies the databases on the staged copy before promoting it. Start the restored instance with its own data directory and ports. Keep `WORKPANE_PUSH_DISABLED=true` for rehearsals. Never run the original and restored schedulers simultaneously against the same live subscribers. A backup can contain reminders that became due while the app was offline. Review the pending plan and delivery history before enabling push on the restored host.

For Compose, stop the app and preview with `docker compose stop`. Read or restore the named data volume from a temporary container. For example, use `docker compose run --rm --no-deps -v "$PWD/backups:/backups" app node scripts/data-backup.mjs backup /data /backups/workpane-archive` after creating the writable backup directory. Restore into a new, stopped data volume, copy to a fresh destination, then point the replacement instance at that restored data. Keep the original backup until the new instance can read a known Workspace, task and attachment.

`scripts/backup.js` is the older single-database SQLite snapshot utility.
