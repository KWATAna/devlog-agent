import { AppError } from '@/server/core/errors';
import type { Clock } from '@/server/core/runtime';
import type { AgentRun, StatusSnapshot, StatusTask } from '../../../domain/agent-run';
import { planDate } from '../../../domain/plan-date';
import { InvalidAgentOutput, runAgent } from '../../agent-runner';
import type { LlmPort, ToolResult } from '../../ports/llm.port';
import type { RunRepository } from '../../ports/run-repository.port';
import type { createRunLifecycle } from '../../run-lifecycle';
import { modelSchema, objectResult, parseOutput, successfulRead } from '../shared/model-output';
import type { TaskContext } from '../shared/task-tools';
import { statusInstructions, statusOutput, statusTools } from './definition';

export type StatusDraft = {runId:string;generatedAt:string} & (
  {message:string} | {planDate:string;sections:StatusSnapshot & {next:StatusTask[]}}
);

function selectedStatusTasks(rows: ToolResult['value'] | undefined,ids: string[]): StatusTask[] {
  if (!Array.isArray(rows) || (rows.length && !ids.length) || new Set(ids).size !== ids.length) {
    throw new InvalidAgentOutput();
  }
  const candidates = rows.map(objectResult);
  return ids.map(id => {
    const row = candidates.find(task => task?.id === id);
    if (!row || typeof row.title !== 'string') throw new InvalidAgentOutput();
    return {id,title:row.title};
  });
}

export function createStatusUpdate({tasks,runs,clock,llmFactory,lifecycle}: {
  tasks: Pick<TaskContext,'find'|'listRecentByStatus'>;
  runs: Pick<RunRepository,'latestStatusUpdate'|'listDailyPlans'>;
  clock: Clock;
  llmFactory: () => LlmPort;
  lifecycle: ReturnType<typeof createRunLifecycle>;
}) {
  const {start,transition,execute} = lifecycle;

  async function statusResponse(run: AgentRun): Promise<StatusDraft> {
    const {result} = run;
    const metadata = {runId:run.id,generatedAt:run.updatedAt.toISOString()};
    if (result && 'message' in result) return {...metadata,message:result.message};
    if (!result || !('done' in result)) throw new Error('Invalid saved status update.');

    const date = planDate(clock.now());
    const [plan] = await runs.listDailyPlans([date]);
    const next: StatusTask[] = [];
    for (const {taskId} of plan?.recommendations ?? []) {
      try {
        const task = await tasks.find(taskId);
        if (task.status !== 'done') next.push({id:task.id,title:task.title});
      } catch (error) {
        if (!(error instanceof AppError && error.code === 'NOT_FOUND')) throw error;
      }
    }
    return {...metadata,planDate:date,sections:{...result,next}};
  }

  return {
    async latestStatusUpdate(): Promise<StatusDraft | null> {
      const run = await runs.latestStatusUpdate();
      return run ? statusResponse(run) : null;
    },
    async statusUpdate(signal?: AbortSignal): Promise<StatusDraft> {
      const llm = llmFactory();
      const run = await start('status-update',null,null);
      const {saved} = await execute(run,async trace => {
        const {value} = await runAgent({
          llm,signal,trace,userInput:'Select tasks for a short team status update.',instructions:statusInstructions,
          tools:statusTools(tasks),outputSchema:modelSchema(statusOutput),
          async validateFinal(output,observations): Promise<StatusSnapshot> {
            const context = successfulRead(observations,'readStatusContext');
            const {result} = parseOutput(statusOutput,output);
            return {
              done:selectedStatusTasks(context.done,result.done),
              inProgress:selectedStatusTasks(context.inProgress,result.inProgress),
            };
          },
        });
        const saved = await transition(run,{status:'completed',result:value});
        return {saved,count:value.done.length + value.inProgress.length};
      },({count}) => ({status:'completed',summary:`Saved a status draft with ${count} selected task(s).`}));
      return statusResponse(saved);
    },
  };
}
