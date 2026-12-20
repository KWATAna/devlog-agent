import { randomUUID } from 'node:crypto';
import nextEnv from '@next/env';
import { applyMigrations, openDatabase } from '@/server/database/connection';
import { resolveDatabasePath } from '@/server/database/database-path';
import { tasks } from '@/server/database/schema';

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');
const handle = openDatabase(resolveDatabasePath());
const examples = [
  ['Fix session timeout','Keep active sessions alive and expire idle sessions after 30 minutes.','in-progress','high',26],
  ['Add CSV export','Export the filtered task list as a CSV file.','todo','medium',28],
  ['Improve empty states','Guide users when no tasks match their filters.','todo','low',29],
  ['Add API validation','Reject malformed task requests with field errors.','todo','high',27],
  ['Fix keyboard navigation','Review focus order and accessible dialogs.','in-progress','medium',30],
  ['Add task filters','Filter tasks by status.','done','medium',25],
] as const;
try {
  applyMigrations(handle);
  const added = handle.db.transaction(tx => {
    if (tx.select({id:tasks.id}).from(tasks).limit(1).get()) return false;
    tx.insert(tasks).values(examples.map(([title,description,status,priority,day]) => {
      const date = new Date(Date.UTC(2026,10,day,10));
      return {id:randomUUID(),title,description,status,priority,createdAt:date,updatedAt:date};
    })).run();
    return true;
  }, {behavior:'immediate'});
  console.log(added ? 'Added 6 example tasks.' : 'Database already contains tasks.');
} finally { handle.close(); }
