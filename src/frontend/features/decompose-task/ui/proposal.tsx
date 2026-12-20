import { useState } from 'react';
import type { SubtaskDraft } from '@/contracts/tasks';
import { priorityLabels } from '@/frontend/entities/task';

export function Proposal({drafts,onConfirm,onCancel,saving = false}: {
  drafts:SubtaskDraft[]; onConfirm(items:SubtaskDraft[]):void; onCancel():void; saving?:boolean;
}) {
  const [items,setItems] = useState(() => drafts.map(draft => ({draft,selected:true,editing:false})));
  const selected = items.filter(item => item.selected);
  const valid = selected.every(({draft}) => draft.title.trim().length > 0);
  function patch(index: number,update: Partial<(typeof items)[number]>) {
    setItems(current => current.map((item,i) => i === index ? {...item,...update} : item));
  }
  return <section className="proposal">
    <h3>Proposed subtasks</h3>
    <p className="muted">Review and select the steps you want to create.</p>
    <ul className="proposal-list">
      {items.map(({draft,selected,editing},index) => <li key={index}>
        <div className="proposal-row">
          <label className="draft-label">
            <input type="checkbox" aria-label={draft.title || "Untitled subtask"} checked={selected} disabled={saving}
              onChange={event => patch(index,{selected:event.target.checked})} />
            <span><strong>{draft.title || 'Untitled subtask'}</strong>
              {!editing && <span className="muted draft-description">{draft.description}</span>}
            </span>
          </label>
          <button className="button compact" type="button" disabled={saving}
            aria-label={editing ? 'Finish editing '+draft.title : 'Edit '+draft.title}
            onClick={() => patch(index,{editing:!editing})}>{editing ? 'Done' : 'Edit'}</button>
        </div>
        {editing && <div className="form draft-editor">
          <label>Title<input maxLength={160} value={draft.title} disabled={saving}
            onChange={event => patch(index,{draft:{...draft,title:event.target.value}})} /></label>
          <label>Description<textarea maxLength={10000} rows={2} value={draft.description} disabled={saving}
            onChange={event => patch(index,{draft:{...draft,description:event.target.value}})} /></label>
          <label>Priority<select value={draft.priority} disabled={saving}
            onChange={event => patch(index,{draft:{...draft,priority:event.target.value as SubtaskDraft['priority']}})}>
            {Object.entries(priorityLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
        </div>}
      </li>)}
    </ul>
    <p className="muted">Nothing is saved until you confirm.</p>
    <div className="actions">
      <button type="button" className="button primary" disabled={saving || !selected.length || !valid}
        onClick={() => onConfirm(selected.map(({draft}) => ({...draft,title:draft.title.trim(),description:draft.description.trim()})))}>
        {saving ? 'Creating…' : `Create ${selected.length} ${selected.length === 1 ? 'subtask' : 'subtasks'}`}
      </button>
      <button type="button" className="button" disabled={saving} onClick={onCancel}>Cancel</button>
    </div>
  </section>;
}
