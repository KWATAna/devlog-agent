import { expect, it } from 'vitest';
import { ContinueAgentSchema } from '@/contracts/ai';

it('validates_answer_shape', () => {
  const questionId = '00000000-0000-4000-8000-000000000101';
  const answer = { questionId, text: '30 minutes' };

  expect(ContinueAgentSchema.parse({ version: 0, answers: [answer] })).toEqual({
    version: 0,
    answers: [answer],
  });
  for (const version of [1.5, -1]) {
    expect(ContinueAgentSchema.safeParse({ version, answers: [answer] }).success).toBe(false);
  }
  for (const text of ['   ', 'a'.repeat(2001)]) {
    expect(ContinueAgentSchema.safeParse({ version: 1, answers: [{ questionId, text }] }).success).toBe(false);
  }
  expect(ContinueAgentSchema.safeParse({
    version: 1,
    answers: [answer, { questionId, text: 'Another answer' }],
  }).success).toBe(false);
});
