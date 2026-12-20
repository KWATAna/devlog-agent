import { useMutation } from '@tanstack/react-query';
import { PrioritizationResultSchema } from '@/contracts/ai';
import { useTask } from '@/frontend/entities/task';
import { apiRequest, jsonRequest, messageFor } from '@/frontend/shared/api/http-client';

function Recommendation({id,reason,onSelect}: {id:string;reason:string;onSelect(id:string):void}) {
  const {data} = useTask(id);
  return <li>
    <button type="button" className="link" onClick={() => onSelect(id)}>{data?.task.title ?? 'Open recommended task'}</button>
    <p className="muted">{reason}</p>
  </li>;
}

export function PrioritizeTasks({onSelect}: {onSelect(id:string):void}) {
  const result = useMutation({mutationFn:() => apiRequest('/api/ai/prioritize',jsonRequest('POST',{}),PrioritizationResultSchema)});
  return <div className="ai-content">
    <p className="muted">Get up to three recommendations based on priority, age and progress.</p>
    <button type="button" className="button primary" disabled={result.isPending} onClick={() => result.mutate()}>
      {result.isPending ? 'Planning…' : 'Recommend next tasks'}
    </button>
    {result.isPending && <p className="muted" role="status">Reviewing unfinished tasks…</p>}
    {result.isError && <p className="error-note" role="alert">{messageFor(result.error)}</p>}
    {result.data && <>
      {result.data.context.truncated && <p className="muted" role="status">
        Reviewed a limited set of {result.data.context.total} unfinished tasks, ordered by priority.
      </p>}
      {result.data.recommendations.length ? <ol className="recommendations">
        {result.data.recommendations.map(({taskId,reason}) => <Recommendation key={taskId} id={taskId} reason={reason} onSelect={onSelect} />)}
      </ol> : <p className="empty" role="status">No tasks to recommend.</p>}
    </>}
  </div>;
}
