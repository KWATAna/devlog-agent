import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createAiService } from '@/server/modules/ai/application/ai.service';
import { createRunRepository } from '@/server/modules/ai/infrastructure/drizzle-run.repository';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTasksService } from '@/server/modules/tasks/application/tasks.service';
import { createTestDatabase } from '../support/database';
import { NOW, TASK_A, TASK_B, TASK_D, drafts } from '../support/fixtures';
import type { LlmInput, LlmTurn } from '@/server/modules/ai/application/ports/llm.port';

const read = (names: string[], args: object): LlmTurn => ({
  kind:'tools',providerState:['step'],calls:names.map(name => ({name,callId:name,arguments:JSON.stringify(args)})),
});
const output = (result: unknown): LlmTurn => ({kind:'final',value:{result},providerState:['resume']});
const question = {type:'needs_clarification',questions:[{text:'Which users are affected?'}]};

function setup() {
  const database = createTestDatabase();
  let now = NOW;
  const idGenerator = {next:randomUUID};
  const clock = {now:() => now};
  const connect = (next: (input: LlmInput) => Promise<LlmTurn>) => {
    const repository = createTaskRepository(database.handle);
    const runs = createRunRepository(database.handle);
    const tasks = createTasksService({repository,clock,idGenerator});
    return {repository,runs,tasks,ai:createAiService({tasks,runs,llmFactory:() => ({next}),clock,idGenerator})};
  };
  return {database,connect,setNow:(value: Date) => {now = value;}};
}

test('I09 persists clarification across reopening, claims one continuation, and interrupts abandoned runs', async () => {
  const {database,connect,setNow} = setup();
  try {
    const start = connect(async ({toolResults}) => toolResults.length ? output(question) : read(['getTask','getSubtasks'],{taskId:TASK_A.id}));
    await start.repository.insert(TASK_A);
    const first = await start.ai.decompose(TASK_A.id);
    expect(first.result.type).toBe('needs_clarification');
    if (first.result.type !== 'needs_clarification') throw new Error('Expected questions');
    const resume = {version:first.version,answers:[{questionId:first.result.questions[0].id,text:'All signed-in users'}]};
    database.reopen();
    const resumed = connect(async ({toolResults,providerState}) => {
      expect(providerState).not.toBeNull();
      return toolResults.length ? output({type:'proposal',subtasks:drafts}) : read(['getTask','getSubtasks'],{taskId:TASK_A.id});
    });
    expect((await resumed.ai.getRun(first.runId)).status).toBe('awaiting_input');
    const settled = await Promise.allSettled([resumed.ai.continue(first.runId,resume),resumed.ai.continue(first.runId,resume)]);
    expect(settled.filter(item => item.status === 'fulfilled')).toHaveLength(1);
    expect(settled).toEqual(expect.arrayContaining([
      expect.objectContaining({status:'fulfilled',value:expect.objectContaining({result:{type:'proposal',subtasks:drafts}})}),
      expect.objectContaining({status:'rejected',reason:expect.objectContaining({code:'RUN_CONFLICT'})}),
    ]));
    expect(await resumed.repository.listChildren(TASK_A.id)).toEqual([]);
    const id = randomUUID();
    await resumed.runs.insert({
      id,kind:'prioritize',taskId:null,taskUpdatedAt:null,status:'running',context:{rounds:0},
      providerState:null,result:null,errorCode:null,version:0,createdAt:NOW,updatedAt:NOW,
    });
    setNow(new Date(NOW.getTime() + 90_001));
    expect(await resumed.ai.getRun(id)).toMatchObject({status:'failed',errorCode:'INTERRUPTED'});
  } finally { database.cleanup(); }
});

test('U26–U27 uses current eligible IDs and repairs an ungrounded result', async () => {
  const {database,connect} = setup();
  try {
    const good = [{taskId:TASK_B.id,reason:'High priority.'}];
    const {repository,ai} = connect(async ({toolResults,repairMessage}) => {
      if (repairMessage) return read(['listTasks'],{});
      if (toolResults.length) return output(good);
      return output([{taskId:TASK_D.id,reason:'This task is already done.'}]);
    });
    await repository.insert(TASK_B);
    await repository.insert(TASK_D);
    expect(await ai.prioritize()).toMatchObject({recommendations:good,context:{total:1,truncated:false}});
    const empty = connect(async ({toolResults}) => toolResults.length ? output([]) : read(['listTasks'],{}));
    await repository.remove(TASK_B.id);
    expect(await empty.ai.prioritize()).toMatchObject({recommendations:[],context:{total:0,truncated:false}});
  } finally { database.cleanup(); }
});

test('U28–U31 protects pending runs from wrong answers, stale tasks and repeated questions', async () => {
  const {database,connect} = setup();
  try {
    const {repository,ai,tasks} = connect(async ({toolResults}) => toolResults.length ? output(question) : read(['getTask','getSubtasks'],{taskId:TASK_A.id}));
    await repository.insert(TASK_A);
    const first = await ai.decompose(TASK_A.id);
    if (first.result.type !== 'needs_clarification') throw new Error('Expected questions');
    const answer = {questionId:first.result.questions[0].id,text:'All users'};
    await expect(ai.continue(first.runId,{version:first.version+1,answers:[answer]})).rejects.toMatchObject({code:'RUN_CONFLICT'});
    await expect(ai.continue(first.runId,{version:first.version,answers:[{...answer,questionId:randomUUID()}]})).rejects.toMatchObject({code:'INVALID_INPUT'});
    const second = await ai.continue(first.runId,{version:first.version,answers:[answer]});
    if (second.result.type !== 'needs_clarification') throw new Error('Expected questions');
    await expect(ai.continue(first.runId,{version:second.version,answers:[{...answer,questionId:second.result.questions[0].id}]}))
      .rejects.toMatchObject({code:'INSUFFICIENT_CONTEXT'});
    expect((await ai.getRun(first.runId)).status).toBe('failed');
    const stale = await ai.decompose(TASK_A.id);
    if (stale.result.type !== 'needs_clarification') throw new Error('Expected questions');
    const input = {version:stale.version,answers:[{...answer,questionId:stale.result.questions[0].id}]};
    await tasks.update(TASK_A.id,{description:'Changed'});
    await expect(ai.continue(stale.runId,input)).rejects.toMatchObject({code:'TASK_CHANGED'});
    await tasks.remove(TASK_A.id);
    await expect(ai.continue(stale.runId,input)).rejects.toMatchObject({code:'NOT_FOUND'});
  } finally { database.cleanup(); }
});
