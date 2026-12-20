import type { TaskListQuery } from '@/contracts/tasks';
import { TaskTags, statusLabels, taskDate, useTasks } from '@/frontend/entities/task';

export function TaskList({query,selected,onFilter,onSelect}: {
  query:TaskListQuery;selected:string | null;
  onFilter(query:TaskListQuery):void;onSelect(id:string):void;
}) {
  const {data,isPending,isError,refetch} = useTasks(query);
  return <section aria-labelledby="task-list-title">
    <div className="section-heading">
      <h1 id="task-list-title">Tasks</h1>
      <div className="filters">
        <label><span className="sr-only">Status filter</span>
          <select value={query.status ?? ''} onChange={event => onFilter({...query,status:(event.target.value || undefined) as TaskListQuery['status']})}>
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label><span className="sr-only">Sort tasks</span>
          <select value={query.sort} onChange={event => onFilter({...query,sort:event.target.value as TaskListQuery['sort']})}>
            <option value="createdAt">Sort: Created</option><option value="priority">Sort: Priority</option>
          </select>
        </label>
        <button className="button compact" type="button" aria-label={query.order === 'desc' ? 'Switch to ascending sort' : 'Switch to descending sort'}
          onClick={() => onFilter({...query,order:query.order === 'desc' ? 'asc' : 'desc'})}>{query.order === 'desc' ? '↓' : '↑'}</button>
      </div>
    </div>
    {isPending && <p className="empty" role="status">Loading tasks…</p>}
    {isError && <div className="empty"><p role="alert">Could not load tasks.</p><button type="button" className="button" onClick={() => void refetch()}>Retry</button></div>}
    {data?.tasks.length === 0 && <div className="empty">
      <h3>{query.status ? 'No tasks match this status' : 'No tasks yet'}</h3>
      <p className="muted">{query.status ? 'Choose another status to see more tasks.' : 'Create a task to get started.'}</p>
    </div>}
    {!!data?.tasks.length && <div className="task-table">
      <div className="task-columns" aria-hidden="true"><span>Task</span><span>Status</span><span>Priority</span><span>Created</span></div>
      <ul>
        {data.tasks.map(task => <li key={task.id}>
          <button type="button" className="task-row" aria-pressed={selected === task.id} onClick={() => onSelect(task.id)}>
            <strong className="task-title">{task.title}</strong><TaskTags task={task} />
            <time className="muted date" dateTime={task.createdAt}>{taskDate(task.createdAt)}</time>
          </button>
        </li>)}
      </ul>
    </div>}
  </section>;
}
