import { fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { NoteSuggestion } from '@/contracts/notes';
import { eq } from 'drizzle-orm';
import { notePreviews } from '@/server/database/schema';
import { taskResponse } from '@/server/http/task-response';
import { createNotesRepository } from '@/server/modules/ai/infrastructure/drizzle-notes.repository';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { createTestDatabase } from '../support/database';
import { NOW, TASK_A, TASK_B, task } from '../support/fixtures';

let database: ReturnType<typeof createTestDatabase>;
let notes: ReturnType<typeof createNotesRepository>;
let tasks: ReturnType<typeof createTaskRepository>;

beforeEach(async () => {
  database = createTestDatabase();
  notes = createNotesRepository(database.handle);
  tasks = createTaskRepository(database.handle);
  await tasks.insert(TASK_A);
  await tasks.insert(TASK_B);
});
afterEach(() => database.cleanup());

function suggestion(kind: Exclude<NoteSuggestion['kind'],'create_task'>, target = TASK_A, title = target.title): NoteSuggestion {
  return { id: randomUUID(), kind, task: taskResponse(target), title, quote: title, needsReview: false };
}

test('a saved preview survives reopening and applies only selected suggestions, once per suggestion', async () => {
  const complete = suggestion('mark_done');
  const child = suggestion('create_subtask', TASK_B, 'Trace the slow request');
  const link = suggestion('existing', TASK_B);
  const sourceUrl = 'https://example.com/meeting';
  const { previewId } = notes.save({ sourceUrl, suggestions: [complete, child, link] });
  expect(await tasks.findById(TASK_A.id)).toEqual(TASK_A);
  expect(await tasks.listChildren(TASK_B.id)).toEqual([]);

  const reopened = database.reopen();
  expect(reopened.db.select({ source: notePreviews.sourceUrl }).from(notePreviews)
    .where(eq(notePreviews.id, previewId)).get()).toEqual({ source: sourceUrl });
  notes = createNotesRepository(reopened);
  tasks = createTaskRepository(reopened);
  const selected = { previewId, selectedIds: [child.id, link.id] };
  const first = notes.apply(selected);
  const children = await tasks.listChildren(TASK_B.id);
  expect(children).toHaveLength(1);
  expect(children[0]).toMatchObject({ title: 'Trace the slow request', status: 'todo', parentId: TASK_B.id });
  expect(first.tasks).toEqual([{ id: children[0].id, title: children[0].title }, { id: TASK_B.id, title: TASK_B.title }]);
  expect(await tasks.findById(TASK_A.id)).toEqual(TASK_A);
  expect(await tasks.findById(TASK_B.id)).toEqual(TASK_B);
  await tasks.update(children[0].id, { title: 'Edited child' }, NOW);
  expect(notes.apply(selected)).toEqual(first);
  expect(await tasks.listChildren(TASK_B.id)).toHaveLength(1);

  expect(notes.apply({ previewId, selectedIds: [complete.id] }).tasks).toEqual([{ id: TASK_A.id, title: TASK_A.title }]);
  expect(await tasks.findById(TASK_A.id)).toMatchObject({ status: 'done' });
});

test.each(['changed', 'deleted'] as const)('a %s task rejects the selection atomically', async change => {
  const complete = suggestion('mark_done');
  const child = suggestion('create_subtask', TASK_B, 'Profile the page');
  const { previewId } = notes.save({ suggestions: [complete, child] });
  if (change === 'deleted') await tasks.remove(TASK_B.id);
  else await tasks.update(TASK_B.id, { description: 'Updated scope' }, NOW);
  expect(() => notes.apply({ previewId, selectedIds: [complete.id, child.id] })).toThrow(expect.objectContaining({ code: 'TASK_CHANGED' }));
  expect(await tasks.findById(TASK_A.id)).toEqual(TASK_A);
  expect(await tasks.listChildren(TASK_B.id)).toEqual([]);
});

test('a conflicting child title rolls back the whole selection and leaves the preview retryable', async () => {
  const complete = suggestion('mark_done');
  const child = suggestion('create_subtask', TASK_B, 'Trace load time');
  const existing = await tasks.insert(task({ id: randomUUID(), parentId: TASK_B.id, title: 'TRACE LOAD TIME' }));
  const { previewId } = notes.save({ suggestions: [complete, child] });
  const request = { previewId, selectedIds: [complete.id, child.id] };
  expect(() => notes.apply(request)).toThrow(expect.objectContaining({ code: 'SUBTASK_ALREADY_EXISTS' }));
  expect(await tasks.findById(TASK_A.id)).toEqual(TASK_A);
  await tasks.remove(existing.id);
  expect(notes.apply(request).tasks).toHaveLength(2);
  expect(await tasks.listChildren(TASK_B.id)).toHaveLength(1);
});

test('actions sharing a target are checked against the same pre-apply snapshot', async () => {
  const complete = suggestion('mark_done');
  const child = suggestion('create_subtask', TASK_A, 'Review follow-up metrics');
  const { previewId } = notes.save({ suggestions: [complete, child] });
  expect(notes.apply({ previewId, selectedIds: [complete.id, child.id] }).tasks).toHaveLength(2);
  expect(await tasks.findById(TASK_A.id)).toMatchObject({ status: 'done' });
  expect(await tasks.listChildren(TASK_A.id)).toHaveLength(1);
});

test('a suggestion ID from another preview cannot apply changes', async () => {
  const complete = suggestion('mark_done');
  const unrelated = suggestion('mark_done', TASK_B);
  const { previewId } = notes.save({ suggestions: [complete] });
  notes.save({ suggestions: [unrelated] });
  expect(() => notes.apply({ previewId, selectedIds: [complete.id, unrelated.id] })).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
  expect(await tasks.findById(TASK_A.id)).toEqual(TASK_A);
  expect(await tasks.findById(TASK_B.id)).toEqual(TASK_B);
});

test('concurrent applies from separate processes return the same persisted child', async () => {
  const child = suggestion('create_subtask', TASK_B, 'Trace load time');
  const { previewId } = notes.save({ suggestions: [child] });
  database.handle.sqlite.exec('BEGIN IMMEDIATE');
  const workers = [0, 1].map(() => fork(new URL('../support/notes-apply-worker.ts', import.meta.url), [
    database.path, previewId, child.id,
  ], { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }));
  const signal = AbortSignal.timeout(4000);
  try {
    await Promise.all(workers.map(async worker => {
      const [message] = await once(worker, 'message', { signal });
      expect(message).toBe('applying');
    }));
    const results = Promise.all(workers.map(worker => once(worker, 'message', { signal })));
    database.handle.sqlite.exec('COMMIT');
    const [first, second] = await results;
    expect(first).toEqual(second);
    const children = await tasks.listChildren(TASK_B.id);
    expect(children).toHaveLength(1);
    expect(first[0]).toEqual({ tasks: [{ id: children[0].id, title: 'Trace load time' }] });
  } finally {
    if (database.handle.sqlite.inTransaction) database.handle.sqlite.exec('ROLLBACK');
    workers.forEach(worker => worker.kill());
  }
});

test('a new unfinished child invalidates a completion previously proposed without review', async () => {
  const complete = suggestion('mark_done');
  const { previewId } = notes.save({ suggestions: [complete] });
  await tasks.insert(task({ id: randomUUID(), parentId: TASK_A.id, title: 'New follow-up' }));
  expect(() => notes.apply({ previewId, selectedIds: [complete.id] })).toThrow(expect.objectContaining({ code: 'TASK_CHANGED' }));
  expect(await tasks.findById(TASK_A.id)).toEqual(TASK_A);
});

test('applies a standalone task once and rejects a competing preview with the same title', async () => {
  const root = {id:randomUUID(),kind:'create_task',task:null,title:'Виправити баг в авторизації',
    quote:'треба буде створити задачу під це',needsReview:false,priority:'low'} as const;
  const first = {previewId:notes.save({suggestions:[root]}).previewId,selectedIds:[root.id]};
  const competing = {previewId:notes.save({suggestions:[root]}).previewId,selectedIds:[root.id]};
  const result = notes.apply(first);
  expect(await tasks.findById(result.tasks[0].id)).toMatchObject({
    title:root.title,status:'todo',priority:'low',parentId:null,
  });
  expect(notes.apply(first)).toEqual(result);
  expect(() => notes.apply(competing)).toThrow(expect.objectContaining({code:'TASK_CHANGED'}));
});
