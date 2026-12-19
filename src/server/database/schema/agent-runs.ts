import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const agentRuns = sqliteTable('agent_runs', {
  id: text().primaryKey(),
  kind: text({enum:['prioritize','decompose']}).notNull(),
  taskId: text('task_id'),
  taskUpdatedAt: integer('task_updated_at', {mode:'timestamp_ms'}),
  status: text({enum:['running','awaiting_input','completed','failed']}).notNull(),
  context: text('context_json', {mode:'json'}).notNull(),
  providerState: text('provider_state_json', {mode:'json'}),
  result: text('result_json', {mode:'json'}),
  errorCode: text('error_code'),
  version: integer().notNull().default(0),
  createdAt: integer('created_at', {mode:'timestamp_ms'}).notNull(),
  updatedAt: integer('updated_at', {mode:'timestamp_ms'}).notNull(),
}, t => [
  check('agent_run_kind', sql`${t.kind} IN ('prioritize','decompose')`),
  check('agent_run_status', sql`${t.status} IN ('running','awaiting_input','completed','failed')`),
]);
