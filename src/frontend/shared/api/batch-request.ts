import type { SubtaskDraft } from '@/contracts/tasks';

export function batchRequest(items: SubtaskDraft[], previous: {key:string;id:string} | null) {
  const key = JSON.stringify(items);
  return previous?.key === key ? previous : {key,id:crypto.randomUUID()};
}
