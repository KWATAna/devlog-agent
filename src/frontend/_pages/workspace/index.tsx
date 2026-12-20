'use client';

import { useCallback, useRef, useState, type CSSProperties } from 'react';
import type { CreateTaskInput, TaskResponse } from '@/contracts/tasks';
import { useTask } from '@/frontend/entities/task';
import { TaskForm, useTaskMutations } from '@/frontend/features/task-management';
import { batchRequest } from '@/frontend/shared/api/batch-request';
import { ApiError, messageFor } from '@/frontend/shared/api/http-client';
import { PanelRight, Plus } from 'lucide-react';
import { cn } from '@/frontend/shared/lib/utils';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Empty, Notice } from '@/frontend/shared/ui/feedback';
import { Dialog } from '@/frontend/shared/ui/dialog';
import { AiWorkspace } from '@/frontend/widgets/ai-workspace';
import { TaskDetails } from '@/frontend/widgets/task-details';
import { TaskList } from '@/frontend/widgets/task-list';
import { DEFAULT_SIDEBAR_SHARE, SidebarResize } from './sidebar-resize';
import { updateWorkspaceUrl, useWorkspaceUrl } from './workspace-url';

type Modal = {type:'new'} | {type:'edit'|'delete'|'child';task:TaskResponse};
function selectTask(id: string | null) {
  const selected = new URLSearchParams(window.location.search).get('taskId');
  if (selected !== id) updateWorkspaceUrl({taskId:id,aiRunId:null});
}

export function WorkspacePage() {
  const {query,taskId,aiRunId,aiTab} = useWorkspaceUrl();
  const detail = useTask(taskId);
  const currentDetail = detail.error instanceof ApiError && detail.error.status === 404 ? undefined : detail.data;
  const mutations = useTaskMutations();
  const [sidebarOpen,setSidebarOpen] = useState(true);
  const [sidebarShare,setSidebarShare] = useState(DEFAULT_SIDEBAR_SHARE);
  const [animateSidebar,setAnimateSidebar] = useState(false);

  function showSidebar(open: boolean, moveFocus = true) {
    setAnimateSidebar(true);
    setSidebarOpen(open);
    if (moveFocus) {
      requestAnimationFrame(() => document.getElementById(open ? 'close-ai-workspace' : 'open-ai-workspace')?.focus());
    }
  }
  function openTask(id: string) {
    selectTask(id);
    if (!sidebarOpen) showSidebar(true,false);
  }
  const searchTasks = useCallback((q: string) => updateWorkspaceUrl({q:q || null}),[]);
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
    <header className="flex min-h-14 items-center gap-2 border-b px-3 py-1.5 sm:gap-6 sm:px-[1.5vw]">
      <span className="text-2xl font-bold tracking-tight">DevLog</span>
      <span className="rounded-md bg-selected px-2.5 py-1 font-semibold text-accent-foreground">Tasks</span>
      <div className="ml-auto flex gap-2">
        <Button variant="outline" className={cn("px-2.5 sm:px-4",sidebarOpen && "hidden")} type="button" id="open-ai-workspace" hidden={sidebarOpen}
          aria-controls="ai-workspace" aria-expanded={sidebarOpen} aria-label="Open AI workspace" onClick={() => showSidebar(true)}>
          <PanelRight aria-hidden="true" /><span className="hidden sm:inline">AI workspace</span>
        </Button>
        <Button className="px-2.5 sm:px-3" type="button" onClick={() => setModal({type:'new'})}>
          <Plus aria-hidden="true" /> New task
        </Button>
      </div>
    </header>
    <main className={cn(
      "relative grid min-h-[calc(100dvh-3.5rem)] grid-cols-[minmax(0,1fr)] content-start items-start min-[961px]:content-stretch min-[961px]:grid-cols-[minmax(0,1fr)_minmax(0,var(--sidebar-track))]",
      animateSidebar && "motion-safe:min-[961px]:transition-[grid-template-columns] motion-safe:min-[961px]:duration-200 motion-safe:min-[961px]:ease-out")}
      style={{'--sidebar-size':`${sidebarShare}%`,'--sidebar-track':sidebarOpen ? `${sidebarShare}%` : '0%'} as CSSProperties}>
      <div className={cn("@container min-w-0 px-3 pt-3.5 pb-4 sm:px-[1.5vw] sm:pt-5",
        sidebarOpen && "min-[961px]:pr-3")}>
        <TaskList query={query} selected={taskId} onSelect={openTask}
          onSearch={searchTasks} onFilter={value => updateWorkspaceUrl({status:value.status ?? null,sort:value.sort,order:value.order})} />
        {taskId && detail.isPending && <div className="mt-4"><Empty><p role="status">Loading task…</p></Empty></div>}
        {taskId && detail.isError && <Notice>{messageFor(detail.error)}</Notice>}
        {currentDetail && <TaskDetails detail={currentDetail}
          onEdit={task => setModal({type:'edit',task})} onDelete={task => setModal({type:'delete',task})}
          onAddSubtask={() => setModal({type:'child',task:currentDetail.task})} onSelect={openTask} />}
      </div>
      {sidebarOpen && <SidebarResize share={sidebarShare} onChange={share => {
        setAnimateSidebar(false);
        setSidebarShare(share);
      }} />}
      <div inert={!sidebarOpen} className={cn(
        "grid min-w-0 self-stretch overflow-hidden min-[961px]:grid-rows-[1fr]",
        "motion-safe:transition-[grid-template-rows,opacity,visibility] motion-safe:duration-200 motion-safe:ease-out",
        sidebarOpen ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0",
      )}>
        <div className="min-h-0 min-w-0 overflow-hidden">
          <AiWorkspace active={aiTab} onTab={tab => updateWorkspaceUrl({aiTab:tab})} selected={taskId} onClose={() => showSidebar(false)} task={currentDetail?.task}
            runId={aiRunId} onRun={onRun} onSelect={openTask} createSubtasks={mutations.createSubtasks.mutateAsync} />
        </div>
      </div>
    </main>
    {modal?.type === 'delete' && <Dialog title="Delete task?" onClose={closeModal} busy={busy}>
      <p>Delete <strong>{modal.task.title}</strong>{modal.task.parentId ? '?' : ' and any subtasks?'}</p>
      {deleteError && <Notice>{deleteError}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={closeModal} disabled={busy}>Cancel</Button>
        <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove(modal.task)}>
          {busy ? 'Deleting…' : 'Delete task'}
        </Button>
      </div>
    </Dialog>}
    {modal && modal.type !== 'delete' && <Dialog
      title={modal.type === 'new' ? 'New task' : modal.type === 'child' ? 'New subtask' : 'Edit task'} onClose={closeModal} busy={busy}>
      <TaskForm task={modal.type === 'edit' ? modal.task : undefined} subtask={modal.type === 'child'} onSave={save}
        onCancel={closeModal} busy={busy} />
    </Dialog>}
  </>;
}
