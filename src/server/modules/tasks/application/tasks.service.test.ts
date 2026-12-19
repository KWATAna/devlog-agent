import { expect, test, vi } from 'vitest';
import { NOW, REQUEST_ID, TASK_A, TASK_B, drafts } from '../../../../../tests/support/fixtures';
import { createTasksService } from './tasks.service';
import type { TaskRepository } from './ports/task-repository.port';
import { hashBatch } from './batch-hash';

function setup(task = TASK_A) {
  const repository = {
    findById: vi.fn(async (id: string) => id === task.id ? task : null),
    insert: vi.fn(async row => row),
    update: vi.fn(async (id, patch, updatedAt) => id === task.id ? {...task,...patch,updatedAt} : null),
    remove: vi.fn(async id => id === task.id),
    listChildren: vi.fn(async () => []),
    createSubtasksOnce: vi.fn(),
  };
  const service = createTasksService({repository:repository as unknown as TaskRepository,
    clock:{now:() => NOW},idGenerator:{next:() => TASK_B.id}});
  return {service,repository};
}
test('U10 assigns identity, time and defaults on creation', async () => {
  expect(await setup().service.create({title:' Name '})).toEqual({
    id:TASK_B.id, title:'Name', description:'', status:'todo', priority:'medium', parentId:null, createdAt:NOW, updatedAt:NOW,
  });
});
test('U11 updates fields without overwriting identity or creation time', async () => {
  const {service} = setup();
  expect(await service.update(TASK_A.id,{title:' New '})).toEqual({...TASK_A,title:'New',updatedAt:NOW});
  await expect(service.update(TASK_A.id,{title:'New',id:TASK_B.id} as never)).rejects.toMatchObject({code:'INVALID_INPUT'});
});
test('U12 get, update and delete report missing IDs', async () => {
  const {service} = setup();
  for (const operation of [service.get(TASK_B.id),service.update(TASK_B.id,{title:'x'}),service.remove(TASK_B.id)]) {
    await expect(operation).rejects.toMatchObject({code:'NOT_FOUND'});
  }
});
test('U13 refuses children of children', async () => {
  const {service,repository} = setup({...TASK_A,parentId:TASK_B.id});
  await expect(service.createSubtasks(TASK_A.id,{requestId:REQUEST_ID,items:drafts})).rejects.toMatchObject({code:'INVALID_PARENT'});
  expect(repository.createSubtasksOnce).not.toHaveBeenCalled();
});
test('U14 refuses equivalent titles in a batch', async () => {
  const {service,repository} = setup();
  await expect(service.createSubtasks(TASK_A.id,{requestId:REQUEST_ID,items:[drafts[0],{...drafts[0],title:' REPRODUCE EXPIRY '}]}))
    .rejects.toMatchObject({code:'INVALID_INPUT'});
  expect(repository.createSubtasksOnce).not.toHaveBeenCalled();
});
test('U15 validates all items before passing them to the repository', async () => {
  const {service,repository} = setup();
  await expect(service.createSubtasks(TASK_A.id,{requestId:REQUEST_ID,items:[drafts[0],{...drafts[1],title:'  '}]}))
    .rejects.toMatchObject({code:'INVALID_INPUT'});
  expect(repository.createSubtasksOnce).not.toHaveBeenCalled();
});
test('U16 hashes normalized fields canonically and keeps item order', () => {
  const first = drafts[0];
  expect(hashBatch(drafts)).toBe(hashBatch([{description:first.description,priority:first.priority,title:' '+first.title+' '},...drafts.slice(1)]));
  expect(hashBatch(drafts)).not.toBe(hashBatch([...drafts].reverse()));
  expect(hashBatch(drafts)).not.toBe(hashBatch([{...first,priority:'low'},...drafts.slice(1)]));
});
