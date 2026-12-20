import { useRef, useState } from 'react';
import type { SubtaskDraft, TaskResponse } from '@/contracts/tasks';
import { batchRequest } from '@/frontend/shared/api/batch-request';
import { messageFor } from '@/frontend/shared/api/http-client';
import { useDecomposition } from '../model/use-decomposition';
import { Clarification } from './clarification';
import { Proposal } from './proposal';

export function Decomposition({task,initialRunId,onRun,createSubtasks}: {
  task:TaskResponse; initialRunId:string | null; onRun(id:string | null):void;
  createSubtasks(input:{parentId:string;body:{requestId:string;items:SubtaskDraft[]}}):Promise<unknown>;
}) {
  const {state,clear,post} = useDecomposition(task.id,initialRunId,onRun);
  const [save,setSave] = useState({pending:false,error:'',count:0});
  const request = useRef<{key:string;id:string} | null>(null);
  const saving = useRef(false);
  const active = useRef<HTMLDivElement>(null);
  const run = state.result;
  async function confirm(items: SubtaskDraft[]) {
    if (saving.current) return;
    saving.current = true;
    const attempt = batchRequest(items,request.current);
    request.current = attempt;
    setSave({pending:true,error:'',count:0});
    try {
      await createSubtasks({parentId:task.id,body:{items,requestId:attempt.id}});
      if (active.current) {
        clear();
        setSave({pending:false,error:'',count:items.length});
      }
    } catch (error) {
      setSave({pending:false,error:messageFor(error),count:0});
    } finally { saving.current = false; }
  }
  function restart() {
    setSave({pending:false,error:'',count:0});
    request.current = null;
    clear();
    void post('/api/ai/decompose',{taskId:task.id});
  }
  return <div className="ai-content" ref={active}>
    <div className="task-context">{task.title}</div>
    {state.error && <p className="error-note" role="alert">{state.error}</p>}
    {save.error && <p className="error-note" role="alert">{save.error}</p>}
    {save.count > 0 && <p className="success-note" role="status">Created {save.count} {save.count === 1 ? 'subtask' : 'subtasks'}.</p>}
    {state.pending && <div className="actions">
      <p role="status" className="muted">Working on the breakdown…</p>
      <button type="button" className="button" onClick={clear}>Cancel</button>
    </div>}
    {run?.result.type === 'needs_clarification' && <>
      <Clarification key={run.version} questions={run.result.questions} version={run.version} busy={state.pending}
        onSubmit={input => void post('/api/ai/runs/'+run.runId+'/continue',input)} />
      {!state.pending && <button className="button" onClick={restart}>Start over</button>}
    </>}
    {run?.result.type === 'proposal' && <Proposal key={run.runId} drafts={run.result.subtasks} saving={save.pending}
      onConfirm={items => void confirm(items)} onCancel={() => {
        clear(); request.current = null; setSave({pending:false,error:'',count:0});
      }} />}
    {!state.pending && !run && <div className="empty-prompt">
      <h3>Turn this task into steps</h3>
      <p className="muted">The agent reads the task and its subtasks, then proposes a plan or asks for details.</p>
      <button type="button" className="button primary" onClick={restart}>Generate breakdown</button>
    </div>}
  </div>;
}
