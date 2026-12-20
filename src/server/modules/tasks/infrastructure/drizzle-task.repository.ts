import { and, asc, count, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { DatabaseHandle } from '@/server/database/connection';
import { creationBatches, tasks } from '@/server/database/schema';
import { AppError } from '@/server/core/errors';
import { titleKey } from '../domain/task.rules';
import type { TaskRepository } from '../application/ports/task-repository.port';

const priorityRank = sql<number>`CASE ${tasks.priority} WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END`;


export function createTaskRepository({db}: DatabaseHandle): TaskRepository {
  const root = isNull(tasks.parentId);
  return {
    async list(query) {
      const direction = query.order === 'asc' ? asc : desc;
      const order = query.sort === 'priority'
        ? [direction(priorityRank), desc(tasks.createdAt), asc(tasks.id)]
        : [direction(tasks.createdAt), asc(tasks.id)];
      return db.select().from(tasks)
        .where(and(root, query.status === undefined ? undefined : eq(tasks.status,query.status)))
        .orderBy(...order).all();
    },
    async findById(id) {
      return db.select().from(tasks).where(eq(tasks.id,id)).get() ?? null;
    },
    async listChildren(parentId) {
      return db.select().from(tasks).where(eq(tasks.parentId,parentId))
        .orderBy(asc(tasks.createdAt),asc(tasks.id)).all();
    },
    async listChildrenForAgent(parentId, limit) {
      const filter = eq(tasks.parentId,parentId);
      return db.transaction(tx => ({
        tasks: tx.select().from(tasks).where(filter)
          .orderBy(asc(tasks.createdAt),asc(tasks.id)).limit(limit).all(),
        total: tx.select({total:count()}).from(tasks).where(filter).get()!.total,
      }));
    },
    async listUnfinishedForAgent(limit) {
      const filter = and(root,ne(tasks.status,'done'));
      return db.transaction(tx => ({
        tasks: tx.select().from(tasks).where(filter)
          .orderBy(desc(priorityRank),desc(tasks.createdAt),asc(tasks.id)).limit(limit).all(),
        total: tx.select({total:count()}).from(tasks).where(filter).get()!.total,
      }));
    },
    async insert(task) {
      return db.insert(tasks).values(task).returning().get();
    },
    async update(id, patch, updatedAt) {
      return db.update(tasks).set({...patch,updatedAt:sql`max(${updatedAt.getTime()}, ${tasks.updatedAt} + 1)`}).where(eq(tasks.id,id)).returning().get() ?? null;
    },
    async remove(id) {
      return db.delete(tasks).where(eq(tasks.id,id)).run().changes > 0;
    },
    async createSubtasksOnce({parentId,requestId,payloadHash,children}) {
      return db.transaction(tx => {
        const batch = tx.select().from(creationBatches).where(eq(creationBatches.requestId,requestId)).get();
        if (batch) {
          if (batch.parentId !== parentId || batch.payloadHash !== payloadHash) {
            throw new AppError('IDEMPOTENCY_CONFLICT','This request ID has already been used.');
          }
          if (batch.response) {
            return {
              tasks:batch.response.map(row => ({
                ...row,createdAt:new Date(row.createdAt),updatedAt:new Date(row.updatedAt),
              })),
              replayed:true,
            };
          }
          // Batches from the first schema have IDs but no stored response.
          const saved = batch.childIds.map(id => tx.select().from(tasks).where(eq(tasks.id,id)).get());
          if (saved.some(row => row === undefined)) {
            throw new AppError('IDEMPOTENCY_CONFLICT','A subtask from this request was deleted.');
          }
          return {tasks:saved.filter(row => row !== undefined),replayed:true};
        }
        const parent = tx.select().from(tasks).where(eq(tasks.id,parentId)).get();
        if (!parent) throw new AppError('NOT_FOUND','Task not found.');
        if (parent.parentId !== null) throw new AppError('INVALID_PARENT','Only root tasks can have subtasks.');
        const existing = tx.select({title:tasks.title}).from(tasks).where(eq(tasks.parentId,parentId)).all();
        const used = new Set(existing.map(row => titleKey(row.title)));
        const inserted = children.map(child => {
          const title = titleKey(child.title);
          if (used.has(title)) throw new AppError('SUBTASK_ALREADY_EXISTS','A subtask with this title already exists.');
          used.add(title);
          return tx.insert(tasks).values({...child,parentId}).returning().get();
        });
        tx.insert(creationBatches).values({
          requestId,parentId,payloadHash,childIds:inserted.map(row => row.id),createdAt:inserted[0].createdAt,
          response:inserted.map(row => ({
            ...row,createdAt:row.createdAt.getTime(),updatedAt:row.updatedAt.getTime(),
          })),
        }).run();
        return {tasks:inserted,replayed:false};
      }, {behavior:'immediate'});
    },
  };
}
