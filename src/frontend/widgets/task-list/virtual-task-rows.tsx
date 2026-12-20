import { useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { TaskResponse } from '@/contracts/tasks';
import { TaskSummary } from '@/frontend/entities/task';
import { Button } from '@/frontend/shared/ui/shadcn/button';

export function VirtualTaskRows({rows,selected,onSelect,hasMore,fetching,loadingMore,loadError,fetchMore}: {
  rows:TaskResponse[];selected:string | null;onSelect(id:string):void;
  hasMore:boolean;fetching:boolean;loadingMore:boolean;loadError:boolean;fetchMore():Promise<unknown>;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  // The virtualizer measures each mounted row after responsive wrapping.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtual = useVirtualizer({
    count:rows.length,getScrollElement:() => viewport.current,
    estimateSize:() => 40,getItemKey:index => rows[index].id,overscan:3,
  });
  const items = virtual.getVirtualItems();
  const lastIndex = items.at(-1)?.index ?? -1;

  useEffect(() => {
    if (lastIndex >= rows.length-2 && hasMore && !fetching && !loadError) void fetchMore();
  },[lastIndex,rows.length,hasMore,fetching,loadError,fetchMore]);

  return <div className="overflow-hidden rounded-xl border bg-card">
    <div ref={viewport} role="region" aria-label="Scrollable tasks" tabIndex={0}
      className="max-h-[min(44dvh,30rem)] overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
      <ul role="list" className="relative" style={{height:virtual.getTotalSize()}}>
        {items.map(item => {
          const task = rows[item.index];
          return <li key={item.key} data-index={item.index} ref={virtual.measureElement}
            aria-posinset={item.index+1} aria-setsize={hasMore ? -1 : rows.length}
            className="absolute inset-x-0 top-0 border-b" style={{transform:`translateY(${item.start}px)`}}>
            <TaskSummary task={task} selected={selected === task.id} onOpen={onSelect} showDate />
          </li>;
        })}
      </ul>
    </div>
    {loadingMore && <p role="status" className="border-t px-3 py-2 text-sm text-muted-foreground">Loading more tasks…</p>}
    {loadError && <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2 text-sm">
      <p role="alert">Could not load more tasks.</p>
      <Button variant="outline" size="sm" onClick={() => void fetchMore()}>Retry</Button>
    </div>}
  </div>;
}
