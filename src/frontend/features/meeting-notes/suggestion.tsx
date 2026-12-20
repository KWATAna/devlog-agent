import { Link2 } from 'lucide-react';
import type { NoteSuggestion } from '@/contracts/notes';
import { priorityLabels, statusLabels, taskCode } from '@/frontend/entities/task';
import { Checkbox } from '@/frontend/shared/ui/shadcn/checkbox';

export function NoteTaskLink({task,onSelect}: {
  task:{id:string;title:string};onSelect(id:string):void;
}) {
  return <a className="rounded-sm text-primary underline decoration-primary/65 underline-offset-2 hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
    href={'?taskId='+task.id} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onSelect(task.id);
    }}>{taskCode(task.id)} · {task.title}</a>;
}

const labels = {mark_done:'Mark as done',create_task:'Create task',create_subtask:'Create subtask',existing:'Existing task'};

export function Suggestion({item,checked,busy,onToggle,onSelect}: {
  item:NoteSuggestion;checked:boolean;busy:boolean;onToggle():void;onSelect(id:string):void;
}) {
  return <li className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-3 rounded-lg border border-input bg-card p-3 text-sm @min-[450px]:p-4">
    {item.kind === 'existing'
      ? <Link2 className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />
      : <Checkbox className="mt-0.5" aria-label={item.title} checked={checked} disabled={busy} onCheckedChange={onToggle} />}
    <div className="grid min-w-0 gap-1 wrap-anywhere">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        <span>{labels[item.kind]}</span>
        {item.needsReview && <strong className="font-medium text-foreground">Needs review</strong>}
      </div>
      <strong className="font-semibold">{item.kind === 'create_subtask' || item.kind === 'create_task'
        ? item.title : <NoteTaskLink task={item.task} onSelect={onSelect} />}</strong>
      {item.kind === 'create_task' && <p className="text-muted-foreground">To do · {priorityLabels[item.priority]} priority</p>}
      {item.kind === 'create_subtask' && <p className="text-muted-foreground">Under <NoteTaskLink task={item.task} onSelect={onSelect} /></p>}
      {item.kind === 'mark_done' && <p className="text-muted-foreground">{statusLabels[item.task.status]} → Done</p>}
      <blockquote className="mt-0.5 whitespace-pre-wrap italic">“{item.quote}”</blockquote>
    </div>
  </li>;
}
