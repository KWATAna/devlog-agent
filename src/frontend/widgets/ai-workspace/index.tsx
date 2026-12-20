import { X } from 'lucide-react';
import type { CreateSubtasksRequest, TaskResponse } from '@/contracts/tasks';
import { ParentTaskLink } from '@/frontend/entities/task';
import { Decomposition } from '@/frontend/features/decompose-task';
import { MeetingNotes } from '@/frontend/features/meeting-notes';
import { StatusUpdate } from '@/frontend/features/status-update';
import { PrioritizeTasks } from '@/frontend/features/prioritize-tasks';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Empty } from '@/frontend/shared/ui/feedback';

const tabs = [['plan','Plan my day'],['breakdown','Break down task'],['status','Status update'],['notes','Notes']] as const;

type AiTab = typeof tabs[number][0];

export function AiWorkspace({task,runId,onRun,onSelect,createSubtasks,selected,onClose,active,onTab}: {
  active:AiTab | null;onTab(tab:AiTab):void;
  selected:string | null;onClose():void;task?:TaskResponse;runId:string | null;onRun(id:string | null):void;onSelect(id:string):void;
  createSubtasks(input:{parentId:string;body:CreateSubtasksRequest}):Promise<unknown>;
}) {
  const section = active ?? (task ? 'breakdown' : 'plan');
  return <aside className="@container h-full min-w-0 border-t px-3 pt-3.5 pb-4 sm:px-[1.5vw] sm:pt-5 min-[961px]:border-t-0 min-[961px]:border-l"
    id="ai-workspace" aria-labelledby="ai-title">
    <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
      <h2 id="ai-title" className="text-2xl leading-tight font-bold tracking-tight">AI workspace</h2>
      <Button id="close-ai-workspace" variant="ghost" size="icon" type="button"
        aria-label="Close AI workspace" title="Close AI workspace" onClick={onClose}><X /></Button>
    </div>
    <div className="flex flex-wrap gap-1 border-b" role="group" aria-label="AI actions">
      {tabs.map(([id,label]) => <Button key={id} aria-pressed={section === id} type="button" variant="outline"
        className="h-11 rounded-b-none border-b-0 px-2.5 text-sm sm:h-10 aria-pressed:border-selected aria-pressed:bg-selected aria-pressed:font-semibold aria-pressed:text-accent-foreground aria-pressed:shadow-[inset_0_-3px_var(--primary)] sm:px-4"
        onClick={() => onTab(id)}>{label}</Button>)}
    </div>
    <div hidden={section !== 'plan'}><PrioritizeTasks selected={selected} onSelect={onSelect} /></div>
    <div hidden={section !== 'status'}><StatusUpdate active={section === 'status'} /></div>
    <div hidden={section !== 'notes'}><MeetingNotes onSelect={onSelect} /></div>
    <div hidden={section !== 'breakdown'}>{task && task.parentId === null
      ? <Decomposition key={task.id} task={task} initialRunId={runId} onRun={onRun} createSubtasks={createSubtasks} />
      : <Empty className="mt-3">
        {task?.parentId ? <>
          <h3 className="text-base font-semibold">Break down the parent task</h3>
          <ParentTaskLink id={task.parentId} onOpen={onSelect} />
        </> : <>
          <h3 className="text-base font-semibold">Select a task</h3>
          <p className="text-muted-foreground">Choose a task from the list to break it down.</p>
        </>}
      </Empty>}
    </div>
  </aside>;
}
