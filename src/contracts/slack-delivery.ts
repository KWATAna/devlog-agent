import { z } from 'zod';

export const DraftVersionSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const SlackSendRequestSchema = z.strictObject({runId:z.uuid(),draftVersion:DraftVersionSchema});
export const SlackSendResultSchema = z.strictObject({
  state:z.enum(['sent','already_sent','in_progress','failed','unknown']),
  channelLabel:z.string(),sentAt:z.iso.datetime().nullable(),error:z.string().nullable(),retryAt:z.iso.datetime().nullable(),
});
export const SlackSendInfoSchema = z.strictObject({
  configured:z.boolean(),channelLabel:z.string().nullable(),delivery:SlackSendResultSchema.nullable(),
});
