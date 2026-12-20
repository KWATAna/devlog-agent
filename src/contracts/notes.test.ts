import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { AnalyzeNotesSchema, ApplyNotesSchema } from './notes';

it('requires note content and permits an optional HTTP source reference', () => {
  expect(AnalyzeNotesSchema.parse({text:'  Fix the import.  ',sourceUrl:'https://docs.google.com/document/d/example'}).text).toBe('Fix the import.');
  for (const body of [{text:' '},{text:'x'.repeat(50001)},{text:'Notes',sourceUrl:'javascript:alert(1)'},{text:'Notes',sourceUrl:'file:///private/doc'}]) {
    expect(AnalyzeNotesSchema.safeParse(body).success).toBe(false);
  }
});

it('accepts only unique selected IDs for a saved preview', () => {
  const previewId = randomUUID(), id = randomUUID();
  expect(ApplyNotesSchema.safeParse({previewId,selectedIds:[id]}).success).toBe(true);
  for (const selectedIds of [[], [id,id], ['unknown']]) {
    expect(ApplyNotesSchema.safeParse({previewId,selectedIds}).success).toBe(false);
  }
});

it('allows a Google Doc as the sole input and treats other URLs as references for pasted text', () => {
  const sourceUrl = 'https://docs.google.com/document/d/example/edit?usp=sharing';
  expect(AnalyzeNotesSchema.safeParse({sourceUrl}).success).toBe(true);
  expect(AnalyzeNotesSchema.safeParse({text:'',sourceUrl}).success).toBe(true);
  expect(AnalyzeNotesSchema.safeParse({sourceUrl:'https://example.com/notes'}).success).toBe(false);
  expect(AnalyzeNotesSchema.safeParse({text:'Notes',sourceUrl:'https://example.com/notes'}).success).toBe(true);
  expect(AnalyzeNotesSchema.safeParse({sourceUrl:'https://docs.google.com.example.com/document/d/example/edit'}).success).toBe(false);
});
