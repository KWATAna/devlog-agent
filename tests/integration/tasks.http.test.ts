import { expect, test } from 'vitest';
import { systemClock, uuidGenerator } from '@/server/core/runtime';
import { createTasksHandlers } from '@/server/http/tasks.handlers';
import { createTasksService } from '@/server/modules/tasks/application/tasks.service';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTestDatabase } from '../support/database';
import { TASK_A, REQUEST_ID, drafts } from '../support/fixtures';

const url = 'http://localhost/api/tasks';
const request = (method = 'GET', body?: unknown) => new Request(url,{method,body:JSON.stringify(body)});
function setup() {
  const database = createTestDatabase();
  const repository = createTaskRepository(database.handle);
  const service = createTasksService({repository,clock:systemClock,idGenerator:uuidGenerator});
  return {database,repository,api:createTasksHandlers(service)};
}

test('I05 distinguishes invalid JSON, invalid fields, missing IDs and safe unexpected errors', async () => {
  const {database,repository,api} = setup();
  try {
    expect((await api.create(new Request(url,{method:'POST',body:'{'}))).status).toBe(400);
    expect((await api.create(request('POST',{title:'Task',status:'blocked'}))).status).toBe(400);
    expect((await api.get(request(),TASK_A.id)).status).toBe(404);
    database.handle.sqlite.exec('DROP TABLE tasks');
    const result = await api.list(request());
    expect(result.status).toBe(500);
    expect(await result.text()).not.toContain('no such table');
    expect(repository).toBeDefined();
  } finally { database.cleanup(); }
});

test('I06 persists CRUD, rejects nested batches and cascades root deletion', async () => {
  const {database,repository,api} = setup();
  try {
    const response = await api.create(request('POST',{title:' Parent '}));
    expect(response.status).toBe(201);
    const {task:parent} = await response.json();
    expect(parent.title).toBe('Parent');
    expect((await api.get(request(),parent.id)).status).toBe(200);
    expect((await api.update(request('PATCH',{status:'done'}),parent.id)).status).toBe(200);
    expect((await repository.findById(parent.id))?.status).toBe('done');
    const batch = await api.createSubtasks(request('POST',{requestId:REQUEST_ID,items:drafts}),parent.id);
    expect(batch.status).toBe(201);
    const {tasks:children} = await batch.json();
    expect((await api.createSubtasks(request('POST',{requestId:REQUEST_ID,items:drafts}),children[0].id)).status).toBe(409);
    expect((await api.remove(request('DELETE'),parent.id)).status).toBe(204);
    expect(await repository.findById(children[0].id)).toBeNull();
  } finally { database.cleanup(); }
});

test('paginates filtered and sorted root tasks without changing the legacy list response', async () => {
  const {database,api} = setup();
  try {
    for (const [title,priority,status] of [
      ['Low','low','todo'],['Done','high','done'],['High','high','todo'],['Medium','medium','todo'],
    ]) await api.create(request('POST',{title,priority,status}));
    const page = (offset:number) => api.list(new Request(url+'?status=todo&sort=priority&limit=2&offset='+offset));
    const first = await page(0);
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.tasks.map((task:{title:string}) => task.title)).toEqual(['High','Medium']);
    expect(firstBody.nextOffset).toBe(2);
    expect(await (await page(2)).json()).toMatchObject({tasks:[{title:'Low'}],nextOffset:null});
    expect((await api.list(new Request(url+'?limit=0'))).status).toBe(400);
    expect((await api.list(new Request(url+'?offset=-1'))).status).toBe(400);
    expect(await (await api.list(request())).json()).not.toHaveProperty('nextOffset');
  } finally { database.cleanup(); }
});

test('searches tasks and subtasks by literal text and both IDs before pagination', async () => {
  const {database,api} = setup();
  try {
    const {task:parent} = await (await api.create(request('POST',{
      title:'CSV import',status:'done',description:'Normalize whitespace',
    }))).json();
    const batch = await api.createSubtasks(request('POST',{requestId:REQUEST_ID,items:[
      {title:'CSV headers',description:'Перевірити 50%_рядків',priority:'high'},
      {title:'CSV escaping',description:'Escape delimiters',priority:'medium'},
    ]}),parent.id);
    expect(batch.status).toBe(201);
    const {tasks:[child,secondChild]} = await batch.json();
    const list = async (params:Record<string,string> = {}) => {
      const response = await api.list(new Request(url+'?'+new URLSearchParams(params)));
      expect(response.status).toBe(200);
      return response.json();
    };
    expect((await list()).tasks).toEqual([parent]);
    for (const q of ['ПЕРЕВІРИТИ','%_',child.id.toUpperCase(),'dev-'+child.id.slice(0,6)]) {
      expect((await list({scope:'all',q})).tasks).toEqual([child]);
    }
    expect((await list({scope:'all',q:' whitespace '})).tasks).toEqual([parent]);
    expect((await list({scope:'all',q:'%__'})).tasks).toEqual([]);
    const query = {scope:'all',q:'CSV',status:'todo',sort:'priority',limit:'1'};
    expect(await list(query)).toEqual({tasks:[child],nextOffset:1});
    expect(await list({...query,offset:'1'})).toEqual({tasks:[secondChild],nextOffset:null});
  } finally { database.cleanup(); }
});
