import { randomUUID } from 'node:crypto';
import { traceAgentRun, type AgentTraceWriter } from '../../agent-trace';
import type { LlmPort } from '../../ports/llm.port';
import { analyzeNotes, type NotesTaskContext } from './analyze-notes';
import type { ApplySelection, NotesRepository } from './ports';

export function createNotesWorkflow({tasks,repository,llmFactory,importSource,writeTrace}: {
  tasks: NotesTaskContext;
  repository: NotesRepository;
  llmFactory: () => LlmPort;
  writeTrace?: AgentTraceWriter;
  importSource(source: string | undefined, signal: AbortSignal): Promise<string>;
}) {
  return {
    async preview({text,sourceUrl}: {text?:string;sourceUrl?:string}, signal: AbortSignal) {
      const {preview} = await traceAgentRun({runId:randomUUID(),workflow:'notes'},writeTrace,async trace => {
        const llm = llmFactory();
        const notes = text || await importSource(sourceUrl,signal);
        const suggestions = await analyzeNotes({text:notes,tasks,signal,llm,trace});
        const preview = await repository.save({suggestions,sourceUrl});
        return {preview,count:suggestions.length};
      },({count}) => ({status:'completed',summary:`Saved a preview with ${count} suggestion(s) for review.`}));
      return preview;
    },
    apply(selection: ApplySelection) {
      return repository.apply(selection);
    },
  };
}
