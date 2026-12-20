export type TaskStatus = 'todo' | 'in-progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  parentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SubtaskDraft = Pick<Task, 'title' | 'description' | 'priority'>;
export type TaskDraft = Pick<Task, 'title'> & Partial<Pick<Task, 'description' | 'status' | 'priority'>>;
export type TaskPatch = Partial<TaskDraft>;

export interface TaskListQuery {
  scope?: 'roots' | 'all';
  q?: string;
  status?: TaskStatus;
  sort: 'priority' | 'createdAt';
  order: 'asc' | 'desc';
}
