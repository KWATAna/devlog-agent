import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { NOW, TASK_A, TASK_B, TASK_D, drafts, task } from '../../../../../tests/support/fixtures';
import { AppError } from '@/server/core/errors';
import type { AgentRun } from '../domain/agent-run';
import { createAiService } from './ai.service';
import type { LlmPort, LlmTurn } from './ports/llm.port';
import type { RunRepository } from './ports/run-repository.port';

function read(names: string[], args: object = {}): LlmTurn {
  return {kind:'tools',providerState:['read'],calls:names.map(name => ({name,callId:name,arguments:JSON.stringify(args)}))};
}
const final = (result: unknown): LlmTurn => ({kind:'final',value:{result},providerState:['resume']});
const question = final({type:'needs_clarification',questions:[{text:'Which users are affected?'}]});
const readParent = read(['getTask','getSubtasks'],{taskId:TASK_A.id});

function setup() {
  const rows = new Map([TASK_A,TASK_B,TASK_D].map(task => [task.id,task]));
  const children = [task({id:randomUUID(),title:'Already planned',parentId:TASK_A.id})];
  const saved = new Map<string,AgentRun>();
  const runs: RunRepository = {
    listDailyPlans:vi.fn(),latestStatusUpdate:vi.fn(),
    async insert(run) { saved.set(run.id,run); return run; },
    async findById(id) { return saved.get(id) ?? null; },
    async transition(run,patch) {
      if (saved.get(run.id)?.version !== run.version) return null;
      const updated = {...run,...patch,version:run.version+1};
      saved.set(run.id,updated);
      return updated;
    },
  };
  const next = vi.fn<LlmPort['next']>();
  async function find(id: string) {
    const row = rows.get(id);
    if (!row) throw new AppError('NOT_FOUND','Task not found.');
    return row;
  }
  const ai = createAiService({clock:{now:()=>NOW},idGenerator:{next:randomUUID},runs,llmFactory:() => ({next}),tasks:{
    find,listRecentByStatus:vi.fn(),
    async get(id) {return {task:await find(id),children};},
    async listChildrenForAgent() {return {tasks:children,total:children.length};},
    async listUnfinishedForAgent(limit) {
      const unfinished = [...rows.values()].filter(row => row.status !== 'done');
      return {tasks:unfinished.slice(0,limit),total:unfinished.length};
    },
  }});
  return {ai,next,rows};
}

test('U26 rejects unobserved, completed and duplicate recommendations', async () => {
  for (const ids of [[TASK_B.id],[TASK_D.id],[randomUUID()],[TASK_A.id,TASK_A.id]]) {
    const {ai,next,rows} = setup();
    const suggestions = final(ids.map(taskId => ({taskId,reason:'Work on this first.'})));
    if (ids[0] === TASK_B.id) {
      next.mockResolvedValue(suggestions); // No list observation.
    } else {
      next.mockResolvedValueOnce(read(['listTasks'])).mockResolvedValue(suggestions);
    }
    await expect(ai.prioritize()).rejects.toMatchObject({code:'INVALID_AI_OUTPUT'});
    expect(rows.size).toBe(3);
  }
});
test('U27 describes an empty or truncated context accurately', async () => {
  const {ai,next,rows} = setup();
  rows.clear();
  next.mockImplementation(async ({toolResults}) => toolResults.length ? final([]) : read(['listTasks']));
  expect(await ai.prioritize()).toMatchObject({recommendations:[],context:{total:0,truncated:false}});
  for (let i=0; i<101; i++) {
    const row = task({id:randomUUID()});
    rows.set(row.id,row);
  }
  expect(await ai.prioritize()).toMatchObject({context:{total:101,truncated:true}});
  expect(next.mock.lastCall?.[0].toolResults[0].value).toMatchObject({tasks:expect.any(Array),total:101,truncated:true});
  const result = next.mock.lastCall?.[0].toolResults[0].value as {tasks: unknown[]};
  expect(result.tasks).toHaveLength(100);
});
test('U28 repairs missing or out-of-scope reads before storing a clarification', async () => {
  const {ai,next,rows} = setup();
  next.mockResolvedValueOnce(read(['getTask','getSubtasks'],{taskId:TASK_B.id}))
    .mockResolvedValueOnce(question).mockResolvedValueOnce(readParent).mockResolvedValueOnce(question);
  const run = await ai.decompose(TASK_A.id);
  expect(run.result).toMatchObject({type:'needs_clarification',questions:[{id:expect.any(String),text:'Which users are affected?'}]});
  expect(await ai.getRun(run.runId)).toMatchObject({status:'awaiting_input',context:{rounds:1}});
  expect(rows.size).toBe(3);
});
async function firstQuestion({ai,next}: ReturnType<typeof setup>) {
  next.mockImplementation(async ({toolResults}) => toolResults.length ? question : readParent);
  const first = await ai.decompose(TASK_A.id);
  if (first.result.type !== 'needs_clarification') throw new Error('Expected a question.');
  return {id:first.runId,version:first.version,answer:{questionId:first.result.questions[0].id,text:'All users.'}};
}
test('U29 rejects changes and missing parents before invoking the model on resume', async () => {
  const harness = setup();
  const {ai,rows,next} = harness;
  const {id,version,answer} = await firstQuestion(harness);
  const input = {version,answers:[answer]};
  next.mockClear();
  rows.set(TASK_A.id,{...TASK_A,updatedAt:NOW});
  await expect(ai.continue(id,input)).rejects.toMatchObject({code:'TASK_CHANGED'});
  rows.delete(TASK_A.id);
  await expect(ai.continue(id,input)).rejects.toMatchObject({code:'NOT_FOUND'});
  expect(next).not.toHaveBeenCalled();
});
test('U30 fails after two clarification rounds', async () => {
  const harness = setup();
  const {id,version,answer} = await firstQuestion(harness);
  const second = await harness.ai.continue(id,{version,answers:[answer]});
  if (second.result.type !== 'needs_clarification') throw new Error('Expected second question.');
  await expect(harness.ai.continue(id,{version:second.version,answers:[{...answer,questionId:second.result.questions[0].id}]}))
    .rejects.toMatchObject({code:'INSUFFICIENT_CONTEXT'});
  expect(await harness.ai.getRun(id)).toMatchObject({status:'failed',providerState:null});
});
test('U31 validates answer IDs, completeness, and current version before invoking the model', async () => {
  const harness = setup();
  const {id,version,answer} = await firstQuestion(harness);
  harness.next.mockClear();
  await expect(harness.ai.continue(id,{version:version+1,answers:[answer]})).rejects.toMatchObject({code:'RUN_CONFLICT'});
  for (const answers of [[],[answer,answer],[{...answer,questionId:randomUUID()}],[{...answer,text:'  '}]]) {
    await expect(harness.ai.continue(id,{version,answers})).rejects.toMatchObject({code:'INVALID_INPUT'});
  }
  expect(harness.next).not.toHaveBeenCalled();
});
test('repairs proposed titles that duplicate existing children', async () => {
  const {ai,next} = setup();
  next.mockResolvedValueOnce(readParent)
    .mockResolvedValueOnce(final({type:'proposal',subtasks:[{...drafts[0],title:' ALREADY PLANNED '},...drafts.slice(1)]}))
    .mockResolvedValueOnce(final({type:'proposal',subtasks:drafts}));
  expect((await ai.decompose(TASK_A.id)).result).toEqual({type:'proposal',subtasks:drafts});
  expect(next.mock.lastCall?.[0].repairMessage).toBeTruthy();
});
