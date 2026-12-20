import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { Clarification } from './clarification';

test('U34 requires every answer and preserves question IDs and run version', async () => {
  const save = vi.fn();
  const user = userEvent.setup();
  render(<Clarification questions={[{id:'q1',text:'Who is affected?'}]} version={7} onSubmit={save} />);
  const button = screen.getByRole('button',{name:'Continue'});
  expect(button).toBeDisabled();
  await user.type(screen.getByLabelText('Who is affected?'),'All users');
  await user.click(button);
  expect(save).toHaveBeenCalledWith({version:7,answers:[{questionId:'q1',text:'All users'}]});
});
