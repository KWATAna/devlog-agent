import { AppError } from '@/server/core/errors';
import type { IdGenerator } from '@/server/core/runtime';
import { titleKey } from '@/server/modules/tasks/domain/task.rules';
import type { AgentRun, ContinueInput, Decomposition } from '../../../domain/agent-run';
import { InvalidAgentOutput, runAgent } from '../../agent-runner';
import type { LlmPort } from '../../ports/llm.port';
import { runConflict, type createRunLifecycle } from '../../run-lifecycle';
import { modelSchema, parseOutput, successfulRead } from '../shared/model-output';
import type { TaskContext } from '../shared/task-tools';
import { decomposeInstructions, decompositionOutput, decompositionTools } from './definition';

const taskChanged = () => new AppError('TASK_CHANGED','This task changed. Start a new breakdown.');

function validateAnswers(run: AgentRun, input: ContinueInput) {
  if (run.status !== 'awaiting_input' || run.version !== input.version
      || run.kind !== 'decompose' || !run.taskId || !run.result
      || !('type' in run.result) || run.result.type !== 'needs_clarification') throw runConflict();
  const answers = new Map(input.answers.map(answer => [answer.questionId,answer.text.trim()]));
  const questions = run.result.questions;
  if (input.answers.length !== answers.size || answers.size !== questions.length
      || questions.some(question => !answers.get(question.id) || answers.get(question.id)!.length > 2000)) {
    throw new AppError('INVALID_INPUT','Answer each outstanding question once.');
  }
  return questions.map(({id,text}) => ({question:text,answer:answers.get(id)}));
}

type BreakdownResult = {runId:string;version:number;result:Decomposition};

export function createBreakDownTask({tasks,llmFactory,lifecycle,idGenerator}: {
  tasks: Pick<TaskContext,'find'|'get'|'listChildrenForAgent'>;
  llmFactory: () => LlmPort;
  lifecycle: ReturnType<typeof createRunLifecycle>;
  idGenerator: IdGenerator;
}) {
  const {start,find,transition,execute} = lifecycle;

  async function breakdown(run: AgentRun, llm: LlmPort, userInput: string, signal?: AbortSignal) {
    const taskId = run.taskId!;
    return execute(run,async trace => {
      const {value,providerState} = await runAgent({
        llm,userInput,signal,trace,providerState:run.providerState,instructions:decomposeInstructions,
        outputSchema:modelSchema(decompositionOutput),tools:decompositionTools(tasks,taskId),
        async validateFinal(output,observations): Promise<Decomposition> {
          successfulRead(observations,'getTask');
          successfulRead(observations,'getSubtasks');
          const {result} = parseOutput(decompositionOutput,output);
          const {task,children} = await tasks.get(taskId);
          if (task.updatedAt.getTime() !== run.taskUpdatedAt?.getTime()) throw taskChanged();
          if (result.type === 'proposal') {
            const titles = new Set(children.map(child => titleKey(child.title)));
            for (const draft of result.subtasks) {
              const key = titleKey(draft.title);
              if (titles.has(key)) throw new InvalidAgentOutput();
              titles.add(key);
            }
            return result;
          }
          if (run.context.rounds >= 2) {
            throw new AppError('INSUFFICIENT_CONTEXT','Add more detail to the task and start a new breakdown.');
          }
          return {...result,questions:result.questions.map(question => ({...question,id:idGenerator.next()}))};
        },
      });
      const awaiting = value.type === 'needs_clarification';
      const saved = await transition(run,{
        status:awaiting ? 'awaiting_input' : 'completed',result:value,providerState:awaiting ? providerState : null,
        context:{rounds:run.context.rounds + Number(awaiting)},
      });
      return {runId:saved.id,version:saved.version,result:value};
    },({result}) => result.type === 'needs_clarification'
      ? {status:'awaiting_input',summary:`Asked ${result.questions.length} clarification question(s).`}
      : {status:'completed',summary:`Proposed ${result.subtasks.length} subtasks for user confirmation.`});
  }

  return {
    async decompose(taskId: string, signal?: AbortSignal): Promise<BreakdownResult> {
      const task = await tasks.find(taskId);
      if (task.parentId !== null) throw new AppError('INVALID_PARENT','Only root tasks can be broken down.');
      const llm = llmFactory();
      const run = await start('decompose',task.id,task.updatedAt);
      return breakdown(run,llm,`Break down the task with ID ${task.id}.`,signal);
    },
    async continue(id: string,input: ContinueInput,signal?: AbortSignal): Promise<BreakdownResult> {
      const run = await find(id);
      const answers = validateAnswers(run,input);
      const task = await tasks.find(run.taskId!);
      if (task.updatedAt.getTime() !== run.taskUpdatedAt?.getTime()) throw taskChanged();
      const llm = llmFactory();
      const claimed = await transition(run,{status:'running'});
      return breakdown(claimed,llm,JSON.stringify({taskId:task.id,answers}),signal);
    },
  };
}
