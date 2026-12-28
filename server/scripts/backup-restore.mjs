#!/usr/bin/env node
/**
 * 博韵云创 · 数据库与素材备份 / 定向恢复指定项目 CLI 工具
 *
 * 用法：
 *   node server/scripts/backup-restore.mjs backup [备注说明]
 *   node server/scripts/backup-restore.mjs list
 *   node server/scripts/backup-restore.mjs restore-project <backupId> <taskId或项目编号>
 */
import { createFullBackup, listBackups, restoreProjectFromBackup } from '../backupManager.mjs';

const [, , command, arg1, arg2] = process.argv;

try {
  if (command === 'backup') {
    const manifest = createFullBackup(arg1 || '定时/命令行备份');
    console.log(
      JSON.stringify(
        {
          ok: true,
          action: 'backup',
          backupId: manifest.backupId,
          createdAt: manifest.createdAt,
          projectCount: manifest.projectCount,
          uploadCount: manifest.uploadCount,
          dbSizeBytes: manifest.dbSizeBytes,
        },
        null,
        2
      )
    );
  } else if (command === 'list') {
    const backups = listBackups();
    console.log(JSON.stringify({ ok: true, count: backups.length, backups }, null, 2));
  } else if (command === 'restore-project') {
    if (!arg1 || !arg2) {
      console.error('用法：node server/scripts/backup-restore.mjs restore-project <backupId> <taskId或项目编号>');
      process.exit(1);
    }
    const result = restoreProjectFromBackup(arg1, arg2);
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      [
        '博韵云创 · 数据备份与定向项目恢复工具',
        '  node server/scripts/backup-restore.mjs backup [备注]',
        '  node server/scripts/backup-restore.mjs list',
        '  node server/scripts/backup-restore.mjs restore-project <backupId> <taskId或项目编号>',
      ].join('\n')
    );
  }
} catch (err) {
  console.error('执行失败：', err instanceof Error ? err.message : String(err));
  process.exit(1);
}
