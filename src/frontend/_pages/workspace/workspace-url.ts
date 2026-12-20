import { useSyncExternalStore } from 'react';
import { TaskIdSchema, TaskListQuerySchema, TaskSearchSchema } from '@/contracts/tasks';
import { RunIdSchema } from '@/contracts/ai';

const EVENT = 'devlog-workspace-url';
function subscribe(listener: () => void) {
  window.addEventListener('popstate',listener);
  window.addEventListener(EVENT,listener);
  return () => {
    window.removeEventListener('popstate',listener);
    window.removeEventListener(EVENT,listener);
  };
}
const snapshot = () => window.location.search;
const serverSnapshot = () => '';

export function useWorkspaceUrl() {
  const search = useSyncExternalStore(subscribe,snapshot,serverSnapshot);
  const params = new URLSearchParams(search);
  const query = TaskListQuerySchema.safeParse({
    status:params.get('status') ?? undefined,
    sort:params.get('sort') ?? undefined,
    order:params.get('order') ?? undefined,
  });
  const tab = params.get('aiTab');
  const aiTab: 'plan' | 'breakdown' | 'status' | 'notes' | null = tab === 'plan' || tab === 'breakdown' || tab === 'status' || tab === 'notes' ? tab : null;
  return {
    aiTab,
    query:{
      ...(query.success ? query.data : TaskListQuerySchema.parse({})),
      q:TaskSearchSchema.safeParse(params.get('q')).data,
    },
    taskId:TaskIdSchema.safeParse(params.get('taskId')).data ?? null,
    aiRunId:RunIdSchema.safeParse(params.get('aiRunId')).data ?? null,
  };
}

export function updateWorkspaceUrl(patch: Record<string,string | null>) {
  const url = new URL(window.location.href);
  for (const [key,value] of Object.entries(patch)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key,value);
  }
  window.history.replaceState(window.history.state,'',url);
  window.dispatchEvent(new Event(EVENT));
}
