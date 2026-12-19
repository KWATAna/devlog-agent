import { z } from 'zod';
import type { ExecutableTool, JsonValue } from '../../application/ports/llm.port';
import type { Task } from '@/server/modules/tasks/domain/task';
import type { TasksService } from '@/server/modules/tasks/application/tasks.service';
import { modelSchema } from '../output-schemas';

const CONTEXT_LIMIT = 100;
const MAX_SUMMARY_BYTES = 64 * 1024 - 256;
const taskIdArgs = z.strictObject({taskId:z.uuid()});
export type TaskContext = Pick<TasksService,'find'|'get'|'listUnfinishedForAgent'|'listChildrenForAgent'>;

function tool<T>(name: string, description: string, args: z.ZodType<T>, execute: (value:T) => Promise<JsonValue>): ExecutableTool {
  return {
    definition:{name,description,parameters:modelSchema(args)},
    parse: value => args.parse(value),
    execute: value => execute(value as T),
  };
}
function snapshot(task: Task, full = false) {
  return {
    id:task.id,title:task.title,description:full ? task.description : task.description.slice(0,240),
    status:task.status,priority:task.priority,createdAt:task.createdAt.toISOString(),
  };
}
function summary<T extends JsonValue>(rows: T[], total: number) {
  let bytes = 0;
  const tasks: T[] = [];
  for (const row of rows) {
    bytes += Buffer.byteLength(JSON.stringify(row)) + 1;
    if (bytes > MAX_SUMMARY_BYTES) break;
    tasks.push(row);
  }
  return {tasks,total,truncated:total > tasks.length};
}

export function prioritizationTools(tasks: TaskContext, now: Date) {
  return [tool('listTasks','List up to 100 unfinished root tasks in priority order.',z.strictObject({}),async () => {
    const {tasks:rows,total} = await tasks.listUnfinishedForAgent(CONTEXT_LIMIT);
    return summary(rows.map(task => ({
      ...snapshot(task),
      ageDays: Math.max(0,Math.floor((now.getTime()-task.createdAt.getTime()) / 86_400_000)),
    })),total);
  })];
}

export function decompositionTools(tasks: TaskContext, parentId: string) {
  return [
    tool('getTask','Read the selected task and its full description.',taskIdArgs,async ({taskId}) =>
      taskId === parentId ? snapshot(await tasks.find(taskId),true) : {error:'OUTSIDE_TASK_SCOPE'}),
    tool('getSubtasks','Read existing child summaries for the selected task.',taskIdArgs,async ({taskId}) => {
      if (taskId !== parentId) return {error:'OUTSIDE_TASK_SCOPE'};
      const {tasks:rows,total} = await tasks.listChildrenForAgent(taskId,CONTEXT_LIMIT);
      return summary(rows.map(task => snapshot(task)),total);
    }),
  ];
}
