import { AppError } from '@/server/core/errors';
import type { Clock, IdGenerator } from '@/server/core/runtime';
import { titleKey } from '@/server/modules/tasks/domain/task.rules';
import type { AgentRun, ContinueInput, Decomposition, Prioritization } from '../domain/agent-run';
import { decompositionOutput, modelSchema, parseOutput, prioritizationOutput } from '../definitions/output-schemas';
import { decomposeInstructions, prioritizeInstructions } from '../definitions/prompts';
import { decompositionTools, prioritizationTools, type TaskContext } from '../definitions/tools/task-tools';
import { AGENT_TIMEOUT_MS, InvalidAgentOutput, runAgent } from './agent-runner';
import type { LlmPort, ToolResult } from './ports/llm.port';
import type { RunPatch, RunRepository } from './ports/run-repository.port';

const runConflict = () => new AppError('RUN_CONFLICT','This run has changed. Reload it or start again.');
const taskChanged = () => new AppError('TASK_CHANGED','This task changed. Start a new breakdown.');
const objectResult = (value: ToolResult['value']) => value && typeof value === 'object' && !Array.isArray(value) ? value : null;

function successfulRead(observations: ToolResult[], name: string) {
  for (const observation of observations.toReversed()) {
    if (observation.name !== name) continue;
    const value = objectResult(observation.value);
    if (value && !('error' in value)) return value;
  }
  throw new InvalidAgentOutput();
}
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

export function createAiService({tasks,runs,llmFactory,clock,idGenerator}: {
  tasks: TaskContext;
  runs: RunRepository;
  llmFactory: () => LlmPort;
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

  async function breakdown(run: AgentRun, llm: LlmPort, userInput: string, signal?: AbortSignal) {
    const taskId = run.taskId!;
    return execute(run,async () => {
      const {value,providerState} = await runAgent({
        llm,userInput,signal,providerState:run.providerState,instructions:decomposeInstructions,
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
    });
  }

  return {
    async prioritize(signal?: AbortSignal) {
      const llm = llmFactory();
      const run = await start('prioritize',null,null);
      return execute(run,async () => {
        const {value} = await runAgent({
          llm,signal,userInput:'Plan my day using my unfinished tasks.',instructions:prioritizeInstructions,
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
      });
    },
    async decompose(taskId: string, signal?: AbortSignal) {
      const task = await tasks.find(taskId);
      if (task.parentId !== null) throw new AppError('INVALID_PARENT','Only root tasks can be broken down.');
      const llm = llmFactory();
      const run = await start('decompose',task.id,task.updatedAt);
      return breakdown(run,llm,`Break down the task with ID ${task.id}.`,signal);
    },
    async continue(id: string,input: ContinueInput,signal?: AbortSignal) {
      const run = await find(id);
      const answers = validateAnswers(run,input);
      const task = await tasks.find(run.taskId!);
      if (task.updatedAt.getTime() !== run.taskUpdatedAt?.getTime()) throw taskChanged();
      const llm = llmFactory();
      const claimed = await transition(run,{status:'running'});
      return breakdown(claimed,llm,JSON.stringify({taskId:task.id,answers}),signal);
    },
    async getRun(id: string) {
      const run = await find(id);
      if (run.status !== 'running' || clock.now().getTime()-run.updatedAt.getTime() < AGENT_TIMEOUT_MS) return run;
      return await runs.transition(run,{
        status:'failed',updatedAt:clock.now(),errorCode:'INTERRUPTED',providerState:null,result:null,
      }) ?? await find(id);
    },
  };
}

export type AiService = ReturnType<typeof createAiService>;
