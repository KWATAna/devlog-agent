import type { Task, TaskPriority } from '@/server/modules/tasks/domain/task';

interface SuggestionFields {
  id: string;
  title: string;
  quote: string;
  needsReview: boolean;
}
export type NoteSuggestion = SuggestionFields & (
  | {kind:'mark_done'|'create_subtask'|'existing'; task:Omit<Task,'createdAt'|'updatedAt'> & {createdAt:string;updatedAt:string}}
  | {kind:'create_task'; task:null; priority:TaskPriority}
);

export type NotePreview = {previewId:string;suggestions:NoteSuggestion[];sourceUrl?:string};
export type NoteApplyResult = {tasks:{id:string;title:string}[]};
export type ApplySelection = {previewId:string;selectedIds:string[]};

export interface NotesRepository {
  save(input: {sourceUrl?:string;suggestions:NoteSuggestion[]}): NotePreview;
  apply(input: ApplySelection): NoteApplyResult;
}
