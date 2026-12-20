import type { AgentRun, DailyPlan } from '../../domain/agent-run';

export type RunPatch = Pick<AgentRun,'status'|'updatedAt'> &
  Partial<Pick<AgentRun,'context'|'providerState'|'result'|'errorCode'>>;

export interface RunRepository {
  latestStatusUpdate(): Promise<AgentRun | null>;
  listDailyPlans(dates:string[]): Promise<DailyPlan[]>;
  insert(run: AgentRun): Promise<AgentRun>;
  findById(id: string): Promise<AgentRun | null>;
  transition(run: AgentRun, patch: RunPatch): Promise<AgentRun | null>;
}
