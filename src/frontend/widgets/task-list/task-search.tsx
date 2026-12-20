import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { MAX_TASK_SEARCH_LENGTH } from '@/contracts/tasks';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Input } from '@/frontend/shared/ui/shadcn/input';

export function TaskSearch({query,onSearch}: {query:string;onSearch(value:string):void}) {
  const [draft,setDraft] = useState(query);
  const [previousQuery,setPreviousQuery] = useState(query);
  const input = useRef<HTMLInputElement>(null);
  if (query !== previousQuery) {
    setPreviousQuery(query);
    if (draft.trim() !== query) setDraft(query);
  }

  useEffect(() => {
    const text = draft.trim();
    if (text === query) return;
    const timer = window.setTimeout(() => onSearch(text),250);
    return () => window.clearTimeout(timer);
  },[draft,query,onSearch]);

  return <div className="relative w-full @min-[560px]:w-56">
    <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input ref={input} type="search" aria-label="Search tasks" aria-describedby="task-search-fields" maxLength={MAX_TASK_SEARCH_LENGTH}
      placeholder="Search tasks…" value={draft} onChange={event => setDraft(event.target.value)}
      className="h-11 bg-card pr-11 pl-8 [&::-webkit-search-cancel-button]:appearance-none sm:h-8 sm:pr-8" />
    <span id="task-search-fields" className="sr-only">Search by title, ID or description.</span>
    {draft && <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear search" className="absolute inset-y-0 right-0"
      onClick={() => {
        setDraft('');
        onSearch('');
        input.current?.focus();
      }}><X aria-hidden="true" /></Button>}
  </div>;
}
