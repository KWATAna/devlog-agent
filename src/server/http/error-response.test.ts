import { expect, test } from 'vitest';
import { AppError } from '../core/errors';
import { errorResponse } from './error-response';

test('U17 maps known conditions and hides internal messages', async () => {
  for (const [code,status] of [['NOT_FOUND',404],['TASK_CHANGED',409],['AI_NOT_CONFIGURED',503],['AI_TIMEOUT',504]] as const) {
    const response = errorResponse(new AppError(code,'Safe'));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({error:{code,message:'Safe'}});
  }
  const response = errorResponse(new Error('secret from provider'));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('secret');
});
