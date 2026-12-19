import type { SubtaskDraft } from '../../tasks/domain/task';
import type { JsonValue } from '../application/ports/llm.port';

export interface Recommendation { taskId: string; reason: string }
export interface Prioritization {
  recommendations: Recommendation[];
  context: {truncated: boolean; total: number};
}
export interface Clarification { type:'needs_clarification'; questions:{id:string;text:string}[] }
export interface Proposal { type:'proposal'; subtasks:SubtaskDraft[] }
export type Decomposition = Clarification | Proposal;
export interface ContinueInput {version: number; answers: {questionId:string;text:string}[]}
export interface AgentRun {
  id: string;
  kind: 'prioritize' | 'decompose';
  taskId: string | null;
  taskUpdatedAt: Date | null;
  status: 'running' | 'awaiting_input' | 'completed' | 'failed';
  context: {rounds:number};
  providerState: JsonValue;
  result: Prioritization | Decomposition | null;
  errorCode: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}
