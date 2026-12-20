import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { TaskForm } from './task-form';

test('U35 reports invalid input and keeps the draft after a server error', async () => {
  const user = userEvent.setup();
  render(<TaskForm onSave={async () => {throw new Error('Save failed');}} onCancel={() => {}} />);
  await user.click(screen.getByRole('button',{name:'Save task'}));
  expect(screen.getByRole('alert')).toHaveTextContent(/title/i);
  await user.type(screen.getByLabelText('Title'),'Unsaved title');
  await user.click(screen.getByRole('button',{name:'Save task'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
  expect(screen.getByLabelText('Title')).toHaveValue('Unsaved title');
});
