'use client';
import { useRef, useState, type FormEvent } from 'react';
import { CreateTaskSchema, type CreateTaskInput, type TaskResponse } from '@/contracts/tasks';
import { priorityLabels, statusLabels } from '@/frontend/entities/task';
import { Notice } from '@/frontend/shared/ui/feedback';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Input } from '@/frontend/shared/ui/shadcn/input';
import { Textarea } from '@/frontend/shared/ui/shadcn/textarea';
import { NativeSelect, NativeSelectOption } from '@/frontend/shared/ui/shadcn/native-select';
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
  return <form className="grid w-full gap-2.5" onSubmit={submit} noValidate>
    <label className="grid gap-1 text-sm font-medium">Title<Input name="title" defaultValue={task?.title} maxLength={160} required /></label>
    <label className="grid gap-1 text-sm font-medium">Description<Textarea className="min-h-20 resize-y" name="description" defaultValue={task?.description} maxLength={10000} rows={4} /></label>
    <div className="grid gap-2.5 sm:grid-cols-2">
      {!subtask && <label className="grid gap-1 text-sm font-medium">Status<NativeSelect name="status" defaultValue={task?.status ?? 'todo'}>
        {Object.entries(statusLabels).map(([value,label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
      </NativeSelect></label>}
      <label className="grid gap-1 text-sm font-medium">Priority<NativeSelect name="priority" defaultValue={task?.priority ?? 'medium'}>
        {Object.entries(priorityLabels).map(([value,label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
      </NativeSelect></label>
    </div>
    {error && <Notice>{error}</Notice>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy}>{busy ? 'Saving…' : subtask ? 'Save subtask' : 'Save task'}</Button>
      <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
    </div>
  </form>;
}
