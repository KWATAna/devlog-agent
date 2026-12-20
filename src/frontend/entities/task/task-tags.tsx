import type { TaskResponse } from '@/contracts/tasks';
import { Badge } from '@/frontend/shared/ui/shadcn/badge';

export const statusLabels = {'todo':'To do','in-progress':'In progress','done':'Done'};
export const priorityLabels = {low:'Low',medium:'Medium',high:'High'};
const formatter = new Intl.DateTimeFormat('en',{month:'short',day:'numeric',timeZone:'UTC'});
export { taskCode } from '@/contracts/task-code';
export const taskDate = (date: string) => formatter.format(new Date(date));

const tones = {
  todo:'bg-secondary text-foreground',
  'in-progress':'bg-[#383756] text-[#cdcdff]',
  done:'bg-ok-surface text-ok',
  low:'bg-ok-surface text-ok',
  medium:'bg-[#453823] text-[#ffe0a5]',
  high:'bg-[#503037] text-[#ffc0c5]',
};

export function TaskTags({task}: {task: Pick<TaskResponse,'status'|'priority'>}) {
  const badge = 'justify-self-start rounded-md px-2 py-0.5 text-xs';
  return <>
    <Badge className={badge+' '+tones[task.status]}>{statusLabels[task.status]}</Badge>
    <Badge className={badge+' '+tones[task.priority]}>{priorityLabels[task.priority]}</Badge>
  </>;
}
