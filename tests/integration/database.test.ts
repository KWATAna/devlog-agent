import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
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
async function concurrentBatches() {
  const workers = [0,1].map(() => fork(new URL('../support/batch-worker.ts',import.meta.url),[join(folder,'test.sqlite')],{
    execArgv:['--import','tsx'],stdio:['ignore','ignore','inherit','ipc'],
  }));
  const signal = AbortSignal.timeout(4500);
  async function receive(worker: ChildProcess,event: string) {
    const [message] = await once(worker,'message',{signal});
    expect(message).toMatchObject({event});
    return message;
  }
  try {
    await Promise.all(workers.map(worker => receive(worker,'ready')));
    handle.sqlite.exec('BEGIN IMMEDIATE');
    try {
      await Promise.all(workers.map(async worker => {
        const attempting = receive(worker,'attempting');
        worker.send({create:true});
        await attempting;
      }));
      const completed = workers.map(worker => receive(worker,'result'));
      // Both processes have entered the operation while this connection owns the write lock.
      handle.sqlite.exec('COMMIT');
      return await Promise.all(completed);
    } finally {
      if (handle.sqlite.inTransaction) handle.sqlite.exec('ROLLBACK');
    }
  } finally {
    for (const worker of workers) {
      if (worker.exitCode === null && worker.signalCode === null) worker.kill();
    }
  }
}

test('I10 concurrent writers return the original result and reject changed payloads', async () => {
  await repo.insert(TASK_A);
  const second = openDatabase(join(folder,'test.sqlite'));
  try {
    const other = createTaskRepository(second);
    const outcomes = (await concurrentBatches()).map(message => message.result);
    expect(outcomes.map(result => result.replayed).sort()).toEqual([false,true]);
    expect(outcomes[0].tasks).toEqual(outcomes[1].tasks);
    const first = await repo.createSubtasksOnce(batch());
    expect(JSON.parse(JSON.stringify(first.tasks))).toEqual(outcomes[0].tasks);
    expect(await repo.listChildren(TASK_A.id)).toHaveLength(3);
    await repo.update(first.tasks[0].id,{title:'Edited after confirmation'},NOW);
    await repo.remove(first.tasks[1].id);
    expect(await other.createSubtasksOnce(batch())).toEqual(first);
    expect(await repo.findById(first.tasks[0].id)).toMatchObject({title:'Edited after confirmation'});
    expect(await repo.findById(first.tasks[1].id)).toBeNull();
    expect(await repo.listChildren(TASK_A.id)).toHaveLength(2);
    await expect(other.createSubtasksOnce({...batch(),payloadHash:'b'})).rejects.toMatchObject({code:'IDEMPOTENCY_CONFLICT'});
    await repo.remove(TASK_A.id);
    expect(await other.listChildren(TASK_A.id)).toEqual([]);
    await expect(other.createSubtasksOnce(batch())).rejects.toMatchObject({code:'NOT_FOUND'});
  } finally { second.close(); }
});
