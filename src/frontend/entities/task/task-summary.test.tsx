import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { TaskResponse } from '@/contracts/tasks';
import { taskCode } from '@/contracts/task-code';
import { TaskSummary } from './task-summary';

test('activates the task and parent as independent keyboard actions', async () => {
  const id = '01234567-0000-4000-8000-000000000001';
  const parentId = 'abcdef00-0000-4000-8000-000000000002';
  const task: TaskResponse = {
    id,parentId,title:'Validate headers',description:'',status:'todo',priority:'high',
    createdAt:'2026-12-01T10:00:00.000Z',updatedAt:'2026-12-01T10:00:00.000Z',
  };
  const onOpen = vi.fn();
  const user = userEvent.setup();
  render(<TaskSummary task={task} onOpen={onOpen} showDate />);
  await user.tab();
  expect(screen.getByRole('button',{name:/Validate headers/})).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.tab();
  expect(screen.getByRole('link',{name:'Open parent task '+taskCode(parentId)})).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(onOpen.mock.calls).toEqual([[id],[parentId]]);
});
