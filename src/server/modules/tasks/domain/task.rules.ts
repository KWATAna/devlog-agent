import { AppError } from '@/server/core/errors';
import type { SubtaskDraft, TaskDraft, TaskPatch } from './task';

function invalid(field: string, message: string): never {
  throw new AppError('INVALID_INPUT','Check the task fields.',{[field]:[message]});
}

function cleanText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') return invalid(field,'Enter text.');
  const text = value.trim();
  if (text.length < min || text.length > max) return invalid(field,`Enter ${min} to ${max} characters.`);
  return text;
}

export function normalizePatch(patch: TaskPatch): TaskPatch {
  const fields = Object.keys(patch);
  if (!fields.length || fields.some(key => !['title','description','priority','status'].includes(key))) {
    return invalid('task','Provide at least one editable field.');
  }
  const value: TaskPatch = {};
  if ('title' in patch) value.title = cleanText(patch.title,'title',1,160);
  if ('description' in patch) value.description = cleanText(patch.description,'description',0,10000);
  if ('status' in patch) {
    const status = patch.status;
    if (status !== 'todo' && status !== 'in-progress' && status !== 'done') return invalid('status','Choose a valid status.');
    value.status = status;
  }
  if ('priority' in patch) {
    const priority = patch.priority;
    if (priority !== 'low' && priority !== 'medium' && priority !== 'high') return invalid('priority','Choose a valid priority.');
    value.priority = priority;
  }
  return value;
}

export function normalizeDraft(draft: TaskDraft) {
  const value = normalizePatch(draft);
  return {
    title: value.title ?? invalid('title','Enter a title.'),
    description: value.description ?? '',
    status: value.status ?? 'todo' as const,
    priority: value.priority ?? 'medium' as const,
  };
}

export const titleKey = (title: string) => title.trim().toLowerCase();
export function normalizeSubtasks(items: SubtaskDraft[]): SubtaskDraft[] {
  if (items.length < 1 || items.length > 7) return invalid('items','Choose 1 to 7 subtasks.');
  const drafts = items.map(({title,description,priority}) => {
    const cleaned = normalizeDraft({title,description,priority});
    return {title:cleaned.title,description:cleaned.description,priority:cleaned.priority};
  });
  if (new Set(drafts.map(draft => titleKey(draft.title))).size !== drafts.length) {
    return invalid('items','Subtask titles must be unique.');
  }
  return drafts;
}
