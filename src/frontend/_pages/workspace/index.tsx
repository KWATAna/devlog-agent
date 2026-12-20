'use client';

import { useCallback, useRef, useState } from 'react';
import type { CreateTaskInput, TaskResponse } from '@/contracts/tasks';
import { useTask } from '@/frontend/entities/task';
import { TaskForm, useTaskMutations } from '@/frontend/features/task-management';
import { batchRequest } from '@/frontend/shared/api/batch-request';
import { messageFor } from '@/frontend/shared/api/http-client';
import { Dialog } from '@/frontend/shared/ui/dialog';
import { AiWorkspace } from '@/frontend/widgets/ai-workspace';
import { TaskDetails } from '@/frontend/widgets/task-details';
import { TaskList } from '@/frontend/widgets/task-list';
import { updateWorkspaceUrl, useWorkspaceUrl } from './workspace-url';

type Modal = {type:'new'} | {type:'edit'|'delete'|'child';task:TaskResponse};
function selectTask(id: string | null) {
  const selected = new URLSearchParams(window.location.search).get('taskId');
  if (selected !== id) updateWorkspaceUrl({taskId:id,aiRunId:null});
}

export function WorkspacePage() {
  const {query,taskId,aiRunId} = useWorkspaceUrl();
  const detail = useTask(taskId);
  const mutations = useTaskMutations();
  const [modal,setModal] = useState<Modal | null>(null);
  const [deleteError,setDeleteError] = useState('');
  const batch = useRef<{key:string;id:string} | null>(null);

  const onRun = useCallback((id: string | null) => {
    if (new URLSearchParams(window.location.search).get('taskId') === taskId) {
      updateWorkspaceUrl({aiRunId:id});
    }
  },[taskId]);
  const busy = mutations.create.isPending || mutations.remove.isPending || mutations.update.isPending || mutations.createSubtasks.isPending;
  function closeModal() {
    setModal(null);
    setDeleteError('');
    batch.current = null;
  }
  async function save(value: CreateTaskInput) {
    if (!modal) return;
    if (modal.type === 'edit') {
      await mutations.update.mutateAsync({id:modal.task.id,patch:value});
    } else if (modal.type === 'child') {
      const draft = {title:value.title,description:value.description,priority:value.priority};
      const attempt = batchRequest([draft],batch.current);
      batch.current = attempt;
      await mutations.createSubtasks.mutateAsync({parentId:modal.task.id,body:{requestId:attempt.id,items:[draft]}});
    } else if (modal.type === 'new') {
      const {task} = await mutations.create.mutateAsync(value);
      if (query.status && query.status !== task.status) updateWorkspaceUrl({status:null});
      selectTask(task.id);
    }
    closeModal();
  }
  async function remove(task: TaskResponse) {
    setDeleteError('');
    try {
      await mutations.remove.mutateAsync(task);
      if (task.id === taskId) selectTask(task.parentId);
      closeModal();
    } catch (error) { setDeleteError(messageFor(error)); }
  }

  return <>
    <header className="topbar">
      <span className="brand">DevLog</span>
      <span className="nav-current">Tasks</span>
      <button className="button primary new-task" type="button" onClick={() => setModal({type:'new'})}>
        <span aria-hidden="true" className="plus">+</span> New task
      </button>
    </header>
    <main className="workspace">
      <div className="tasks-workspace">
        <TaskList query={query} selected={taskId} onSelect={selectTask}
          onFilter={value => updateWorkspaceUrl({status:value.status ?? null,sort:value.sort,order:value.order})} />
        {taskId && detail.isPending && <p className="empty" role="status">Loading task…</p>}
        {taskId && detail.isError && <p className="error-note" role="alert">{messageFor(detail.error)}</p>}
        {detail.data && <TaskDetails detail={detail.data}
          onEdit={task => setModal({type:'edit',task})} onDelete={task => setModal({type:'delete',task})}
          onAddSubtask={() => setModal({type:'child',task:detail.data.task})} />}
      </div>
      <AiWorkspace task={detail.data?.task} runId={aiRunId} onRun={onRun} onSelect={selectTask}
        createSubtasks={mutations.createSubtasks.mutateAsync} />
    </main>
    {modal?.type === 'delete' && <Dialog title="Delete task?" onClose={closeModal} busy={busy}>
      <p>Delete <strong>{modal.task.title}</strong>{modal.task.parentId ? '?' : ' and any subtasks?'}</p>
      {deleteError && <p role="alert" className="error-note">{deleteError}</p>}
      <div className="actions">
        <button type="button" className="button" onClick={closeModal} disabled={busy}>Cancel</button>
        <button type="button" className="button danger" disabled={busy} onClick={() => void remove(modal.task)}>
          {busy ? 'Deleting…' : 'Delete task'}
        </button>
      </div>
    </Dialog>}
    {modal && modal.type !== 'delete' && <Dialog
      title={modal.type === 'new' ? 'New task' : modal.type === 'child' ? 'New subtask' : 'Edit task'} onClose={closeModal} busy={busy}>
      <TaskForm task={modal.type === 'edit' ? modal.task : undefined} subtask={modal.type === 'child'} onSave={save}
        onCancel={closeModal} busy={busy} />
    </Dialog>}
  </>;
}
