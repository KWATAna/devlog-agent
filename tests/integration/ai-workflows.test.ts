import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createAiService } from '@/server/modules/ai/application/ai.service';
import { createAiHandlers } from '@/server/http/ai.handlers';
import { createRunRepository } from '@/server/modules/ai/infrastructure/drizzle-run.repository';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTasksService } from '@/server/modules/tasks/application/tasks.service';
import { createTestDatabase } from '../support/database';
import { NOW, TASK_A, drafts } from '../support/fixtures';
import type { LlmInput, LlmPort, LlmTurn } from '@/server/modules/ai/application/ports/llm.port';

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
  const connect = (next: (input: LlmInput) => Promise<LlmTurn>, llmFactory: () => LlmPort = () => ({next})) => {
    const repository = createTaskRepository(database.handle);
    const runs = createRunRepository(database.handle);
    const tasks = createTasksService({repository,clock,idGenerator});
    return {repository,runs,tasks,ai:createAiService({tasks,runs,llmFactory,clock,idGenerator})};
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
      providerState:['resume'],result:null,errorCode:null,version:0,createdAt:NOW,updatedAt:NOW,
    });
    setNow(new Date(NOW.getTime() + 90_001));
    expect(await resumed.ai.getRun(id)).toMatchObject({status:'failed',errorCode:'INTERRUPTED',providerState:null});
  } finally { database.cleanup(); }
});

test('restores the latest successful daily plan and groups yesterday by the Kyiv calendar', async () => {
  const {database,connect,setNow} = setup();
  try {
    setNow(new Date('2026-12-01T21:59:00Z'));
    const generate = async ({toolResults}: LlmInput) => toolResults.length
      ? output([{taskId:TASK_A.id,reason:'Start here.'}]) : read(['listTasks'],{});
    const original = connect(generate);
    await original.repository.insert(TASK_A);
    const first = await original.ai.prioritize();
    database.reopen();
    const unconfigured = connect(generate,() => {throw new Error('Model is not configured');});
    const firstPlan = {...first,date:'2026-12-01',generatedAt:'2026-12-01T21:59:00.000Z'};
    expect(await unconfigured.ai.dailyPlans()).toEqual({today:firstPlan,yesterday:null});
    const restored = connect(generate);
    setNow(new Date('2026-12-01T22:01:00Z'));
    expect(await unconfigured.ai.dailyPlans()).toEqual({today:null,yesterday:firstPlan});
    await restored.ai.prioritize();
    const replacement = await restored.ai.prioritize();
    const failing = connect(async () => {throw new Error('Provider unavailable');});
    await expect(failing.ai.prioritize()).rejects.toThrow();
    expect(await failing.ai.dailyPlans()).toMatchObject({today:{...replacement,date:'2026-12-02'},yesterday:{runId:first.runId}});
    setNow(new Date('2026-12-05T12:00:00Z'));
    expect(await restored.ai.dailyPlans()).toEqual({today:null,yesterday:null});
  } finally { database.cleanup(); }
});

test('status updates preserve exact task titles and read Next from today’s plan at retrieval', async () => {
  const {database,connect,setNow} = setup();
  try {
    setNow(new Date('2026-12-01T21:59:00Z'));
    const draft = (inventNext:boolean) => connect(async ({toolResults,repairMessage}) => {
      if (!toolResults.length && !repairMessage) return read(['readStatusContext'],{});
      return output({done:[TASK_A.id],inProgress:[],...(inventNext ? {next:[TASK_A.id]} : {})});
    });
    const first = draft(false);
    await first.repository.insert({...TASK_A,status:'done'});
    const saved = await first.ai.statusUpdate();
    expect(saved).toMatchObject({sections:{done:[{id:TASK_A.id,title:TASK_A.title}],inProgress:[],next:[]}});
    await expect(draft(true).ai.statusUpdate()).rejects.toMatchObject({code:'INVALID_AI_OUTPUT'});
    database.reopen();
    expect(await draft(false).ai.latestStatusUpdate()).toEqual(saved);

    const next = {...TASK_A,id:randomUUID(),title:'Check export',status:'todo'} as const;
    const planner = connect(async ({toolResults}) => toolResults.length
      ? output([{taskId:next.id,reason:'Use the saved plan.'}]) : read(['listTasks'],{}));
    await planner.repository.insert(next);
    await planner.ai.prioritize();
    expect(await planner.ai.latestStatusUpdate()).toMatchObject({sections:{next:[{id:next.id,title:next.title}]}});
    setNow(new Date('2026-12-01T22:01:00Z'));
    expect(await planner.ai.latestStatusUpdate()).toMatchObject({sections:{next:[]}});
  } finally { database.cleanup(); }
});

test('reads a legacy status message without a Slack draft version', async () => {
  const {database,connect} = setup();
  try {
    const {ai,runs} = connect(async () => {throw new Error('Unexpected model call');});
    const legacy = await runs.insert({
      id:randomUUID(),kind:'status-update',taskId:null,taskUpdatedAt:null,status:'completed',version:0,
      context:{rounds:0},providerState:null,result:{message:'Legacy update'},errorCode:null,
      createdAt:NOW,updatedAt:NOW,
    });
    const response = await createAiHandlers(ai).latestStatusUpdate();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      runId:legacy.id,generatedAt:legacy.updatedAt.toISOString(),message:'Legacy update',
    });
  } finally { database.cleanup(); }
});
