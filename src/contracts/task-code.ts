export const TASK_CODE_PREFIX = 'DEV-';
export const TASK_CODE_ID_LENGTH = 6;

export function taskCode(id: string) {
  return TASK_CODE_PREFIX + id.slice(0,TASK_CODE_ID_LENGTH).toUpperCase();
}
