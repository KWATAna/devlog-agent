import { useState } from 'react';
import type { CreateSubtasksRequest, TaskResponse } from '@/contracts/tasks';
import { Decomposition } from '@/frontend/features/decompose-task';
import { PrioritizeTasks } from '@/frontend/features/prioritize-tasks';

export function AiWorkspace({task,runId,onRun,onSelect,createSubtasks}: {
  task?:TaskResponse;runId:string | null;onRun(id:string | null):void;onSelect(id:string):void;
  createSubtasks(input:{parentId:string;body:CreateSubtasksRequest}):Promise<unknown>;
}) {
  const [active,setActive] = useState<'plan'|'breakdown' | null>(null);
  const section = active ?? (task ? 'breakdown' : 'plan');
  return <aside className="ai-workspace" aria-labelledby="ai-title">
    <div className="section-heading"><h2 id="ai-title">AI workspace</h2></div>
    <div className="switcher" role="group" aria-label="AI actions">
      <button aria-pressed={section === 'plan'} type="button" onClick={() => setActive('plan')}>Plan my day</button>
      <button aria-pressed={section === 'breakdown'} type="button" onClick={() => setActive('breakdown')}>Break down task</button>
    </div>
    <div hidden={section !== 'plan'}><PrioritizeTasks onSelect={onSelect} /></div>
    <div hidden={section !== 'breakdown'}>{task && task.parentId === null
      ? <Decomposition key={task.id} task={task} initialRunId={runId} onRun={onRun} createSubtasks={createSubtasks} />
      : <div className="empty"><h3>Select a task</h3><p className="muted">Choose a task from the list to break it down.</p></div>}
    </div>
  </aside>;
}
