import { expect, test, vi } from 'vitest';
import type { LlmPort } from '../../ports/llm.port';
import { createNotesWorkflow } from './workflow';

test('uses pasted notes for analysis and saves the supplied reference', async () => {
  const text = 'Investigate login';
  const sourceUrl = 'https://docs.google.com/document/d/example/edit';
  const signal = new AbortController().signal;
  const next = vi.fn<LlmPort['next']>().mockResolvedValue({
    kind:'final',value:{suggestions:[]},providerState:null,
  });
  const importSource = vi.fn(async () => 'Imported notes');
  const preview = {previewId:'preview-id',suggestions:[],sourceUrl};
  const save = vi.fn(() => preview);
  const workflow = createNotesWorkflow({
    tasks:{listPage:vi.fn(),listChildrenForAgent:vi.fn()},
    llmFactory:() => ({next}),importSource,repository:{save,apply:vi.fn()},
  });

  expect(await workflow.preview({text,sourceUrl},signal)).toEqual(preview);
  expect(importSource).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledWith(expect.objectContaining({userInput:JSON.stringify({notes:text})}));
  expect(save).toHaveBeenCalledWith({suggestions:[],sourceUrl});
});
