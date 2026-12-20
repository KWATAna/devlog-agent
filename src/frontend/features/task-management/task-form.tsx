'use client';
import { useRef, useState, type FormEvent } from 'react';
import { CreateTaskSchema, type CreateTaskInput, type TaskResponse } from '@/contracts/tasks';
import { priorityLabels, statusLabels } from '@/frontend/entities/task';
import { messageFor } from '@/frontend/shared/api/http-client';

export function TaskForm({task,onSave,onCancel,busy = false,subtask = false}: {
  task?:TaskResponse; onSave(value:CreateTaskInput):Promise<void>; onCancel():void; busy?:boolean; subtask?:boolean;
}) {
  const [error,setError] = useState('');
  const locked = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || busy) return;
    const raw = Object.fromEntries(new FormData(event.currentTarget));
    const result = CreateTaskSchema.safeParse(raw);
    if (!result.success) {
      setError(result.error.issues[0].path[0] === 'title' ? 'Title is required and must be 160 characters or fewer.' : 'Check the task fields.');
      return;
    }
    locked.current = true;
    setError('');
    try { await onSave(result.data); }
    catch (error) { setError(messageFor(error)); }
    finally { locked.current = false; }
  }
  return <form className="form" onSubmit={submit} noValidate>
    <label>Title<input name="title" defaultValue={task?.title} maxLength={160} required /></label>
    <label>Description<textarea name="description" defaultValue={task?.description} maxLength={10000} rows={4} /></label>
    <div className="form-columns">
      {!subtask && <label>Status<select name="status" defaultValue={task?.status ?? 'todo'}>
        {Object.entries(statusLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>}
      <label>Priority<select name="priority" defaultValue={task?.priority ?? 'medium'}>
        {Object.entries(priorityLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {error && <p className="error-note" role="alert">{error}</p>}
    <div className="actions">
      <button type="submit" className="button primary" disabled={busy}>{busy ? 'Saving…' : subtask ? 'Save subtask' : 'Save task'}</button>
      <button type="button" className="button" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  </form>;
}
