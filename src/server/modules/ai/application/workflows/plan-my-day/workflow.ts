import { AppError } from '@/server/core/errors';
import type { Clock } from '@/server/core/runtime';
import type { Prioritization } from '../../../domain/agent-run';
import { planDate, previousPlanDate } from '../../../domain/plan-date';
import { InvalidAgentOutput, runAgent } from '../../agent-runner';
import type { LlmPort } from '../../ports/llm.port';
import type { RunRepository } from '../../ports/run-repository.port';
import type { createRunLifecycle } from '../../run-lifecycle';
import { modelSchema, parseOutput, successfulRead } from '../shared/model-output';
import type { TaskContext } from '../shared/task-tools';
import { prioritizationOutput, prioritizationTools, prioritizeInstructions } from './definition';

export function createPlanMyDay({tasks,runs,clock,llmFactory,lifecycle}: {
  tasks: Pick<TaskContext,'find'|'listUnfinishedForAgent'>;
  runs: Pick<RunRepository,'listDailyPlans'>;
  clock: Clock;
  llmFactory: () => LlmPort;
  lifecycle: ReturnType<typeof createRunLifecycle>;
}) {
  const {start,execute,transition} = lifecycle;
  return {
    async dailyPlans() {
      const today = planDate(clock.now());
      const yesterday = previousPlanDate(today);
      const plans = await runs.listDailyPlans([today,yesterday]);
      return {
        today:plans.find(plan => plan.date === today) ?? null,
        yesterday:plans.find(plan => plan.date === yesterday) ?? null,
      };
    },
    async prioritize(signal?: AbortSignal) {
      const llm = llmFactory();
      const run = await start('prioritize',null,null);
      return execute(run,async trace => {
        const {value} = await runAgent({
          llm,signal,trace,userInput:'Plan my day using my unfinished tasks.',instructions:prioritizeInstructions,
          outputSchema:modelSchema(prioritizationOutput),tools:prioritizationTools(tasks,clock.now()),
          async validateFinal(output,observations): Promise<Prioritization> {
            const list = successfulRead(observations,'listTasks');
            const {result:recommendations} = parseOutput(prioritizationOutput,output);
            const observed = Array.isArray(list.tasks) ? list.tasks : [];
            const ids = new Set();
            for (const {taskId} of recommendations) {
              if (ids.has(taskId) || !observed.some(row => row && typeof row === 'object' && 'id' in row && row.id === taskId)) {
                throw new InvalidAgentOutput();
              }
              const task = await tasks.find(taskId).catch(error => {
                if (error instanceof AppError && error.code === 'NOT_FOUND') throw new InvalidAgentOutput();
                throw error;
              });
              if (task.status === 'done' || task.parentId !== null) throw new InvalidAgentOutput();
              ids.add(taskId);
            }
            return {recommendations,context:{truncated:list.truncated === true,total:Number(list.total)}};
          },
        });
        await transition(run,{status:'completed',result:value});
        return {runId:run.id,...value};
      },result => ({status:'completed',summary:`Saved a plan with ${result.recommendations.length} task recommendation(s).`}));
    },
  };
}
