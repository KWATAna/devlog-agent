import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusUpdateSchema } from '@/contracts/ai';
import { formatStatusUpdate, statusLabels, statusTaskLabel } from '@/contracts/status-update';
import { apiRequest, jsonRequest, messageFor } from '@/frontend/shared/api/http-client';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Textarea } from '@/frontend/shared/ui/shadcn/textarea';
import { Notice } from '@/frontend/shared/ui/feedback';

import { SlackSend } from './slack-send';
import feedback from './action-feedback.module.css';

const endpoint = '/api/ai/status-update';
const queryKey = ['ai','status-update'] as const;

export function StatusUpdate({active}: {active:boolean}) {
  const client = useQueryClient();
  const preview = useRef<HTMLDivElement>(null);
  const [copyState,setCopyState] = useState<'idle'|'copied'|'failed'>('idle');
  const copied = copyState === 'copied';
  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopyState('idle'),2000);
    return () => window.clearTimeout(timeout);
  },[copied]);
  const draft = useQuery({
    queryKey,enabled:active,staleTime:0,refetchInterval:60_000,queryFn:({signal}) => apiRequest(endpoint,{signal},StatusUpdateSchema.nullable()),
  });
  const generate = useMutation({
    mutationFn:() => apiRequest(endpoint,jsonRequest('POST',{}),StatusUpdateSchema),
    onMutate:() => setCopyState('idle'),
    onSuccess:() => client.invalidateQueries({queryKey}),
  });
  async function copy() {
    if (!draft.data) return;
    setCopyState('idle');
    const taskUrl = (id: string) => new URL('?taskId='+id,window.location.href).href;
    const plaintext = draft.data.sections ? formatStatusUpdate(draft.data.sections,taskUrl) : draft.data.message;
    try {
      if (preview.current && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const html = preview.current.cloneNode(true) as HTMLDivElement;
        for (const link of html.querySelectorAll('a')) link.setAttribute('href',link.href);
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain':new Blob([plaintext],{type:'text/plain'}),
          'text/html':new Blob([html.innerHTML],{type:'text/html'}),
        })]).catch(() => navigator.clipboard.writeText(plaintext));
      } else {
        await navigator.clipboard.writeText(plaintext);
      }
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }
  const sections = draft.data?.sections;

  return <section aria-label="Status update" className="mt-3 grid justify-items-start gap-2.5">
    <p className="text-muted-foreground">Draft a Slack update from completed work, tasks in progress and today’s saved plan.</p>
    {draft.isPending && <p role="status">Loading draft…</p>}
    {draft.isError && <><Notice>{messageFor(draft.error)}</Notice>
      <Button variant="outline" onClick={() => void draft.refetch()}>Retry loading draft</Button></>}
    <Button disabled={draft.isPending || generate.isPending} onClick={() => generate.mutate()}>
      {generate.isPending ? 'Drafting…' : draft.data ? 'Regenerate update' : 'Generate update'}
    </Button>
    {generate.isError && <Notice>{messageFor(generate.error)}</Notice>}
    {draft.data && <article aria-label="Slack draft" className="grid w-full gap-3 rounded-lg border bg-card p-3">
      <header className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-1">
        <h3 className="font-semibold">Slack draft</h3>
        <Button variant="ghost" size="icon-sm" type="button"
          aria-label={copied ? 'Message copied' : 'Copy message'} title={copied ? 'Message copied' : 'Copy message'}
          onClick={() => void copy()}>
          {copied ? <Check className={feedback.successIcon+' text-ok'} aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
        <SlackSend draft={draft.data} active={active} onDraftChanged={() => void draft.refetch()} />
      </header>
      {sections ? <div ref={preview} className="grid gap-3">
        {statusLabels.map(({key,label,empty}) => <section key={key}>
          <h4 className="mb-1 font-semibold">{label}</h4>
          {sections[key].length ? <ul className="ml-5 list-disc space-y-1">
            {sections[key].map(task => <li key={task.id} className="wrap-anywhere">
              <a className="text-primary underline underline-offset-2" href={'?taskId='+task.id}>{statusTaskLabel(task)}</a>
            </li>)}
          </ul> : <p className="text-muted-foreground">{empty}</p>}
        </section>)}
      </div> : <>
        <label className="grid w-full gap-1 font-medium">Saved Slack draft
          <Textarea className="min-h-44 font-normal" readOnly value={draft.data.message} />
        </label>
        <p className="text-muted-foreground">Regenerate this draft to add task links.</p>
      </>}
      <time dateTime={draft.data.generatedAt} className="text-xs text-muted-foreground">
        Generated {new Date(draft.data.generatedAt).toLocaleString()}
      </time>
      <p role="status" className="sr-only">{copied ? 'Copied.' : ''}</p>
      {copyState === 'failed' && <p role="status">Select the draft and copy it manually.</p>}
    </article>}
  </section>;
}
