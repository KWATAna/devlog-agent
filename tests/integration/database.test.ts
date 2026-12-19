import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { applyMigrations, openDatabase } from '@/server/database/connection';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { NOW, REQUEST_ID, TASK_A, TASK_B, TASK_C, TASK_D, drafts, task } from '../support/fixtures';

let folder: string;
let handle: ReturnType<typeof openDatabase>;
let repo: ReturnType<typeof createTaskRepository>;
function reopen() {
  handle?.close();
  handle = openDatabase(join(folder, 'test.sqlite'));
  repo = createTaskRepository(handle);
}
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'devlog-db-'));
  reopen();
  applyMigrations(handle);
});
afterEach(() => {
  handle?.close();
  rmSync(folder, { recursive: true, force: true });
});
test('I01 migrations apply twice and foreign keys are enabled after reopen', () => {
  applyMigrations(handle);
  reopen();
  expect(handle.sqlite.pragma('foreign_keys', {simple: true})).toBe(1);
  expect(handle.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").pluck().all())
    .toEqual(expect.arrayContaining(['tasks', 'agent_runs', 'creation_batches']));
});
test('I02 updates and deletions survive reopening SQLite', async () => {
  await repo.insert(TASK_A);
  await repo.update(TASK_A.id, {title: 'Updated title', status: 'done'}, NOW);
  reopen();
  expect(await repo.findById(TASK_A.id)).toMatchObject({title:'Updated title',status:'done',updatedAt: NOW});
  await repo.remove(TASK_A.id);
  reopen();
  expect(await repo.findById(TASK_A.id)).toBeNull();
});
test('I03 filters roots and sorts deterministically in either direction', async () => {
  const child = task({id: randomUUID(), parentId: TASK_A.id});
  for (const row of [TASK_A, TASK_B, TASK_C, TASK_D, child]) await repo.insert(row);
  const ids = (rows: typeof TASK_A[]) => rows.map(row => row.id);
  expect(ids(await repo.list({sort:'priority',order:'desc'}))).toEqual(ids([TASK_B,TASK_A,TASK_D,TASK_C]));
  expect(ids(await repo.list({sort:'priority',order:'asc'}))).toEqual(ids([TASK_C,TASK_D,TASK_B,TASK_A]));
  expect(ids(await repo.list({sort:'createdAt',order:'asc'}))).toEqual(ids([TASK_D,TASK_A,TASK_B,TASK_C]));
  expect(ids(await repo.list({sort:'createdAt',order:'desc',status:'todo'}))).toEqual(ids([TASK_C,TASK_B]));
  expect(await repo.listChildren(TASK_A.id)).toEqual([child]);
  for (let i = 0; i < 99; i++) await repo.insert(task({id:randomUUID()}));
  const context = await repo.listUnfinishedForAgent(100);
  expect(context.total).toBe(102);
  expect(context.tasks).toHaveLength(100);
});
function batch() {
  return {parentId: TASK_A.id, requestId: REQUEST_ID, payloadHash:'a',
    children: drafts.map(draft => task({...draft, id:randomUUID(),parentId:TASK_A.id,status:'todo'}))};
}
test('I04 a mid-batch failure rolls back children and the request key', async () => {
  await repo.insert(TASK_A);
  const input = batch();
  input.children[1].id = input.children[0].id;
  await expect(repo.createSubtasksOnce(input)).rejects.toThrow();
  expect(await repo.listChildren(TASK_A.id)).toEqual([]);
  expect(handle.sqlite.prepare('SELECT count(*) FROM creation_batches').pluck().get()).toBe(0);
  await expect(repo.insert(task({id:randomUUID(),parentId:randomUUID()}))).rejects.toThrow();
});
test('I10 replays from a separate connection, rejects changed payloads and cascades', async () => {
  await repo.insert(TASK_A);
  const second = openDatabase(join(folder,'test.sqlite'));
  try {
    const other = createTaskRepository(second);
    const [first,replay] = await Promise.all([repo.createSubtasksOnce(batch()), other.createSubtasksOnce(batch())]);
    expect(replay).toEqual({replayed:true,tasks:first.tasks});
    expect(await repo.listChildren(TASK_A.id)).toHaveLength(3);
    await expect(other.createSubtasksOnce({...batch(),payloadHash:'b'})).rejects.toMatchObject({code:'IDEMPOTENCY_CONFLICT'});
    await repo.remove(TASK_A.id);
    expect(await other.listChildren(TASK_A.id)).toEqual([]);
    await expect(other.createSubtasksOnce(batch())).rejects.toMatchObject({code:'NOT_FOUND'});
  } finally { second.close(); }
});
