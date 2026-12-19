import { and, eq, sql } from 'drizzle-orm';
import type { DatabaseHandle } from '@/server/database/connection';
import { agentRuns } from '@/server/database/schema';
import type { RunRepository } from '../application/ports/run-repository.port';

export function createRunRepository({db}: DatabaseHandle): RunRepository {
  return {
    async insert(run) { return db.insert(agentRuns).values(run).returning().get(); },
    async findById(id) { return db.select().from(agentRuns).where(eq(agentRuns.id,id)).get() ?? null; },
    async transition(run,patch) {
      return db.update(agentRuns).set({...patch,version:sql`${agentRuns.version} + 1`})
        .where(and(eq(agentRuns.id,run.id),eq(agentRuns.version,run.version),eq(agentRuns.status,run.status)))
        .returning().get() ?? null;
    },
  };
}
