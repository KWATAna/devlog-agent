import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { DeliveryState } from '@/server/modules/ai/application/workflows/status-update/slack-delivery';

export const slackStatusDeliveries = sqliteTable('slack_status_deliveries',{
  date:text('plan_date').notNull(),
  destination:text('destination_key').notNull(),
  attemptId:text('attempt_id').notNull(),
  runId:text('run_id'),
  source:text().$type<'manual'|'scheduled'>().notNull(),
  state:text().$type<DeliveryState>().notNull(),
  channelLabel:text('channel_label').notNull(),
  updatedAt:integer('updated_at',{mode:'timestamp_ms'}).notNull(),
  error:text(),
  retryAt:integer('retry_at',{mode:'timestamp_ms'}),
},table => [primaryKey({columns:[table.date,table.destination]})]);
