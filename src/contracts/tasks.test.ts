import { describe, expect, it } from 'vitest';
import {
  CreateSubtasksSchema,
  CreateTaskSchema,
  TaskListQuerySchema,
  UpdateTaskSchema,
} from '@/contracts/tasks';

const taskId = '00000000-0000-4000-8000-000000000001';
const requestId = '00000000-0000-4000-8000-000000000200';
const now = '2026-12-01T10:00:00.000Z';

function drafts(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    title: `Subtask ${index + 1}`,
    description: '',
    priority: 'medium',
  }));
}

describe('task requests', () => {
  it('create_defaults', () => {
    expect(CreateTaskSchema.parse({ title: ' A ' })).toEqual({
      title: 'A',
      description: '',
      status: 'todo',
      priority: 'medium',
    });
  });

  it('rejects_blank_or_long_title', () => {
    const invalidTitles = ['', '   ', 'a'.repeat(161)];

    for (const title of invalidTitles) {
      expect(CreateTaskSchema.safeParse({ title }).success).toBe(false);
    }
    expect(CreateTaskSchema.safeParse({ title: 'a'.repeat(160) }).success).toBe(true);
  });

  it('rejects_unknown_status_priority', () => {
    expect(CreateTaskSchema.safeParse({ title: 'A', status: 'blocked' }).success).toBe(false);
    expect(CreateTaskSchema.safeParse({ title: 'A', priority: 'urgent' }).success).toBe(false);
  });

  it('description_boundary', () => {
    expect(CreateTaskSchema.safeParse({ title: 'A', description: 'a'.repeat(10000) }).success).toBe(true);
    expect(CreateTaskSchema.safeParse({ title: 'A', description: 'a'.repeat(10001) }).success).toBe(false);
  });

  it('rejects_immutable_and_empty_patch', () => {
    const invalidPatches = [{}, { id: taskId }, { parentId: taskId }, { createdAt: now }];

    for (const patch of invalidPatches) {
      expect(UpdateTaskSchema.safeParse(patch).success).toBe(false);
    }
    expect(UpdateTaskSchema.parse({ title: ' B ' })).toEqual({ title: 'B' });
  });

  it('validates_batch_shape', () => {
    for (const count of [1, 7]) {
      expect(CreateSubtasksSchema.safeParse({ requestId, items: drafts(count) }).success).toBe(true);
    }
    for (const count of [0, 8]) {
      expect(CreateSubtasksSchema.safeParse({ requestId, items: drafts(count) }).success).toBe(false);
    }
    expect(CreateSubtasksSchema.safeParse({ items: drafts(1) }).success).toBe(false);
    expect(CreateSubtasksSchema.safeParse({ requestId: 'not-a-uuid', items: drafts(1) }).success).toBe(false);
    expect(CreateSubtasksSchema.safeParse({
      requestId,
      items: [{ title: '   ', description: '', priority: 'low' }],
    }).success).toBe(false);
    expect(CreateSubtasksSchema.safeParse({
      requestId,
      items: [...drafts(1), { title: ' subTask 1 ', description: '', priority: 'high' }],
    }).success).toBe(false);
  });

  it('normalizes search text and validates scope', () => {
    expect(TaskListQuerySchema.parse({ q: '  CSV headers  ', scope: 'all' })).toMatchObject({
      q: 'CSV headers', scope: 'all',
    });
    expect(TaskListQuerySchema.parse({ q: '  ' }).q).toBeUndefined();
    expect(TaskListQuerySchema.safeParse({ q: 'a'.repeat(201) }).success).toBe(false);
    expect(TaskListQuerySchema.safeParse({ scope: 'children' }).success).toBe(false);
  });

  it('validates_list_query', () => {
    expect(TaskListQuerySchema.parse({})).toEqual({ sort: 'createdAt', order: 'desc' });

    const invalidQueries = [{ status: 'blocked' }, { sort: 'title' }, { order: 'random' }];
    for (const query of invalidQueries) {
      expect(TaskListQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});
