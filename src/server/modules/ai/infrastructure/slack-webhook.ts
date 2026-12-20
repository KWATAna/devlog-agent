import { formatStatusUpdate, statusLabels, statusTaskLabel } from '@/contracts/status-update';
import type { SlackTransport } from '../application/workflows/status-update/slack-delivery';

export function createSlackWebhook(
  {webhookUrl,publicUrl}: {webhookUrl:string;publicUrl:string},
  request:typeof fetch = fetch,
): SlackTransport {
  const taskUrl = (id:string) => new URL('?taskId='+id,publicUrl).href;
  return async sections => {
    const elements = statusLabels.map(({key,label,empty}) => {
      const heading = {type:'rich_text_section',elements:[{type:'text',text:label,style:{bold:true}}]};
      if (!sections[key].length) return [heading,{type:'rich_text_section',elements:[{type:'text',text:empty}]}];
      return [heading,{type:'rich_text_list',style:'bullet',elements:sections[key].map(task => ({
        type:'rich_text_section',elements:[{type:'link',text:statusTaskLabel(task),url:taskUrl(task.id)}],
      }))}];
    }).flat();
    try {
      const response = await request(webhookUrl,{
        method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10_000),
        body:JSON.stringify({
          text:formatStatusUpdate(sections,taskUrl),mrkdwn:false,unfurl_links:false,unfurl_media:false,
          blocks:[{type:'rich_text',elements}],
        }),
      });
      if (response.status === 200 && (await response.text()).trim() === 'ok') return {state:'sent'};
      if (response.status === 429) {
        const delay = Number(response.headers.get('retry-after'));
        return {state:'failed',error:'rate_limited',retryAfterSeconds:Number.isFinite(delay) && delay > 0 ? delay : 60};
      }
      if (response.status >= 400 && response.status < 500) return {state:'failed',error:'webhook_rejected'};
    } catch {
      // A connection can fail after Slack has received the message.
    }
    return {state:'unknown',error:'acknowledgement_missing'};
  };
}
