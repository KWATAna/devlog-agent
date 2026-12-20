import { CreateSubtasksSchema, CreateTaskSchema, TaskIdSchema, TaskPageQuerySchema, UpdateTaskSchema } from '@/contracts/tasks';
import type { TasksService } from '@/server/modules/tasks/application/tasks.service';
import { handle } from './error-response';
import { parse, parseBody, parseQuery } from './parse-request';
import { freshJson, taskResponse } from './task-response';

export function createTasksHandlers(service: TasksService) {
  return {
    list: (request: Request) => handle(async () => {
      const {limit,offset = 0,...query} = parse(TaskPageQuerySchema,parseQuery(request));
      if (limit !== undefined) {
        const page = await service.listPage(query,{limit,offset});
        return freshJson({tasks:page.tasks.map(taskResponse),nextOffset:page.nextOffset});
      }
      const rows = await service.list(query);
      return freshJson({tasks:rows.map(taskResponse)});
    }),
    create: (request: Request) => handle(async () => {
      const task = await service.create(await parseBody(CreateTaskSchema,request));
      return Response.json({task:taskResponse(task)},{status:201});
    }),
    get: (_request: Request, id: string) => handle(async () => {
      const {task,children} = await service.get(parse(TaskIdSchema,id));
      return freshJson({task:taskResponse(task),children:children.map(taskResponse)});
    }),
    update: (request: Request, id: string) => handle(async () => {
      const task = await service.update(parse(TaskIdSchema,id),await parseBody(UpdateTaskSchema,request));
      return Response.json({task:taskResponse(task)});
    }),
    remove: (_request: Request, id: string) => handle(async () => {
      await service.remove(parse(TaskIdSchema,id));
      return new Response(null,{status:204});
    }),
    createSubtasks: (request: Request, id: string) => handle(async () => {
      const batch = await service.createSubtasks(parse(TaskIdSchema,id),await parseBody(CreateSubtasksSchema,request));
      return Response.json({tasks:batch.tasks.map(taskResponse)},{status:batch.replayed ? 200 : 201});
    }),
  };
}
