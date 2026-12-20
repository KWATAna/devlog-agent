import { useQuery } from '@tanstack/react-query';
import { TaskListResponseSchema, TaskDetailResponseSchema, type TaskListQuery } from '@/contracts/tasks';
import { apiRequest } from '@/frontend/shared/api/http-client';

export const taskKeys = {
  lists:['tasks','list'] as const,
  list:(query:TaskListQuery) => ['tasks','list',query] as const,
  detail:(id:string | null) => ['tasks','detail',id] as const,
};

export function useTasks(query: TaskListQuery) {
  const params = new URLSearchParams({sort:query.sort,order:query.order});
  if (query.status) params.set('status',query.status);
  return useQuery({
    queryKey:taskKeys.list(query),
    queryFn:({signal}) => apiRequest('/api/tasks?'+params,{signal},TaskListResponseSchema),
  });
}

export function useTask(id: string | null) {
  return useQuery({
    queryKey:taskKeys.detail(id),enabled:!!id,
    queryFn:({signal}) => apiRequest('/api/tasks/'+id,{signal},TaskDetailResponseSchema),
  });
}
