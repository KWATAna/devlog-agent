import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import type { AgentRun } from '@/server/modules/ai/domain/agent-run';
import type { JsonValue } from '@/server/modules/ai/application/ports/llm.port';

export const agentRuns = sqliteTable('agent_runs', {
  id: text().primaryKey(),
  kind: text({enum:['prioritize','decompose','status-update']}).notNull(),
  taskId: text('task_id'),
  taskUpdatedAt: integer('task_updated_at', {mode:'timestamp_ms'}),
  status: text({enum:['running','awaiting_input','completed','failed']}).notNull(),
  context: text('context_json', {mode:'json'}).$type<AgentRun['context']>().notNull(),
  providerState: text('provider_state_json', {mode:'json'}).$type<JsonValue>(),
  result: text('result_json', {mode:'json'}).$type<NonNullable<AgentRun['result']>>(),
  errorCode: text('error_code'),
  version: integer().notNull().default(0),
  createdAt: integer('created_at', {mode:'timestamp_ms'}).notNull(),
  updatedAt: integer('updated_at', {mode:'timestamp_ms'}).notNull(),
}, t => [
  check('agent_run_kind', sql`${t.kind} IN ('prioritize','decompose','status-update')`),
  check('agent_run_status', sql`${t.status} IN ('running','awaiting_input','completed','failed')`),
]);
