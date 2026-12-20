import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { analyzeNotes } from '@/server/modules/ai/application/workflows/notes/analyze-notes';
import type { LlmPort, LlmTurn } from '@/server/modules/ai/application/ports/llm.port';
import { createTasksService } from '@/server/modules/tasks/application/tasks.service';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTestDatabase } from '../support/database';
import { NOW, TASK_A, TASK_B, TASK_C, TASK_D, task } from '../support/fixtures';

const search = (query: string, offset = 0): LlmTurn => ({
  kind:'tools', providerState:[], calls:[{name:'searchTasks',callId:'search',arguments:JSON.stringify({query,offset})}],
});
const output = (suggestions: unknown[]): LlmTurn => ({kind:'final',providerState:[],value:{suggestions}});
const quote = 'The team shipped the session timeout fix.';
const done = {kind:'mark_done',taskId:TASK_A.id,title:null,quote,scope:'full'};

function setup(onTestFinished: (cleanup: () => void) => void) {
  const db = createTestDatabase();
  onTestFinished(() => db.cleanup());
  const repository = createTaskRepository(db.handle);
  const tasks = createTasksService({repository,clock:{now:() => NOW},idGenerator:{next:randomUUID}});
  const run = (text: string, ...turns: LlmTurn[]) => {
    let index = 0;
    return analyzeNotes({tasks,text,llm:{next:async () => turns[Math.min(index++,turns.length-1)]}});
  };
  return {repository,tasks,run};
}

test('grounds a completion in a search across the entire board and preserves the task', async ({onTestFinished}) => {
  const {repository,tasks} = setup(onTestFinished);
  await repository.insert(TASK_B);
  const child = {...TASK_A,parentId:TASK_B.id};
  await repository.insert(child);
  for (let i = 0; i < 110; i++) {
    await repository.insert(task({id:randomUUID(),title:'Unrelated',description:'',createdAt:NOW}));
  }
  const llm: LlmPort = {
    async next({toolResults}) {
      if (!toolResults.length) return search('session timeout');
      expect(toolResults[0].value).toMatchObject({tasks:[{id:child.id,parentId:TASK_B.id}],nextOffset:null});
      return output([done]);
    },
  };
  const result = await analyzeNotes({llm,tasks,text:quote});
  expect(result).toEqual([{
    kind:'mark_done',title:child.title,quote,needsReview:false,id:expect.stringMatching(/^[\da-f-]{36}$/),
    task:{...child,createdAt:child.createdAt.toISOString(),updatedAt:child.updatedAt.toISOString()},
  }]);
  expect(await tasks.find(child.id)).toEqual(child);
});

test('rejects fabricated excerpts and task IDs outside the observed results', async ({onTestFinished}) => {
  const {repository,run} = setup(onTestFinished);
  await repository.insert(TASK_A);
  await repository.insert(TASK_B);
  for (const invalid of [{...done,quote:'We fixed every bug.'},{...done,quote:' '},{...done,taskId:TASK_B.id}]) {
    await expect(run(quote,search('session timeout'),output([invalid]))).rejects.toMatchObject({code:'INVALID_AI_OUTPUT'});
  }
});

test('leaves partial, uncertain and ambiguous completions for manual review', async ({onTestFinished}) => {
  const {repository,run} = setup(onTestFinished);
  await repository.insert(TASK_A);
  const partial = 'We finished the idle timer; session renewal is still open.';
  for (const scope of ['partial','uncertain']) {
    expect(await run(partial,search('timeout'),output([{...done,quote:partial,scope}]))).toMatchObject([{needsReview:true}]);
  }
  await repository.insert({...TASK_B,title:TASK_A.title});
  expect(await run(quote,search('timeout'),output([done]))).toMatchObject([{needsReview:true}]);
});

test('requests review for completion of a root with open children', async ({onTestFinished}) => {
  const {repository,run} = setup(onTestFinished);
  await repository.insert(TASK_A);
  await repository.insert({...TASK_B,parentId:TASK_A.id});
  expect(await run(quote,search('timeout'),output([done]))).toMatchObject([{kind:'mark_done',needsReview:true}]);
});

