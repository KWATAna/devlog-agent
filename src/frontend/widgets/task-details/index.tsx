import { ListChecks, Pencil, Trash2 } from 'lucide-react';
import type { TaskDetailResponse, TaskResponse } from '@/contracts/tasks';
import { ParentTaskLink, TaskTags, taskCode } from '@/frontend/entities/task';
import { cn } from '@/frontend/shared/lib/utils';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Card } from '@/frontend/shared/ui/shadcn/card';
import { Empty } from '@/frontend/shared/ui/feedback';

export function TaskDetails({detail,onEdit,onDelete,onAddSubtask,onSelect}: {
  detail:TaskDetailResponse; onEdit(task:TaskResponse):void; onDelete(task:TaskResponse):void; onAddSubtask():void; onSelect(id:string):void;
}) {
  const {task,children} = detail;
  return <section aria-label="Task details" className="mt-4">
    <Card className="gap-0 px-3 py-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg leading-tight font-bold tracking-tight wrap-anywhere sm:text-xl">
          <span className="mr-2 inline-block text-xs text-muted-foreground" aria-hidden="true">{taskCode(task.id)}</span>{task.title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => onEdit(task)}><Pencil />Edit</Button>
          <Button type="button" variant="outline" onClick={() => onDelete(task)}><Trash2 />Delete</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2"><TaskTags task={task} /></div>
      {task.parentId && <ParentTaskLink id={task.parentId} onOpen={onSelect} />}
      <h3 className="mt-3 mb-1 text-base font-semibold">Description</h3>
      <p className={cn('whitespace-pre-wrap wrap-anywhere',!task.description && 'text-muted-foreground')}>
        {task.description || 'No description.'}
      </p>
      {task.parentId === null && <div className="mt-4 border-t pt-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Subtasks</h3>
          <Button type="button" variant="outline" size="sm" onClick={onAddSubtask}>Add subtask</Button>
        </div>
        {children.length ? <ul className="divide-y rounded-lg border">
          {children.map(child => <li key={child.id} className="flex flex-wrap justify-between gap-2 p-2.5 wrap-anywhere">
            <div className="min-w-0">
              <Button type="button" variant="link" className="h-auto justify-start p-0 text-left whitespace-normal"
                onClick={() => onSelect(child.id)}>{child.title}</Button>
              <p className="whitespace-pre-wrap text-muted-foreground">{child.description}</p>
              <div className="flex flex-wrap items-center gap-2"><TaskTags task={child} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" aria-label={'Edit '+child.title} onClick={() => onEdit(child)}><Pencil />Edit</Button>
              <Button type="button" variant="outline" size="sm" aria-label={'Delete '+child.title} onClick={() => onDelete(child)}><Trash2 />Delete</Button>
            </div>
          </li>)}
        </ul> : <Empty className="min-h-28 border-dashed border-input">
          <ListChecks className="size-6 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-base font-semibold">No subtasks yet</h3>
          <p className="text-muted-foreground">Add a subtask or generate a breakdown in the AI workspace.</p>
        </Empty>}
      </div>}
    </Card>
  </section>;
}
