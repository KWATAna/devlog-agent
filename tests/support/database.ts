import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations, openDatabase } from '@/server/database/connection';

export function createTestDatabase() {
  const folder = mkdtempSync(join(tmpdir(), 'devlog-test-'));
  const path = join(folder, 'data.sqlite');
  let handle = openDatabase(path);
  applyMigrations(handle);
  return {
    get handle() { return handle; },
    path,
    reopen() {
      handle.close();
      handle = openDatabase(path);
      return handle;
    },
    cleanup() {
      handle.close();
      rmSync(folder, {recursive:true,force:true});
    },
  };
}
