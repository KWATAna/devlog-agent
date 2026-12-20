import type { TaskDetailResponse, TaskResponse } from '@/contracts/tasks';
import { TaskTags } from '@/frontend/entities/task';

export function TaskDetails({detail,onEdit,onDelete,onAddSubtask}: {
  detail:TaskDetailResponse; onEdit(task:TaskResponse):void; onDelete(task:TaskResponse):void; onAddSubtask():void;
}) {
  const {task,children} = detail;
  return <section className="detail panel" aria-label="Task details">
    <div className="section-heading">
      <h2>{task.title}</h2>
      <div className="actions">
        <button type="button" className="button" onClick={() => onEdit(task)}>Edit</button>
        <button type="button" className="button" onClick={() => onDelete(task)}>Delete</button>
      </div>
    </div>
    <div className="actions"><TaskTags task={task} /></div>
    <h3>Description</h3>
    <p className={task.description ? 'description' : 'muted'}>{task.description || 'No description.'}</p>
    {task.parentId === null && <div className="subtasks">
      <div className="section-heading">
        <h3>Subtasks</h3>
        <button type="button" className="button compact" onClick={onAddSubtask}>Add subtask</button>
      </div>
      {children.length ? <ul className="child-list">
        {children.map(child => <li key={child.id}>
          <div><strong>{child.title}</strong><p className="description muted">{child.description}</p>
            <div className="actions"><TaskTags task={child} /></div>
          </div>
          <div className="actions">
            <button type="button" className="button compact" aria-label={'Edit '+child.title} onClick={() => onEdit(child)}>Edit</button>
            <button type="button" className="button compact" aria-label={'Delete '+child.title} onClick={() => onDelete(child)}>Delete</button>
          </div>
        </li>)}
      </ul> : <div className="empty inset"><h3>No subtasks yet</h3><p className="muted">Add a subtask or generate a breakdown in the AI workspace.</p></div>}
    </div>}
  </section>;
}
