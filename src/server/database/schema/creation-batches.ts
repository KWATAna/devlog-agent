import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { tasks } from './tasks';

export const creationBatches = sqliteTable('creation_batches', {
  requestId: text('request_id').primaryKey(),
  parentId: text('parent_id').notNull().references(() => tasks.id, {onDelete:'cascade'}),
  payloadHash: text('payload_hash').notNull(),
  childIds: text('child_ids_json', {mode:'json'}).$type<string[]>().notNull(),
  createdAt: integer('created_at', {mode:'timestamp_ms'}).notNull(),
});
