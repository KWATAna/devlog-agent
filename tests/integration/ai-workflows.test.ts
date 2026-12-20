import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createAiService } from '@/server/modules/ai/application/ai.service';
import { createRunRepository } from '@/server/modules/ai/infrastructure/drizzle-run.repository';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTasksService } from '@/server/modules/tasks/application/tasks.service';
import { createTestDatabase } from '../support/database';
import { NOW, TASK_A, drafts } from '../support/fixtures';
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
