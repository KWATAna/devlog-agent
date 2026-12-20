import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { TaskPageResponseSchema, TaskDetailResponseSchema, type TaskListQuery } from '@/contracts/tasks';
import { apiRequest } from '@/frontend/shared/api/http-client';

const PAGE_SIZE = 16;

export const taskKeys = {
  lists:['tasks','list'] as const,
  list:(query:TaskListQuery) => ['tasks','list',query] as const,
  details:['tasks','detail'] as const,
  detail:(id:string | null) => ['tasks','detail',id] as const,
};

export function useTasks(query: TaskListQuery) {
  return useInfiniteQuery({
    queryKey:taskKeys.list(query),
    initialPageParam:0,
    queryFn:({signal,pageParam}) => {
      const params = new URLSearchParams({
        scope:'all',sort:query.sort,order:query.order,limit:String(PAGE_SIZE),offset:String(pageParam),
      });
      if (query.q) params.set('q',query.q);
      if (query.status) params.set('status',query.status);
      return apiRequest('/api/tasks?'+params,{signal},TaskPageResponseSchema);
    },
    getNextPageParam:page => page.nextOffset,
  });
}

export function useTask(id: string | null) {
  return useQuery({
    queryKey:taskKeys.detail(id),enabled:!!id,
    queryFn:({signal}) => apiRequest('/api/tasks/'+id,{signal},TaskDetailResponseSchema),
  });
}
