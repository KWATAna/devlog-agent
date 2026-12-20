import { CalendarDays, CornerDownRight } from 'lucide-react';
import type { TaskResponse } from '@/contracts/tasks';
import { cn } from '@/frontend/shared/lib/utils';
import { TaskTags, taskCode, taskDate } from './task-tags';

export function ParentTaskLink({id,onOpen}: {id:string;onOpen(id:string):void}) {
  const key = taskCode(id);
  return <a href={'?taskId='+id} aria-label={'Open parent task '+key}
    className="inline-flex min-h-8 items-center gap-1.5 rounded-sm text-xs text-muted-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-6"
    onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onOpen(id);
    }}>
    <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0" />
    Subtask of <span className="font-medium text-primary">{key}</span>
  </a>;
}

export function TaskSummary({task,selected,onOpen,showDate = false}: {
  task:TaskResponse;selected?:boolean;onOpen(id:string):void;showDate?:boolean;
}) {
  return <div className={cn('min-w-0',selected && 'bg-selected shadow-[inset_3px_0_var(--primary)]')}>
    <button type="button" aria-pressed={selected} onClick={() => onOpen(task.id)}
      className={cn('grid min-h-11 w-full cursor-pointer items-center gap-x-2 gap-y-1 rounded-sm px-3 py-1.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:min-h-10',
        showDate
          ? 'grid-cols-[auto_auto_minmax(0,1fr)] @min-[565px]:grid-cols-[6rem_minmax(0,1fr)_6.5rem_4.25rem_4.25rem]'
          : 'grid-cols-[auto_minmax(0,1fr)] @min-[520px]:grid-cols-[5.75rem_minmax(0,1fr)_6rem_4rem]')}>
      <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{taskCode(task.id)}</span>
      <strong className={cn('min-w-0 text-sm wrap-anywhere',showDate && 'col-span-2 @min-[565px]:col-span-1')}>{task.title}</strong>
      <TaskTags task={task} />
      {showDate && <time className="inline-flex items-center justify-self-end gap-1 whitespace-nowrap text-xs text-muted-foreground"
        dateTime={task.createdAt}>
        <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="sr-only">Created </span>{taskDate(task.createdAt)}
      </time>}
    </button>
    {task.parentId && <div className="px-3 @min-[565px]:pl-29">
      <ParentTaskLink id={task.parentId} onOpen={onOpen} />
    </div>}
  </div>;
}
