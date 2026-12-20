import type { SubtaskDraft } from '@/contracts/tasks';
import type { Task } from '@/server/modules/tasks/domain/task';

export const NOW = new Date('2026-12-01T10:00:00.000Z');
export const TASK_A_ID = '00000000-0000-4000-8000-000000000001';
export const TASK_B_ID = '00000000-0000-4000-8000-000000000002';
export const TASK_C_ID = '00000000-0000-4000-8000-000000000003';
export const TASK_D_ID = '00000000-0000-4000-8000-000000000004';
export const RUN_ID = '00000000-0000-4000-8000-000000000100';
export const REQUEST_ID = '00000000-0000-4000-8000-000000000200';

export function task(overrides: Partial<Task> = {}): Task {
  const createdAt = overrides.createdAt ?? new Date('2026-11-26T10:00:00.000Z');
  return {
    id: TASK_A_ID,
    title: 'Fix session timeout',
    description: 'Keep active sessions alive; expire idle sessions after 30 minutes.',
    status: 'in-progress',
    priority: 'high',
    parentId: null,
    createdAt,
    updatedAt: new Date(createdAt),
    ...overrides,
  };
}

export const TASK_A = task();
export const TASK_B = task({
  id: TASK_B_ID,
  title: 'Improve dashboard loading',
  description: 'Identify the slowest request on initial load.',
  status: 'todo',
  createdAt: new Date('2026-11-27T10:00:00.000Z'),
});
export const TASK_C = task({
  id: TASK_C_ID,
  title: 'Update the setup guide',
  description: 'Document the local development commands.',
  status: 'todo',
  priority: 'low',
  createdAt: new Date('2026-11-29T10:00:00.000Z'),
});
export const TASK_D = task({
  id: TASK_D_ID,
  title: 'Review test fixtures',
  description: 'Refresh the examples used in tests.',
  status: 'done',
  priority: 'medium',
  createdAt: new Date('2026-11-25T10:00:00.000Z'),
});

export function draft(overrides: Partial<SubtaskDraft> = {}): SubtaskDraft {
  return {
    title: 'Reproduce expiry',
    description: 'Record the current idle-session behavior.',
    priority: 'high',
    ...overrides,
  };
}

export const drafts = [
  draft(),
  draft({ title: 'Refresh on activity', description: 'Extend the session on activity.' }),
  draft({ title: 'Test idle sessions', description: 'Verify expiry after 30 minutes.', priority: 'medium' }),
];
