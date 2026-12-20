import type { Task } from '@/server/modules/tasks/domain/task';
import type { TaskResponse } from '@/contracts/tasks';

export function taskResponse(task: Task): TaskResponse {
  return {...task,createdAt:task.createdAt.toISOString(),updatedAt:task.updatedAt.toISOString()};
}
export function freshJson(value: unknown) {
  return Response.json(value,{headers:{'Cache-Control':'no-store'}});
}
