import type { TaskResponse } from '@/contracts/tasks';

export const statusLabels = {'todo':'To do','in-progress':'In progress','done':'Done'};
export const priorityLabels = {low:'Low',medium:'Medium',high:'High'};
const formatter = new Intl.DateTimeFormat('en',{month:'short',day:'numeric',timeZone:'UTC'});
export const taskDate = (date: string) => formatter.format(new Date(date));

export function TaskTags({task}: {task: Pick<TaskResponse,'status'|'priority'>}) {
  return <>
    <span className={`badge badge-${task.status}`}>{statusLabels[task.status]}</span>
    <span className={`badge badge-${task.priority}`}>{priorityLabels[task.priority]}</span>
  </>;
}