test('converts already-done and duplicate child proposals into canonical existing matches', async ({onTestFinished}) => {
  const {repository,run,tasks} = setup(onTestFinished);
  await repository.insert(TASK_A);
  await repository.insert(TASK_D);
  await repository.insert({...TASK_C,parentId:TASK_A.id});
  const notes = 'Fixtures are done. Update the setup guide and add timeout telemetry.';
  const child = {kind:'create_subtask',taskId:TASK_A.id,title:'UPDATE the setup guide',quote:'Update the setup guide',scope:'full'};
  const telemetry = {...child,title:'Add timeout telemetry',quote:'add timeout telemetry'};
  const result = await run(notes,search('session'),search('fixtures'),output([
    {...done,taskId:TASK_D.id,quote:'Fixtures are done.'},child,telemetry,{...telemetry,title:'ADD TIMEOUT TELEMETRY'},
  ]));
  expect(result).toMatchObject([
    {kind:'existing',task:{id:TASK_D.id},title:TASK_D.title},
    {kind:'existing',task:{id:TASK_C.id},title:TASK_C.title},
    {kind:'create_subtask',task:{id:TASK_A.id},title:'Add timeout telemetry',needsReview:false},
  ]);
  expect(new Set(result.map(item => item.id)).size).toBe(3);
  expect((await tasks.get(TASK_A.id)).children).toHaveLength(1);
});

test('rejects child creation under another child', async ({onTestFinished}) => {
  const {repository,run} = setup(onTestFinished);
  await repository.insert(TASK_B);
  await repository.insert({...TASK_A,parentId:TASK_B.id});
  await expect(run(quote,search('timeout'),output([{...done,kind:'create_subtask',title:'Fix timer'}])))
    .rejects.toMatchObject({code:'INVALID_AI_OUTPUT'});
});

test('can continue a bounded search when task text contains heavily escaped characters', async ({onTestFinished}) => {
  const {repository,tasks} = setup(onTestFinished);
  for (let i = 0; i < 40; i++) {
    await repository.insert(task({id:randomUUID(),title:'Shared '+ '\u0001'.repeat(150),description:'\u0002'.repeat(500)}));
  }
  let pages = 0;
  const llm: LlmPort = {async next({toolResults}) {
    if (!toolResults.length) return search('Shared');
    const page = toolResults[0].value as {tasks:{id:string}[];nextOffset:number};
    expect(page.tasks.length).toBeGreaterThan(0);
    expect(page.tasks.length).toBeLessThan(40);
    expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThan(64 * 1024);
    if (++pages === 1) return search('Shared',page.nextOffset);
    return output([{...done,kind:'existing',taskId:page.tasks[0].id}]);
  }};
  expect(await analyzeNotes({llm,tasks,text:quote})).toMatchObject([{kind:'existing'}]);
});

test('leaves completion unchecked when search omitted part of the task description', async ({onTestFinished}) => {
  const {repository,run} = setup(onTestFinished);
  await repository.insert({...TASK_A,description:'x'.repeat(520)+' and fix timer resets'});
  expect(await run(quote,search('timeout'),output([done]))).toMatchObject([{needsReview:true}]);
});

test('proposes standalone low-priority work from a deferred Ukrainian note on an empty board', async ({onTestFinished}) => {
  const {run,tasks} = setup(onTestFinished);
  const quote = 'треба буде створити задачу під це';
  const result = await run(
    'є баг в авторизації, але він не пріоритетний, '+quote,
    search('авторизація'),
    output([{kind:'create_task',taskId:null,title:'Виправити баг в авторизації',quote,scope:'full',priority:'low'}]),
  );
  expect(result).toMatchObject([{kind:'create_task',task:null,title:'Виправити баг в авторизації',quote,needsReview:false,priority:'low'}]);
  expect(await tasks.list({scope:'all',sort:'createdAt',order:'desc'})).toEqual([]);
});
