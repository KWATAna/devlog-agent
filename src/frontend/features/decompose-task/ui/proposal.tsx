import { useId, useState } from 'react';
import { Check, ChevronDown, Info, Pencil } from 'lucide-react';
import type { SubtaskDraft } from '@/contracts/tasks';
import { priorityLabels } from '@/frontend/entities/task';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Checkbox } from '@/frontend/shared/ui/shadcn/checkbox';
import { Input } from '@/frontend/shared/ui/shadcn/input';
import { Textarea } from '@/frontend/shared/ui/shadcn/textarea';
import { NativeSelect, NativeSelectOption } from '@/frontend/shared/ui/shadcn/native-select';

export function Proposal({drafts,onConfirm,onCancel,saving = false}: {
  drafts:SubtaskDraft[]; onConfirm(items:SubtaskDraft[]):void; onCancel():void; saving?:boolean;
}) {
  const fieldBase = useId();
  const initialItems = () => drafts.map(draft => ({draft,selected:true,editing:false}));
  const [items,setItems] = useState(initialItems);
  const selected = items.filter(item => item.selected);
  const valid = selected.every(({draft}) => draft.title.trim().length > 0);
  function patch(index: number,update: Partial<(typeof items)[number]>) {
    setItems(current => current.map((item,i) => i === index ? {...item,...update} : item));
  }
  return <section className="grid w-full justify-items-start gap-3">
    <ol className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2.5 text-xs"
      aria-label="Completed breakdown steps">
      {['Task read','Context reviewed','Proposal ready'].map(step => <li key={step} className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-green-700 text-white"><Check className="size-3.5" /></span>{step}
      </li>)}
    </ol>
    <div className="mt-1">
      <h3 className="mb-1 text-lg font-bold tracking-tight">Proposed subtasks</h3>
      <p className="text-muted-foreground">Review the suggested steps, edit any details, and select which subtasks to create under this task.</p>
    </div>
    <ul className="w-full divide-y rounded-lg border bg-card">
      {items.map(({draft,selected,editing},index) => <li key={index} className="px-3 py-2.5 wrap-anywhere">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Checkbox id={fieldBase+index} className="size-6 cursor-pointer sm:size-5 rounded-md border-input" checked={selected} disabled={saving}
              onCheckedChange={checked => patch(index,{selected:checked === true})} />
            <div className="min-w-0">
              <label htmlFor={fieldBase+index} className="cursor-pointer font-semibold">{draft.title || 'Untitled subtask'}</label>
              {!editing && <span className="block whitespace-pre-wrap text-muted-foreground">{draft.description}</span>}
            </div>
          </div>
          <Button variant="outline" size="icon" type="button" disabled={saving}
            aria-label={editing ? 'Done editing '+draft.title : 'Edit '+draft.title}
            onClick={() => patch(index,{editing:!editing})}>{editing ? <Check /> : <Pencil />}</Button>
        </div>
        {editing && <div className="mt-3 grid gap-2">
          <label className="grid gap-1">Title<Input maxLength={160} value={draft.title} disabled={saving}
            onChange={event => patch(index,{draft:{...draft,title:event.target.value}})} /></label>
          <label className="grid gap-1">Description<Textarea maxLength={10000} rows={2} value={draft.description} disabled={saving}
            onChange={event => patch(index,{draft:{...draft,description:event.target.value}})} /></label>
          <label className="grid gap-1">Priority<NativeSelect value={draft.priority} disabled={saving}
            onChange={event => patch(index,{draft:{...draft,priority:event.target.value as SubtaskDraft['priority']}})}>
            {Object.entries(priorityLabels).map(([value,label]) => <NativeSelectOption value={value} key={value}>{label}</NativeSelectOption>)}
          </NativeSelect></label>
        </div>}
      </li>)}
    </ul>
    <p className="mt-1 flex items-center gap-2"><Info className="size-4 shrink-0" />Nothing is saved until you confirm.</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="lg"  disabled={saving || !selected.length || !valid}
        onClick={() => onConfirm(selected.map(({draft}) => ({...draft,title:draft.title.trim(),description:draft.description.trim()})))}>
        {saving ? 'Creating…' : `Create ${selected.length} ${selected.length === 1 ? 'subtask' : 'subtasks'}`}
      </Button>
      <Button type="button" variant="outline" size="lg" disabled={saving} onClick={onCancel}>Cancel</Button>
    </div>
    <details className="group mt-2 w-full rounded-lg border border-input bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        Refine this proposal<ChevronDown className="size-4 group-open:rotate-180" />
      </summary>
      <div className="flex flex-wrap gap-2 px-3 pb-2.5">
        <Button variant="outline" size="sm" type="button" disabled={saving}
          onClick={() => setItems(current => current.map(item => ({...item,selected:true})))}>Select all</Button>
        <Button variant="outline" size="sm" type="button" disabled={saving}
          onClick={() => setItems(initialItems())}>Reset drafts</Button>
      </div>
    </details>
  </section>;
}
