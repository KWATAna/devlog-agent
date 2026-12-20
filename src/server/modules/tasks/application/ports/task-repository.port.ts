import type { Task, TaskListQuery, TaskPatch } from '../../domain/task';

export interface SubtaskBatch {
  parentId: string;
  requestId: string;
  payloadHash: string;
  children: Task[];
}
export interface TaskRepository {
  list(query: TaskListQuery, page?: {limit:number;offset:number}): Promise<Task[]>;
  listRecentByStatus(status:'done'|'in-progress',limit:number): Promise<Task[]>;
  findById(id: string): Promise<Task | null>;
  listChildren(parentId: string): Promise<Task[]>;
  listChildrenForAgent(parentId: string, limit: number): Promise<{tasks: Task[]; total: number}>;
  listUnfinishedForAgent(limit: number): Promise<{tasks: Task[]; total: number}>;
  insert(task: Task): Promise<Task>;
  update(id: string, patch: TaskPatch, updatedAt: Date): Promise<Task | null>;
  remove(id: string): Promise<boolean>;
  createSubtasksOnce(input: SubtaskBatch): Promise<{tasks: Task[]; replayed: boolean}>;
}
