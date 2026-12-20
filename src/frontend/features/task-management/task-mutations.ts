import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TaskListResponseSchema, TaskMutationResponseSchema, type CreateSubtasksRequest, type CreateTaskInput, type TaskDetailResponse, type UpdateTaskRequest } from '@/contracts/tasks';
import { taskKeys } from '@/frontend/entities/task';
import { apiRequest, jsonRequest } from '@/frontend/shared/api/http-client';

export function useTaskMutations() {
  const query = useQueryClient();
  async function refresh(ids: (string | null)[] = []) {
    await Promise.all([
      query.invalidateQueries({queryKey:taskKeys.lists}),
      ...ids.filter(id => id !== null).map(id => query.invalidateQueries({queryKey:taskKeys.detail(id)})),
    ]);
  }
  const create = useMutation({
    mutationFn:(value:CreateTaskInput) => apiRequest('/api/tasks',jsonRequest('POST',value),TaskMutationResponseSchema),
    onSuccess:() => refresh(),
  });
  const update = useMutation({
    mutationFn:({id,patch}:{id:string;patch:UpdateTaskRequest}) =>
      apiRequest('/api/tasks/'+id,jsonRequest('PATCH',patch),TaskMutationResponseSchema),
    onSuccess:({task}) => refresh([task.id,task.parentId]),
  });
  const remove = useMutation({
    mutationFn:({id}:{id:string;parentId:string | null}) => apiRequest<void>('/api/tasks/'+id,{method:'DELETE'}),
    onSuccess:(_data,{id,parentId}) => Promise.all([
      refresh([id,parentId]),
      query.invalidateQueries({
        queryKey:taskKeys.details,
        predicate:entry => (entry.state.data as TaskDetailResponse | undefined)?.task.parentId === id,
      }),
    ]),
  });
  const createSubtasks = useMutation({
    mutationFn:({parentId,body}:{parentId:string;body:CreateSubtasksRequest}) =>
      apiRequest('/api/tasks/'+parentId+'/subtasks',jsonRequest('POST',body),TaskListResponseSchema),
    onSuccess:(_data,{parentId}) => refresh([parentId]),
  });
  return {create,update,remove,createSubtasks};
}
