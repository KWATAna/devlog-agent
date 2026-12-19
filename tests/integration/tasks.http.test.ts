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
