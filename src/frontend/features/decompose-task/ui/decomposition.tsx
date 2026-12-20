import { useRef, useState } from 'react';
import type { SubtaskDraft, TaskResponse } from '@/contracts/tasks';
import { taskCode } from '@/frontend/entities/task';
import { Notice } from '@/frontend/shared/ui/feedback';
import { Button } from '@/frontend/shared/ui/shadcn/button';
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
  return <div className="mt-3 grid min-w-0 justify-items-start gap-3" ref={active}>
    <div className="w-full rounded-lg bg-selected px-3 py-2 text-sm font-semibold wrap-anywhere">{taskCode(task.id)} / {task.title}</div>
    {state.error && <Notice>{state.error}</Notice>}
    {save.error && <Notice>{save.error}</Notice>}
    {save.count > 0 && <Notice success>Created {save.count} {save.count === 1 ? 'subtask' : 'subtasks'}.</Notice>}
    {state.pending && <div className="flex flex-wrap items-center gap-2">
      <p role="status" className="text-muted-foreground">Working on the breakdown…</p>
      <Button type="button" variant="outline" onClick={clear}>Cancel</Button>
    </div>}
    {run?.result.type === 'needs_clarification' && <>
      <Clarification key={run.version} questions={run.result.questions} version={run.version} busy={state.pending}
        onSubmit={input => void post('/api/ai/runs/'+run.runId+'/continue',input)} />
      {!state.pending && <Button variant="outline" onClick={restart}>Start over</Button>}
    </>}
    {run?.result.type === 'proposal' && <Proposal key={run.runId} drafts={run.result.subtasks} saving={save.pending}
      onConfirm={items => void confirm(items)} onCancel={() => {
        clear(); request.current = null; setSave({pending:false,error:'',count:0});
      }} />}
    {!state.pending && !run && <div className="grid justify-items-start gap-2.5">
      <h3 className="text-base font-semibold">Turn this task into steps</h3>
      <p className="text-muted-foreground">The agent reads the task and its subtasks, then proposes a plan or asks for details.</p>
      <Button type="button" onClick={restart}>Generate breakdown</Button>
    </div>}
  </div>;
}
