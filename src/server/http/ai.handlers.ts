import { ContinueAgentSchema, DecomposeSchema, PrioritizeSchema, RunIdSchema, type AgentRunResponse } from '@/contracts/ai';
import type { AiService } from '@/server/modules/ai/application/ai.service';
import type { AgentRun } from '@/server/modules/ai/domain/agent-run';
import { handle } from './error-response';
import { parse, parseBody } from './parse-request';
import { freshJson } from './task-response';

function runResponse(run: AgentRun): AgentRunResponse {
  const base = {runId:run.id,version:run.version};
  const {kind,status,taskId,result} = run;
  if (status === 'failed') {
    const code = run.errorCode ?? 'INTERNAL_ERROR';
    const message = code === 'INTERRUPTED' ? 'The run was interrupted. Start again.'
      : code === 'INSUFFICIENT_CONTEXT' ? 'Add more task detail and start a new breakdown.'
      : 'The AI run could not finish. Start again.';
    return {...base,kind,taskId,status,error:{code,message}};
  }
  if (kind === 'prioritize' && status === 'running') return {...base,kind,status,taskId:null};
  if (kind === 'decompose' && taskId && status === 'running') return {...base,kind,status,taskId};
  if (kind === 'prioritize' && status === 'completed' && result && 'recommendations' in result) {
    return {...base,kind,status,taskId:null,result};
  }
  if (kind === 'decompose' && taskId && result && 'type' in result) {
    if (status === 'awaiting_input' && result.type === 'needs_clarification') return {...base,kind,status,taskId,result};
    if (status === 'completed' && result.type === 'proposal') return {...base,kind,status,taskId,result};
  }
  throw new Error('Invalid persisted AI run.');
}

export function createAiHandlers(service: AiService) {
  return {
    prioritize: (request: Request) => handle(async () => {
      await parseBody(PrioritizeSchema,request);
      return freshJson(await service.prioritize(request.signal));
    }),
    decompose: (request: Request) => handle(async () => {
      const {taskId} = await parseBody(DecomposeSchema,request);
      return freshJson(await service.decompose(taskId,request.signal));
    }),
    getRun: (id: string) => handle(async () => freshJson(runResponse(await service.getRun(parse(RunIdSchema,id))))),
    continue: (request: Request,id: string) => handle(async () => freshJson(await service.continue(
      parse(RunIdSchema,id),await parseBody(ContinueAgentSchema,request),request.signal,
    ))),
  };
}
