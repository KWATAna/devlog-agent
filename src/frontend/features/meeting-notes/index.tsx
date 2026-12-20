import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Link2 } from 'lucide-react';
import { googleDocExportUrl, MAX_NOTE_LENGTH, NoteApplyResultSchema, NotePreviewSchema, SourceUrlSchema, type NoteApplyResult, type NotePreview } from '@/contracts/notes';
import { taskKeys } from '@/frontend/entities/task';
import { apiRequest, jsonRequest, messageFor } from '@/frontend/shared/api/http-client';
import { Notice } from '@/frontend/shared/ui/feedback';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Input } from '@/frontend/shared/ui/shadcn/input';
import { Textarea } from '@/frontend/shared/ui/shadcn/textarea';
import { NoteTaskLink, Suggestion } from './suggestion';

const noteLengthError = 'Use up to '+MAX_NOTE_LENGTH.toLocaleString('en')+' characters of notes.';

export function MeetingNotes({onSelect}: {onSelect(id:string):void}) {
  const client = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [text,setText] = useState('');
  const [source,setSource] = useState<string | null>(null);
  const [preview,setPreview] = useState<NotePreview | null>(null);
  const [selected,setSelected] = useState<string[]>([]);
  const [result,setResult] = useState<NoteApplyResult | null>(null);
  const [busy,setBusy] = useState<'import'|'analyze'|'apply' | null>(null);
  const [error,setError] = useState('');
  const applying = busy === 'apply';
  const sourceUrl = source?.trim();
  const invalidSource = !!sourceUrl && !SourceUrlSchema.safeParse(sourceUrl).success;
  const canImportSource = Boolean(googleDocExportUrl(sourceUrl));
  const hasText = Boolean(text.trim());
  const tooLong = text.length > MAX_NOTE_LENGTH;
  const reviewedSource = preview?.sourceUrl ?? (result ? sourceUrl : undefined);

  useEffect(() => () => pending.current?.abort(),[]);

  function reset() {
    pending.current?.abort();
    pending.current = null;
    setPreview(null);
    setResult(null);
    setSelected([]);
    setBusy(null);
    setError('');
  }

  function importFile(file:File) {
    reset();
    if (!/\.txt$/i.test(file.name)) {
      setError('Choose a .txt file.');
      return;
    }
    if (file.size > MAX_NOTE_LENGTH * 4) {
      setError(noteLengthError);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy('import');
    const reader = new FileReader();
    controller.signal.addEventListener('abort',() => reader.abort(),{once:true});
    reader.onloadend = () => {
      if (controller.signal.aborted) return;
      setBusy(null);
      pending.current = null;
      if (reader.error || typeof reader.result !== 'string') setError('Could not read this file. Try importing it again.');
      else if (reader.result.length > MAX_NOTE_LENGTH) setError(noteLengthError);
      else setText(reader.result);
    };
    reader.readAsText(file);
  }

  async function analyze() {
    reset();
    const controller = new AbortController();
    pending.current = controller;
    setBusy('analyze');
    try {
      const data = await apiRequest('/api/ai/notes',jsonRequest('POST',{text,...(sourceUrl && {sourceUrl})},controller.signal),NotePreviewSchema);
      if (controller.signal.aborted) return;
      setPreview(data);
      setSelected(data.suggestions.filter(item => item.kind !== 'existing' && !item.needsReview).map(item => item.id));
    } catch (cause) {
      if (!controller.signal.aborted) setError(messageFor(cause));
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  async function apply() {
    if (!preview || !selected.length || busy) return;
    setError('');
    setBusy('apply');
    try {
      const data = await apiRequest('/api/ai/notes/apply',jsonRequest('POST',{previewId:preview.previewId,selectedIds:selected}),NoteApplyResultSchema);
      setPreview(null);
      setResult(data);
      await Promise.all([
        client.invalidateQueries({queryKey:taskKeys.lists}),
        client.invalidateQueries({queryKey:taskKeys.details}),
      ]);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(null);
    }
  }

  return <section aria-label="Meeting notes" className="mt-4 grid min-w-0 gap-3">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-lg font-bold"><label htmlFor="meeting-notes-text">Meeting notes</label></h3>
      <Button type="button" variant="link" className="px-0" disabled={applying}
        onClick={() => fileInput.current?.click()}>{busy === 'import' ? 'Importing…' : 'Import .txt'}</Button>
      <input type="file" ref={fileInput} accept=".txt,text/plain" hidden aria-label="Import .txt" disabled={applying}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) importFile(file);
        }} />
    </div>
    <Textarea id="meeting-notes-text" rows={4} placeholder="Paste your meeting notes…" disabled={applying}
      className="field-sizing-fixed min-h-24 resize-y bg-card" value={text}
      aria-invalid={tooLong} aria-describedby={tooLong ? 'meeting-notes-length-error' : undefined}
      onChange={event => {reset();setText(event.target.value);}} />
    {tooLong && <p id="meeting-notes-length-error" role="alert" className="text-sm text-error">{noteLengthError}</p>}
    {source !== null && <div className="grid gap-1 text-sm">
      <label htmlFor="meeting-notes-source" className="font-medium">Source link</label>
      <Input id="meeting-notes-source" type="url" autoFocus placeholder="https://…" value={source} disabled={applying}
        aria-invalid={invalidSource} aria-describedby={invalidSource ? 'meeting-notes-source-error' : undefined}
        onChange={event => {reset();setSource(event.target.value);}} />
      {invalidSource && <p id="meeting-notes-source-error" className="text-error">Enter an http or https link.</p>}
      {!invalidSource && !hasText && <p className="text-muted-foreground">
        Use a Google Docs link that allows viewing and downloading. For other links, paste the notes or import a TXT file.
      </p>}
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button type="button" variant="link" className="px-0" disabled={applying} onClick={() => {
        if (source !== null) reset();
        setSource(source === null ? '' : null);
      }}><Link2 aria-hidden="true" />{source === null ? 'Add source link' : 'Remove source link'}</Button>
      <Button type="button" variant="outline" className="border-primary bg-transparent text-primary"
        disabled={(!hasText && !canImportSource) || tooLong || invalidSource || !!busy} onClick={() => void analyze()}>
        {busy === 'analyze' ? 'Analyzing…' : 'Analyze notes'}
      </Button>
    </div>
    {reviewedSource && <a href={reviewedSource} target="_blank" rel="noopener noreferrer"
      className="inline-flex w-fit items-center gap-1 rounded-sm text-sm text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">
      Open source notes <ExternalLink className="size-3.5" aria-hidden="true" />
    </a>}
    {error && <Notice>{error}</Notice>}
    {preview && <section className="mt-1 grid gap-3" aria-labelledby="note-suggestions">
      <h3 id="note-suggestions" className="text-lg font-bold">Suggested changes</h3>
      {preview.suggestions.length === 0 ? <p className="text-sm text-muted-foreground" role="status">No suggested changes.</p> : <>
        <ul className="grid gap-2.5">
          {preview.suggestions.map(item => <Suggestion key={item.id} item={item} checked={selected.includes(item.id)} busy={applying}
            onSelect={onSelect} onToggle={() => setSelected(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids,item.id])} />)}
        </ul>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground" aria-live="polite">{selected.length} selected</p>
          <Button type="button" disabled={!selected.length || applying} onClick={() => void apply()}>
            {applying ? 'Applying…' : 'Apply selected'}
          </Button>
        </div>
      </>}
    </section>}
    {result && <div className="grid gap-2">
      <Notice success>Selected changes applied.</Notice>
      <ul className="grid gap-1 text-sm wrap-anywhere">
        {result.tasks.map(task => <li key={task.id}><NoteTaskLink task={task} onSelect={onSelect} /></li>)}
      </ul>
    </div>}
  </section>;
}
