import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { createAiService } from '@/server/modules/ai/application/ai.service';
import { writeAgentTrace, type AgentTraceRecord } from '@/server/modules/ai/application/agent-trace';
import { createRunRepository } from '@/server/modules/ai/infrastructure/drizzle-run.repository';
import { createOpenAiAdapter } from '@/server/modules/ai/infrastructure/openai.adapter';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTasksService } from '@/server/modules/tasks/application/tasks.service';
import { createTestDatabase } from '../support/database';
import { drafts, NOW, TASK_A } from '../support/fixtures';
import { finalMessage, functionCall, startOpenAiStub } from '../support/openai-http-stub';

async function setup(baseURL: string) {
  const database = createTestDatabase();
  const repository = createTaskRepository(database.handle);
  const runs = createRunRepository(database.handle);
  const clock = {now:() => NOW};
  const idGenerator = {next:randomUUID};
  const tasks = createTasksService({repository,clock,idGenerator});
  const trace: AgentTraceRecord[] = [];
  const ai = createAiService({
    tasks,runs,clock,idGenerator,
    llmFactory:() => createOpenAiAdapter({apiKey:'demo-fixture-key',model:'fixture',baseURL}),
    writeTrace:event => {
      trace.push(event);
      if (process.env.DEVLOG_TRACE_DEMO === '1') writeAgentTrace(event);
    },
  });
  try {
    await repository.insert(TASK_A);
    return {ai,database,repository,trace};
  } catch (error) {
    database.cleanup();
    throw error;
  }
}

test('traces a resumed breakdown through a temporary OpenAI failure', async () => {
  const taskId = TASK_A.id;
  const calls = [
    functionCall('getTask','task',{taskId}),
    functionCall('getSubtasks','children',{taskId}),
  ];
  const turn = [
    {output:calls},
    {http:503,error:{code:'overloaded',message:'provider-private-error'}},
    {output:[finalMessage({result:{type:'needs_clarification',questions:[{text:'Who experiences the timeout?'}]}})]},
    {output:[functionCall('getTask','task-after-answer',{taskId}),functionCall('getSubtasks','children-after-answer',{taskId})]},
    {output:[finalMessage({result:{type:'proposal',subtasks:drafts}})]},
  ];
  let requests = 0;
  const stub = await startOpenAiStub(() => turn[requests++] ?? {http:500});
  const {ai,database,repository,trace} = await setup(stub.baseURL);
  try {
    const first = await ai.decompose(taskId);
    if (first.result.type !== 'needs_clarification') throw new Error('Expected a clarification');
    expect(stub.requests[1]).toEqual(stub.requests[2]);
    const decision = await ai.continue(first.runId,{
      version:first.version,answers:[{questionId:first.result.questions[0].id,text:'All signed-in users'}],
    });
    expect(decision.result).toEqual({type:'proposal',subtasks:drafts});
    expect((await ai.getRun(first.runId)).status).toBe('completed');
    expect(await repository.listChildren(taskId)).toEqual([]);
    expect(requests).toBe(5);
    expect(trace.map(({event}) => event)).toEqual([
      'agent.started','agent.tool','agent.tool','agent.retry','agent.decision',
      'agent.started','agent.tool','agent.tool','agent.decision',
    ]);
    expect(trace.every(record => record.runId === first.runId && record.workflow === 'decompose')).toBe(true);
    expect(trace[2]).toMatchObject({tool:'getSubtasks',round:1,status:'ok',resultCount:0});
    expect(trace[3]).toMatchObject({round:2,retry:1,reason:'server',delayMs:250});
    expect(trace[4]).toMatchObject({status:'awaiting_input',summary:'Asked 1 clarification question(s).'});
    expect(trace[8]).toMatchObject({status:'completed',summary:'Proposed 3 subtasks for user confirmation.'});
    expect(JSON.stringify(trace)).not.toMatch(/provider-private-error|demo-fixture-key|Fix session timeout|All signed-in users|Who experiences|Reproduce expiry/);
  } finally {
    database.cleanup();
    await stub.stop();
  }
});

test('a permanent provider failure is persisted and traced without a retry', async () => {
  const stub = await startOpenAiStub(() => ({http:401,error:{code:'invalid_api_key',message:'private API key'}}));
  const {ai,database,trace} = await setup(stub.baseURL);
  try {
    await expect(ai.decompose(TASK_A.id)).rejects.toMatchObject({code:'AI_PROVIDER'});
    expect(stub.requests).toHaveLength(1);
    expect(trace).toMatchObject([
      {event:'agent.started'},{event:'agent.decision',status:'failed',errorCode:'AI_PROVIDER'},
    ]);
    expect(await ai.getRun(trace[0].runId)).toMatchObject({status:'failed',errorCode:'AI_PROVIDER'});
    expect(JSON.stringify(trace)).not.toContain('private API key');
  } finally {
    database.cleanup();
    await stub.stop();
  }
});
