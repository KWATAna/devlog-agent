import { and, eq, lte } from 'drizzle-orm';
import type { DatabaseHandle } from '@/server/database/connection';
import { slackStatusDeliveries as deliveries } from '@/server/database/schema';
import type { DeliveryRepository } from '../application/workflows/status-update/slack-delivery';

const destination = 'status-channel';
const claimLifetimeMs = 180_000;
const key = (date:string) => and(eq(deliveries.date,date),eq(deliveries.destination,destination));

export function createSlackDeliveryRepository({db}: DatabaseHandle): DeliveryRepository {
  const read = (date:string) => db.select().from(deliveries).where(key(date)).get() ?? null;
  function get(date:string,now:Date) {
    const record = read(date);
    if (record?.state !== 'sending' || now.getTime()-record.updatedAt.getTime() < claimLifetimeMs) return record;
    db.update(deliveries).set({state:'unknown',updatedAt:now,error:'acknowledgement_missing'})
      .where(and(key(date),eq(deliveries.attemptId,record.attemptId),eq(deliveries.state,'sending'),
        lte(deliveries.updatedAt,new Date(now.getTime()-claimLifetimeMs)))).run();
    return read(date);
  }

  return {
    get,
    claim(attempt) {
      return db.transaction(() => {
        const existing = get(attempt.date,attempt.updatedAt);
        if (!existing) return db.insert(deliveries).values({...attempt,destination}).returning().get();
        if (existing.state !== 'failed' || (existing.retryAt && existing.retryAt > attempt.updatedAt)) return existing;
        return db.update(deliveries).set(attempt).where(key(attempt.date)).returning().get();
      },{behavior:'immediate'});
    },
    attachRun(attempt,runId) {
      return db.update(deliveries).set({runId})
        .where(and(key(attempt.date),eq(deliveries.attemptId,attempt.attemptId),eq(deliveries.state,'sending'))).run().changes > 0;
    },
    finish(attempt,outcome) {
      return db.update(deliveries).set(outcome)
        .where(and(key(attempt.date),eq(deliveries.attemptId,attempt.attemptId),eq(deliveries.state,'sending')))
        .returning().get() ?? null;
    },
  };
}
