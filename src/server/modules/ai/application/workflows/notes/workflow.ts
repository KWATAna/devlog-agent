import type { LlmPort } from '../../ports/llm.port';
import { analyzeNotes, type NotesTaskContext } from './analyze-notes';
import type { ApplySelection, NotesRepository } from './ports';

export function createNotesWorkflow({tasks,repository,llmFactory,importSource}: {
  tasks: NotesTaskContext;
  repository: NotesRepository;
  llmFactory: () => LlmPort;
  importSource(source: string | undefined, signal: AbortSignal): Promise<string>;
}) {
  return {
    async preview({text,sourceUrl}: {text?:string;sourceUrl?:string}, signal: AbortSignal) {
      const llm = llmFactory();
      const notes = text || await importSource(sourceUrl,signal);
      const suggestions = await analyzeNotes({text:notes,tasks,signal,llm});
      return repository.save({suggestions,sourceUrl});
    },
    apply(selection: ApplySelection) {
      return repository.apply(selection);
    },
  };
}
