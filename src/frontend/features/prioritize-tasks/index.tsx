import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DailyPlansSchema, PrioritizationResultSchema, type DailyPlan } from '@/contracts/ai';
import { TaskSummary, taskCode, useTask } from '@/frontend/entities/task';
import { Empty, Notice } from '@/frontend/shared/ui/feedback';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { ApiError, apiRequest, jsonRequest, messageFor } from '@/frontend/shared/api/http-client';

function Recommendation({id,reason,selected,onSelect}: {
  id:string;reason:string;selected:boolean;onSelect(id:string):void;
}) {
  const task = useTask(id);
  const unavailable = task.error instanceof ApiError && task.error.status === 404;

  return <li className="py-1 wrap-anywhere">
    {task.data && !unavailable ? <TaskSummary task={task.data.task} selected={selected} onOpen={onSelect} />
      : <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
        <span className="text-xs text-muted-foreground">{taskCode(id)}</span>
        {task.isPending && <span role="status">Loading task…</span>}
        {unavailable && <span>Task unavailable</span>}
        {task.isError && !unavailable && <>
          <span role="alert">Could not load task.</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void task.refetch()}>Retry</Button>
        </>}
      </div>}
    <p className="px-3 pt-1 pb-1.5 text-sm text-muted-foreground">{reason}</p>
  </li>;
}

const queryKey = ['ai','daily-plans'] as const;
const endpoint = '/api/ai/prioritize';
const time = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit'});

type TaskSelection = {selected:string | null;onSelect(id:string):void};

function PlanRecommendations({plan,selected,onSelect}: TaskSelection & {plan:DailyPlan}) {
  return <>
    {plan.context.truncated && <p className="text-muted-foreground" role="status">
      Reviewed a limited set of {plan.context.total} unfinished tasks, ordered by priority.
    </p>}
    {plan.recommendations.length ? <ol className="w-full divide-y rounded-lg border bg-card">
      {plan.recommendations.map(({taskId,reason}) =>
        <Recommendation key={taskId} id={taskId} reason={reason} selected={taskId === selected} onSelect={onSelect} />)}
    </ol> : <Empty className="w-full"><p role="status">No tasks to recommend.</p></Empty>}
  </>;
}

export function PrioritizeTasks({selected,onSelect}: TaskSelection) {
  const client = useQueryClient();
  const plans = useQuery({
    queryKey,queryFn:({signal}) => apiRequest(endpoint,{signal},DailyPlansSchema),
    refetchOnWindowFocus:'always',refetchInterval:60_000,
  });
  const generate = useMutation({
    mutationFn:() => apiRequest(endpoint,jsonRequest('POST',{}),PrioritizationResultSchema),
    onSuccess:() => client.invalidateQueries({queryKey}),
  });
  const {today,yesterday} = plans.data ?? {};
  return <div className="mt-3 grid justify-items-start gap-2.5">
    {plans.isPending && <p role="status">Loading daily plan…</p>}
    {plans.isError && <><Notice>{messageFor(plans.error)}</Notice>
      <Button variant="outline" onClick={() => void plans.refetch()}>Retry loading plan</Button></>}
    {plans.data && <>
      {today ? <p className="text-sm font-semibold">Today’s plan
        <time className="ml-2 text-xs font-normal text-muted-foreground" dateTime={today.generatedAt}>
          {today.date} · {time.format(new Date(today.generatedAt))} Kyiv
        </time>
      </p> : <p className="text-muted-foreground">Get up to three recommendations based on priority, age and progress.</p>}
      <Button type="button" disabled={generate.isPending} onClick={() => generate.mutate()}>
        {generate.isPending ? 'Planning…' : today ? 'Regenerate' : 'Recommend next tasks'}
      </Button>
      {generate.isError && <Notice>{messageFor(generate.error)}</Notice>}
      {today && <PlanRecommendations plan={today} selected={selected} onSelect={onSelect} />}
      {yesterday && <details key={yesterday.date} className="w-full rounded-lg border bg-card/50">
        <summary className="cursor-pointer rounded-lg px-3 py-2 font-medium text-muted-foreground">
          Yesterday’s plan · {yesterday.date}
        </summary>
        <div className="grid gap-2 p-2 pt-0"><PlanRecommendations plan={yesterday} selected={selected} onSelect={onSelect} /></div>
      </details>}
    </>}
  </div>;
}
