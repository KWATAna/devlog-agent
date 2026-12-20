import { createHash } from 'node:crypto';
import type { SubtaskDraft } from '../domain/task';
import { normalizeSubtasks } from '../domain/task.rules';

export function hashBatch(items: SubtaskDraft[]) {
  return createHash('sha256').update(JSON.stringify(normalizeSubtasks(items))).digest('hex');
}
