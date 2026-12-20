import { AppError } from '@/server/core/errors';
import type { Clock, IdGenerator } from '@/server/core/runtime';
import type { AgentRun } from '../domain/agent-run';
import { AGENT_TIMEOUT_MS } from './agent-runner';
import type { RunPatch, RunRepository } from './ports/run-repository.port';

export const runConflict = () => new AppError('RUN_CONFLICT','This run has changed. Reload it or start again.');

export function createRunLifecycle({runs,clock,idGenerator}: {
  runs: RunRepository;
  clock: Clock;
  idGenerator: IdGenerator;
}) {
  async function start(kind: AgentRun['kind'], taskId: string | null, taskUpdatedAt: Date | null) {
    const now = clock.now();
    return runs.insert({
      id:idGenerator.next(),kind,taskId,taskUpdatedAt,status:'running',version:0,context:{rounds:0},
      providerState:null,result:null,errorCode:null,createdAt:now,updatedAt:now,
    });
  }
  async function find(id: string) {
    const run = await runs.findById(id);
    if (!run) throw new AppError('NOT_FOUND','AI run not found.');
    return run;
  }
  async function transition(run: AgentRun, update: Omit<RunPatch,'updatedAt'>) {
    const changed = await runs.transition(run,{...update,updatedAt:clock.now()});
    if (!changed) throw runConflict();
    return changed;
  }
  async function execute<T>(run: AgentRun, operation: () => Promise<T>) {
    try { return await operation(); }
    catch (error) {
      await runs.transition(run,{
        status:'failed',updatedAt:clock.now(),providerState:null,result:null,
        errorCode:error instanceof AppError ? error.code : 'INTERNAL_ERROR',
      });
      throw error;
    }
  }

  async function getRun(id: string) {
    const run = await find(id);
    if (run.status !== 'running' || clock.now().getTime()-run.updatedAt.getTime() < AGENT_TIMEOUT_MS) return run;
    return await runs.transition(run,{
      status:'failed',updatedAt:clock.now(),errorCode:'INTERRUPTED',providerState:null,result:null,
    }) ?? await find(id);
  }

  return {start,find,transition,execute,getRun};
}
