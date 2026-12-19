import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const tasks = sqliteTable('tasks', {
  id: text().primaryKey(),
  title: text().notNull(),
  description: text().notNull().default(''),
  status: text({enum:['todo','in-progress','done']}).notNull().default('todo'),
  priority: text({enum:['low','medium','high']}).notNull().default('medium'),
  parentId: text('parent_id').references((): AnySQLiteColumn => tasks.id, {onDelete:'cascade'}),
  createdAt: integer('created_at', {mode:'timestamp_ms'}).notNull(),
  updatedAt: integer('updated_at', {mode:'timestamp_ms'}).notNull(),
}, t => [
  check('task_status', sql`${t.status} IN ('todo','in-progress','done')`),
  check('task_priority', sql`${t.priority} IN ('low','medium','high')`),
  index('task_parent').on(t.parentId),
  index('task_status_idx').on(t.status),
  index('task_priority_date').on(t.priority,t.createdAt),
]);
