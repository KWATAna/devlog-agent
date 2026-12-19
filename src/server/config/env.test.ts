import { expect, it } from 'vitest';
import { getAiConfig, getCoreConfig } from '@/server/config/env';

it('missing_ai_key_does_not_break_core', () => {
  expect(() => getCoreConfig({})).not.toThrow();
  expect(getCoreConfig({})).toEqual({ databasePath: 'data/devlog.sqlite' });
  expect(() => getAiConfig({})).toThrowError(expect.objectContaining({ code: 'AI_NOT_CONFIGURED' }));
});
