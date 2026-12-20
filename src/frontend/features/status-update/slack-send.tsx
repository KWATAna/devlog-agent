import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, LoaderCircle, Send } from 'lucide-react';
import { SlackSendInfoSchema, SlackSendResultSchema } from '@/contracts/slack-delivery';
import { apiRequest, jsonRequest, messageFor } from '@/frontend/shared/api/http-client';
import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Dialog } from '@/frontend/shared/ui/dialog';
import { Notice } from '@/frontend/shared/ui/feedback';

import feedback from './action-feedback.module.css';

const endpoint = '/api/ai/status-update/send';
const deliveryKey = ['ai','slack-delivery'] as const;
type Draft = {runId:string;draftVersion?:string};

export function SlackSend({draft,active,onDraftChanged}: {draft:Draft;active:boolean;onDraftChanged():void}) {
  const client = useQueryClient();
  const [confirmation,setConfirmation] = useState<{runId:string;draftVersion:string;channelLabel:string}|null>(null);
  const status = useQuery({
    queryKey:deliveryKey,enabled:active,staleTime:0,refetchInterval:30_000,
    queryFn:({signal}) => apiRequest(endpoint,{signal},SlackSendInfoSchema),
  });
  const publish = useMutation({
    mutationFn:({runId,draftVersion}: {runId:string;draftVersion:string}) =>
      apiRequest(endpoint,jsonRequest('POST',{runId,draftVersion}),SlackSendResultSchema),
    onSuccess:delivery => client.setQueryData(deliveryKey,{
      configured:true,channelLabel:delivery.channelLabel,delivery,
    }),
    onError:() => onDraftChanged(),
    onSettled:() => {
      setConfirmation(null);
      void client.invalidateQueries({queryKey:deliveryKey});
    },
  });
  const delivery = status.data?.delivery;
  const channel = status.data?.channelLabel;
  const sent = delivery?.state === 'sent' || delivery?.state === 'already_sent';
  const sending = publish.isPending || delivery?.state === 'in_progress';
  const actionLabel = sent ? 'Sent to Slack' : sending ? 'Sending to Slack' : 'Send to Slack';
  const canSend = status.data?.configured && channel && draft.draftVersion
    && !publish.isPending && (!delivery || delivery.state === 'failed');
  let note = '';
  if (delivery?.sentAt) note = 'Sent to '+delivery.channelLabel+' at '+new Date(delivery.sentAt).toLocaleString();
  else if (delivery?.state === 'in_progress') note = 'Sending to '+delivery.channelLabel+'…';
  else if (delivery?.state === 'unknown') note = 'Slack delivery is unconfirmed. Check '+delivery.channelLabel+'.';
  else if (delivery?.state === 'failed') note = delivery.retryAt
    ? 'Slack rate limit. Try again after '+new Date(delivery.retryAt).toLocaleTimeString()+'.'
    : 'Slack delivery failed. Check the draft and Slack configuration before trying again.';
  else if (status.data && !status.data.configured) note = 'Slack sending is unavailable in this session.';
  else if (status.data?.configured && !draft.draftVersion) note = 'Regenerate a draft for today to send it to Slack.';

  return <>
    <Button type="button" variant="ghost" size="icon-sm" aria-label={actionLabel} title={actionLabel}
      className={sent ? 'disabled:opacity-100' : undefined} aria-busy={sending} disabled={!canSend} onClick={() => {
        if (!channel || !draft.draftVersion) return;
        publish.reset();
        setConfirmation({runId:draft.runId,draftVersion:draft.draftVersion,channelLabel:channel});
      }}>
      {sent ? <Check className={feedback.successIcon+' text-ok'} aria-hidden="true" />
        : sending ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />
        : <Send aria-hidden="true" />}
    </Button>
    {(note || status.isError || publish.isError) && <div className="col-span-full row-start-2 text-xs text-muted-foreground">
      {note && <p role="status">{note}</p>}
      {status.isError && <Notice>{messageFor(status.error)}</Notice>}
      {publish.isError && <Notice>{messageFor(publish.error)}</Notice>}
    </div>}
    {confirmation && <Dialog title="Send to Slack?" busy={publish.isPending} onClose={() => setConfirmation(null)}>
      <p>Post this status update to <strong>{confirmation.channelLabel}</strong>?</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={publish.isPending} onClick={() => setConfirmation(null)}>Cancel</Button>
        <Button type="button" disabled={publish.isPending} onClick={() => publish.mutate(confirmation)}>
          {publish.isPending && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}
          {publish.isPending ? 'Sending…' : 'Send update'}
        </Button>
      </div>
    </Dialog>}
  </>;
}
