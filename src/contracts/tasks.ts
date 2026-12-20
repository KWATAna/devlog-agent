import { z } from 'zod';

export const TaskIdSchema = z.uuid();
export const TaskStatusSchema = z.enum(['todo', 'in-progress', 'done']);
export const TaskPrioritySchema = z.enum(['low', 'medium', 'high']);

const taskFields = {
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(10000),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
};

export const CreateTaskSchema = z.strictObject({
  ...taskFields,
  description: taskFields.description.default(''),
  status: taskFields.status.default('todo'),
  priority: taskFields.priority.default('medium'),
});

export const UpdateTaskSchema = z.strictObject(taskFields).partial().refine(
  (patch) => Object.values(patch).some((value) => value !== undefined),
  'Provide at least one task field to update.',
);

export const MAX_TASK_SEARCH_LENGTH = 200;
export const TaskSearchSchema = z.string().trim().max(MAX_TASK_SEARCH_LENGTH).transform(value => value || undefined);

export const TaskListQuerySchema = z.strictObject({
  scope: z.enum(['roots','all']).optional(),
  q: TaskSearchSchema.optional(),
  status: TaskStatusSchema.optional(),
  sort: z.enum(['priority', 'createdAt']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const TaskPageQuerySchema = TaskListQuerySchema.extend({
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(100)).optional(),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative()).optional(),
}).refine(query => query.offset === undefined || query.limit !== undefined, {
  path:['offset'],message:'Set a page limit when using an offset.',
});

export const SubtaskDraftSchema = z.strictObject({
  title: taskFields.title,
  description: taskFields.description,
  priority: taskFields.priority,
});

export const CreateSubtasksSchema = z.strictObject({
  requestId: z.uuid(),
  items: z.array(SubtaskDraftSchema).min(1).max(7).refine(
    (items) => new Set(items.map(({ title }) => title.toLowerCase())).size === items.length,
    'Subtask titles must be unique.',
  ),
});

export const TaskResponseSchema = z.strictObject({
  ...taskFields,
  id: TaskIdSchema,
  parentId: TaskIdSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const TaskListResponseSchema = z.strictObject({ tasks: z.array(TaskResponseSchema) });
export const TaskPageResponseSchema = TaskListResponseSchema.extend({nextOffset:z.int().nonnegative().nullable()});
export const TaskMutationResponseSchema = z.strictObject({ task: TaskResponseSchema });
export const TaskDetailResponseSchema = z.strictObject({
  task: TaskResponseSchema,
  children: z.array(TaskResponseSchema),
});

export type TaskStatus = z.infer<typeof TaskStatusSchema>;
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;
export type CreateTaskRequest = z.input<typeof CreateTaskSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;
export type UpdateTaskRequest = z.infer<typeof UpdateTaskSchema>;
export type TaskListQuery = z.infer<typeof TaskListQuerySchema>;
export type SubtaskDraft = z.infer<typeof SubtaskDraftSchema>;
export type CreateSubtasksRequest = z.infer<typeof CreateSubtasksSchema>;
export type TaskResponse = z.infer<typeof TaskResponseSchema>;
export type TaskListResponse = z.infer<typeof TaskListResponseSchema>;
export type TaskMutationResponse = z.infer<typeof TaskMutationResponseSchema>;
export type TaskDetailResponse = z.infer<typeof TaskDetailResponseSchema>;
