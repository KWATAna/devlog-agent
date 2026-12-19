import type { AgentRun } from '../../domain/agent-run';

export type RunPatch = Pick<AgentRun,'status'|'updatedAt'> &
  Partial<Pick<AgentRun,'context'|'providerState'|'result'|'errorCode'>>;

export interface RunRepository {
  insert(run: AgentRun): Promise<AgentRun>;
  findById(id: string): Promise<AgentRun | null>;
  transition(run: AgentRun, patch: RunPatch): Promise<AgentRun | null>;
}
