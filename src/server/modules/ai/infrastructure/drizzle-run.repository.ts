import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseHandle } from '@/server/database/connection';
import { agentRuns, dailyPlans } from '@/server/database/schema';
import type { RunRepository } from '../application/ports/run-repository.port';
import { planDate } from '../domain/plan-date';

export function createRunRepository({db}: DatabaseHandle): RunRepository {
  return {
    async insert(run) { return db.insert(agentRuns).values(run).returning().get(); },
    async findById(id) { return db.select().from(agentRuns).where(eq(agentRuns.id,id)).get() ?? null; },
    async latestStatusUpdate() {
      return db.select().from(agentRuns)
        .where(and(eq(agentRuns.kind,'status-update'),eq(agentRuns.status,'completed')))
        .orderBy(desc(agentRuns.updatedAt),desc(agentRuns.id)).limit(1).get() ?? null;
    },
    async listDailyPlans(dates) {
      const rows = db.select({
        date:dailyPlans.date,runId:agentRuns.id,generatedAt:agentRuns.updatedAt,result:agentRuns.result,
      }).from(dailyPlans).innerJoin(agentRuns,eq(agentRuns.id,dailyPlans.runId))
        .where(inArray(dailyPlans.date,dates)).all();
      return rows.map(({date,runId,generatedAt,result}) => {
        if (!result || !('recommendations' in result)) throw new Error('Invalid saved daily plan.');
        return {date,runId,generatedAt:generatedAt.toISOString(),...result};
      });
    },
    async transition(run,patch) {
      return db.transaction(tx => {
        const updated = tx.update(agentRuns).set({...patch,version:sql`${agentRuns.version} + 1`})
          .where(and(eq(agentRuns.id,run.id),eq(agentRuns.version,run.version),eq(agentRuns.status,run.status)))
          .returning().get();
        if (updated?.kind === 'prioritize' && updated.status === 'completed') {
          tx.insert(dailyPlans).values({date:planDate(updated.updatedAt),runId:updated.id})
            .onConflictDoUpdate({target:dailyPlans.date,set:{runId:updated.id}}).run();
        }
        return updated ?? null;
      });
    },
  };
}
