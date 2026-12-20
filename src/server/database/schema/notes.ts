import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { NoteApplyResult, NoteSuggestion } from '@/contracts/notes';

export const notePreviews = sqliteTable('note_previews', {
  id: text().primaryKey(),
  sourceUrl: text('source_url'),
  suggestions: text('suggestions_json', { mode: 'json' }).$type<NoteSuggestion[]>().notNull(),
  applied: text('applied_json', { mode: 'json' }).$type<Record<string, NoteApplyResult['tasks'][number]>>().notNull(),
});
