import { performance } from 'node:perf_hooks';
import { AppError } from '@/server/core/errors';

type Workflow = 'prioritize' | 'decompose' | 'status-update' | 'notes';
export type AgentDecision = {
  status: 'awaiting_input' | 'completed';
  summary: string;
};
type TraceEvent =
  | {event:'agent.started'}
  | {event:'agent.tool'; round:number; tool:string; status:'ok'|'error'; durationMs:number; errorCode?:string; resultCount?:number}
  | {event:'agent.retry'; round:number; retry:number; delayMs:number; reason:string}
  | {event:'agent.repair'; round:number}
  | ({event:'agent.decision';durationMs:number} & (AgentDecision | {status:'failed';errorCode:string;summary:string}));

export type AgentTrace = (event: TraceEvent) => void;
type TraceContext = {runId:string; workflow:Workflow; version?:number};
export type AgentTraceRecord = TraceEvent & TraceContext & {timestamp:string};
export type AgentTraceWriter = (record: AgentTraceRecord) => void;
export const writeAgentTrace: AgentTraceWriter = record => console.info(JSON.stringify(record));

export async function traceAgentRun<T>(
  context: TraceContext,
  write: AgentTraceWriter | undefined,
  execute: (trace: AgentTrace) => Promise<T>,
  summarize: (result: T) => AgentDecision,
): Promise<T> {
  const start = performance.now();
  const trace: AgentTrace = event => {
    try {
      write?.({...context,...event,timestamp:new Date().toISOString()});
    } catch {
      // Observability failures must not change the workflow's outcome.
    }
  };

  trace({event:'agent.started'});
  try {
    const result = await execute(trace);
    trace({event:'agent.decision',...summarize(result),durationMs:Math.round(performance.now()-start)});
    return result;
  } catch (error) {
    const errorCode = error instanceof AppError ? error.code : 'INTERNAL_ERROR';
    trace({
      event:'agent.decision',status:'failed',errorCode,summary:'Agent workflow failed.',
      durationMs:Math.round(performance.now()-start),
    });
    throw error;
  }
}
