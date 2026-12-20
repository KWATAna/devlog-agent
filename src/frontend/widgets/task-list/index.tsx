import { ArrowDown, ArrowUp } from 'lucide-react';
import type { TaskListQuery } from '@/contracts/tasks';
import { statusLabels, useTasks } from '@/frontend/entities/task';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@/frontend/shared/ui/shadcn/native-select';
import { Empty, Notice } from '@/frontend/shared/ui/feedback';
import { TaskSearch } from './task-search';
import { VirtualTaskRows } from './virtual-task-rows';

export function TaskList({query,selected,onFilter,onSearch,onSelect}: {
  query:TaskListQuery;selected:string | null;
  onFilter(query:TaskListQuery):void;onSearch(value:string):void;onSelect(id:string):void;
}) {
  const result = useTasks(query);
  const rows = [...new Map(result.data?.pages.flatMap(page => page.tasks.map(task => [task.id,task] as const))).values()];
  return <section aria-labelledby="task-list-title">
    <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
      <h1 id="task-list-title" className="text-2xl leading-tight font-bold tracking-tight">Tasks</h1>
      <div className="flex w-full flex-wrap items-center gap-1.5 @min-[650px]:w-auto">
        <TaskSearch query={query.q ?? ''} onSearch={onSearch} />
        <NativeSelect aria-label="Status filter" className="bg-card" value={query.status ?? ''}
          onChange={event => onFilter({...query,status:(event.target.value || undefined) as TaskListQuery['status']})}>
          <NativeSelectOption value="">All statuses</NativeSelectOption>
          {Object.entries(statusLabels).map(([value,label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect aria-label="Sort tasks" className="bg-card" value={query.sort}
          onChange={event => onFilter({...query,sort:event.target.value as TaskListQuery['sort']})}>
          <NativeSelectOption value="createdAt">Sort: Created</NativeSelectOption>
          <NativeSelectOption value="priority">Sort: Priority</NativeSelectOption>
        </NativeSelect>
        <Button variant="outline" size="icon-sm" type="button"
          aria-label={query.order === 'desc' ? 'Switch to ascending sort' : 'Switch to descending sort'}
          onClick={() => onFilter({...query,order:query.order === 'desc' ? 'asc' : 'desc'})}>
          {query.order === 'desc' ? <ArrowDown /> : <ArrowUp />}
        </Button>
      </div>
    </div>
    {result.isPending && <Empty><p role="status">Loading tasks…</p></Empty>}
    {result.isError && !result.data && <Empty>
      <Notice>Could not load tasks.</Notice>
      <Button variant="outline" onClick={() => void result.refetch()}>Retry</Button>
    </Empty>}
    {result.isSuccess && !rows.length && <Empty>
      <h3 className="text-base font-semibold">{query.q ? 'No matching tasks' : query.status ? 'No tasks match this status' : 'No tasks yet'}</h3>
      {query.q ? <Button variant="outline" size="sm" onClick={() => onSearch('')}>Reset search</Button>
        : <p className="text-muted-foreground">{query.status ? 'Choose another status to see more tasks.' : 'Create a task to get started.'}</p>}
    </Empty>}
    {!!rows.length && <VirtualTaskRows key={JSON.stringify(query)} rows={rows} selected={selected} onSelect={onSelect}
      hasMore={result.hasNextPage} fetching={result.isFetching} loadingMore={result.isFetchingNextPage}
      loadError={result.isFetchNextPageError} fetchMore={result.fetchNextPage} />}
  </section>;
}
