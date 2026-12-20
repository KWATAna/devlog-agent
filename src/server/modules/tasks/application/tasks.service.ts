import { AppError } from '@/server/core/errors';
import type { Clock, IdGenerator } from '@/server/core/runtime';
import type { SubtaskDraft, TaskDraft, TaskListQuery, TaskPatch } from '../domain/task';
import { normalizeDraft, normalizePatch, normalizeSubtasks } from '../domain/task.rules';
import type { TaskRepository } from './ports/task-repository.port';
import { hashBatch } from './batch-hash';

const missingTask = () => new AppError('NOT_FOUND','Task not found.');

export function createTasksService({repository,clock,idGenerator}: {
  repository: TaskRepository;
  clock: Clock;
  idGenerator: IdGenerator;
}) {
  async function find(id: string) {
    const task = await repository.findById(id);
    if (!task) throw missingTask();
    return task;
  }
  return {
    list: (query: TaskListQuery) => repository.list(query),
    async listPage(query: TaskListQuery, page: {limit:number;offset:number}) {
      const rows = await repository.list(query,{...page,limit:page.limit+1});
      return {
        tasks:rows.slice(0,page.limit),
        nextOffset:rows.length > page.limit ? page.offset+page.limit : null,
      };
    },
    async get(id: string) {
      const task = await find(id);
      return {task, children: await repository.listChildren(id)};
    },
    find,
    listRecentByStatus:(status:'done'|'in-progress',limit:number) => repository.listRecentByStatus(status,limit),
    listUnfinishedForAgent: (limit: number) => repository.listUnfinishedForAgent(limit),
    listChildrenForAgent: (id: string, limit: number) => repository.listChildrenForAgent(id,limit),
    async create(draft: TaskDraft) {
      const fields = normalizeDraft(draft);
      const now = clock.now();
      return repository.insert({...fields,id:idGenerator.next(),parentId:null,createdAt:now,updatedAt:now});
    },
    async update(id: string, patch: TaskPatch) {
      const task = await repository.update(id,normalizePatch(patch),clock.now());
      if (!task) throw missingTask();
      return task;
    },
    async remove(id: string) {
      if (!await repository.remove(id)) throw missingTask();
    },
    async createSubtasks(parentId: string, {requestId,items}: {requestId: string; items: SubtaskDraft[]}) {
      const drafts = normalizeSubtasks(items);
      const parent = await find(parentId);
      if (parent.parentId !== null) throw new AppError('INVALID_PARENT','Only root tasks can have subtasks.');
      const now = clock.now();
      return repository.createSubtasksOnce({
        parentId,requestId,payloadHash:hashBatch(drafts),
        children:drafts.map(draft => ({
          ...draft,id:idGenerator.next(),parentId,status:'todo',createdAt:now,updatedAt:now,
        })),
      });
    },
  };
}
export type TasksService = ReturnType<typeof createTasksService>;
