import { and, eq, isNull, ne } from 'drizzle-orm';
import type { NotesRepository } from '../application/workflows/notes/ports';
import { AppError } from '@/server/core/errors';
import { systemClock, uuidGenerator } from '@/server/core/runtime';
import type { DatabaseHandle } from '@/server/database/connection';
import { notePreviews, tasks } from '@/server/database/schema';
import { normalizeDraft, titleKey } from '@/server/modules/tasks/domain/task.rules';

export function createNotesRepository({ db }: DatabaseHandle): NotesRepository {
  return {
    save(input) {
      const previewId = uuidGenerator.next();
      db.insert(notePreviews).values({ id: previewId, ...input, applied: {} }).run();
      return { previewId, ...input };
    },

    apply({ previewId, selectedIds }) {
      return db.transaction(tx => {
        const preview = tx.select().from(notePreviews).where(eq(notePreviews.id, previewId)).get();
        if (!preview) throw new AppError('NOT_FOUND', 'Meeting notes preview not found.');
        const selected = new Set(selectedIds);
        const suggestions = preview.suggestions.filter(item => selected.has(item.id));
        if (!selected.size || suggestions.length !== selected.size || selected.size !== selectedIds.length) {
          throw new AppError('INVALID_INPUT', 'Select suggestions from this meeting notes preview.');
        }

        const applied = preview.applied;
        const pending = suggestions.filter(item => !Object.hasOwn(applied, item.id));

        // Check all targets before changing one that multiple suggestions may reference.
        for (const { task, kind, needsReview } of pending) {
          if (kind === 'create_task') continue;
          const target = tx.select().from(tasks).where(eq(tasks.id, task.id)).get();
          if (!target || target.updatedAt.toISOString() !== task.updatedAt) {
            throw new AppError('TASK_CHANGED', 'A referenced task changed. Analyze the notes again.');
          }
          if (kind === 'mark_done' && !needsReview && target.parentId === null) {
            const openChild = tx.select({ id: tasks.id }).from(tasks)
              .where(and(eq(tasks.parentId, task.id), ne(tasks.status, 'done'))).limit(1).get();
            if (openChild) throw new AppError('TASK_CHANGED', 'This task now has unfinished subtasks. Analyze the notes again.');
          }
        }

        for (const item of pending) {
          if (item.kind === 'create_task') {
            const draft = normalizeDraft({title:item.title,priority:item.priority});
            const roots = tx.select({title:tasks.title}).from(tasks).where(isNull(tasks.parentId)).all();
            if (roots.some(root => titleKey(root.title) === titleKey(draft.title))) {
              throw new AppError('TASK_CHANGED','A task with this title now exists. Analyze the notes again.');
            }
            const now = systemClock.now();
            applied[item.id] = tx.insert(tasks).values({
              ...draft,id:uuidGenerator.next(),parentId:null,createdAt:now,updatedAt:now,
            }).returning({id:tasks.id,title:tasks.title}).get();
            continue;
          }
          const { task } = item;
          let result = { id: task.id, title: task.title };
          switch (item.kind) {
            case 'mark_done': {
              const updatedAt = new Date(Math.max(systemClock.now().getTime(), Date.parse(task.updatedAt) + 1));
              tx.update(tasks).set({ status: 'done', updatedAt }).where(eq(tasks.id, task.id)).run();
              break;
            }
            case 'create_subtask': {
              if (task.parentId !== null) throw new AppError('INVALID_PARENT', 'Only root tasks can have subtasks.');
              const draft = normalizeDraft({ title: item.title });
              const siblings = tx.select({ title: tasks.title }).from(tasks).where(eq(tasks.parentId, task.id)).all();
              if (siblings.some(sibling => titleKey(sibling.title) === titleKey(draft.title))) {
                throw new AppError('SUBTASK_ALREADY_EXISTS', 'A subtask with this title already exists.');
              }
              const now = systemClock.now();
              result = tx.insert(tasks).values({
                ...draft, id: uuidGenerator.next(), parentId: task.id, createdAt: now, updatedAt: now,
              }).returning({ id: tasks.id, title: tasks.title }).get();
              break;
            }
            case 'existing':
              break;
          }
          applied[item.id] = result;
        }

        if (pending.length) tx.update(notePreviews).set({ applied }).where(eq(notePreviews.id, previewId)).run();
        return { tasks: suggestions.map(item => applied[item.id]) };
      }, { behavior: 'immediate' });
    },
  };
}
