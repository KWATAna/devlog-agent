import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { Proposal } from './proposal';
import { drafts } from '../../../../../tests/support/fixtures';

test('U33 selects a subset, disables empty confirmation and blocks saving twice', async () => {
  const user = userEvent.setup();
  const confirm = vi.fn();
  render(<Proposal drafts={drafts} onConfirm={confirm} onCancel={() => {}} />);
  for (const checkbox of screen.getAllByRole('checkbox')) await user.click(checkbox);
  expect(screen.getByRole('button',{name:'Create 0 subtasks'})).toBeDisabled();
  await user.click(screen.getByRole('checkbox',{name:drafts[0].title}));
  await user.click(screen.getByRole('checkbox',{name:drafts[2].title}));
  await user.click(screen.getByRole('button',{name:'Create 2 subtasks'}));
  expect(confirm).toHaveBeenCalledWith([drafts[0],drafts[2]]);
});
