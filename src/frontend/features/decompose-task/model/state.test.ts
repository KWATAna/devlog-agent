import { expect, test } from 'vitest';
import { decompositionReducer, emptyDecomposition } from './state';
import { TASK_A_ID, TASK_B_ID } from '../../../../../tests/support/fixtures';

test('U32 ignores outdated results for an earlier task or request', () => {
  const state = decompositionReducer(emptyDecomposition(TASK_B_ID),{type:'start',taskId:TASK_B_ID,generation:2});
  for (const [taskId,generation] of [[TASK_A_ID,2],[TASK_B_ID,1]] as const) {
    expect(decompositionReducer(state,{type:'failure',taskId,generation,message:'Old request'})).toBe(state);
  }
});
