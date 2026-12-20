import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { agentRuns } from './agent-runs';

export const dailyPlans = sqliteTable('daily_plans',{
  date:text('plan_date').primaryKey(),
  runId:text('run_id').notNull().references(() => agentRuns.id),
});
