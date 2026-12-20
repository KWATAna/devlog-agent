import { z } from 'zod';
import { TaskPrioritySchema, TaskResponseSchema } from './tasks';

export const MAX_NOTE_LENGTH = 50_000;
export const SourceUrlSchema = z.string().trim().max(2048).pipe(z.url({protocol:/^https?$/}));

export function googleDocExportUrl(source: string | undefined) {
  if (!source || !URL.canParse(source)) return;
  const url = new URL(source);
  if (url.origin !== 'https://docs.google.com' || url.username || url.password) return;
  const match = url.pathname.match(/^\/document\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:edit|view|preview|export|copy|mobilebasic))?\/?$/);
  if (!match) return;
  const exportUrl = new URL('/document/d/'+match[1]+'/export?format=txt',url.origin);
  for (const parameter of ['resourcekey','tab']) {
    const value = url.searchParams.get(parameter);
    if (value) exportUrl.searchParams.set(parameter,value);
  }
  return exportUrl;
}

export const AnalyzeNotesSchema = z.strictObject({
  text:z.string().trim().max(MAX_NOTE_LENGTH).optional(),
  sourceUrl:SourceUrlSchema.optional(),
}).refine(({text,sourceUrl}) => Boolean(text || googleDocExportUrl(sourceUrl)),{
  path:['text'],message:'Paste notes, import a TXT file, or enter a Google Docs link.',
});

const suggestionFields = {
  id:z.uuid(),
  title:z.string().min(1).max(160),
  quote:z.string().min(1),
  needsReview:z.boolean(),
};
export const NoteSuggestionSchema = z.discriminatedUnion('kind',[
  z.strictObject({...suggestionFields,kind:z.enum(['mark_done','create_subtask','existing']),task:TaskResponseSchema}),
  z.strictObject({...suggestionFields,kind:z.literal('create_task'),task:z.null(),priority:TaskPrioritySchema}),
]);
export const NotePreviewSchema = z.strictObject({
  previewId:z.uuid(),
  suggestions:z.array(NoteSuggestionSchema),
  sourceUrl:SourceUrlSchema.optional(),
});
export const ApplyNotesSchema = z.strictObject({
  previewId:z.uuid(),
  selectedIds:z.array(z.uuid()).min(1).max(50).refine(ids => new Set(ids).size === ids.length, 'Select each suggestion once.'),
});
export const NoteApplyResultSchema = z.strictObject({
  tasks:z.array(z.strictObject({id:z.uuid(),title:z.string().min(1)})),
});

export type NoteSuggestion = z.infer<typeof NoteSuggestionSchema>;
export type NotePreview = z.infer<typeof NotePreviewSchema>;
export type NoteApplyResult = z.infer<typeof NoteApplyResultSchema>;
