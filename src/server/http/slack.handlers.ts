import { createHash, timingSafeEqual } from 'node:crypto';
import { SlackSendRequestSchema } from '@/contracts/slack-delivery';
import { AppError } from '../core/errors';
import type { createSlackDelivery } from '../modules/ai/application/workflows/status-update/slack-delivery';
import { handle } from './error-response';
import { parseBody } from './parse-request';
import { freshJson } from './task-response';

type Integration = {service:ReturnType<typeof createSlackDelivery>;channelLabel:string;publicOrigin:string};

function secretMatches(actual:string|null,expected:string|undefined) {
  if (!expected || !actual) return false;
  const digest = (value:string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(actual),digest(expected));
}

function localOrigin(value:string|undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname)
      && value === url.origin ? url : null;
  } catch { return null; }
}

export function createSlackHandlers(integration:Integration|null, env:Readonly<Record<string,string|undefined>> = process.env) {
  const forbidden = () => new AppError('SLACK_FORBIDDEN','This request is not authorized to send to Slack.');
  const unconfigured = () => new AppError('SLACK_NOT_CONFIGURED','Configure the Slack webhook and shared DevLog URL.');
  function manualAccess(request:Request) {
    const origin = request.headers.get('origin');
    const local = env.NODE_ENV === 'development' ? localOrigin(env.DEVLOG_SLACK_LOCAL_ORIGIN) : null;
    if (local && request.headers.get('host') === local.host && (request.method === 'GET' || origin === local.origin)) return true;
    return secretMatches(request.headers.get('x-devlog-slack-proxy-secret'),env.DEVLOG_SLACK_PROXY_SECRET?.trim())
      && (request.method === 'GET' || origin === integration?.publicOrigin);
  }
  return {
    info:(request:Request) => handle(() => {
      if (!integration || !manualAccess(request)) return freshJson({configured:false,channelLabel:null,delivery:null});
      return freshJson({configured:true,channelLabel:integration.channelLabel,delivery:integration.service.getDelivery()});
    }),
    send:(request:Request) => handle(async () => {
      if (!integration) throw unconfigured();
      if (!manualAccess(request)) throw forbidden();
      return freshJson(await integration.service.manual(await parseBody(SlackSendRequestSchema,request)));
    }),
    publish:(request:Request) => handle(async () => {
      const secret = env.DEVLOG_CRON_SECRET?.trim();
      if (!secret || !secretMatches(request.headers.get('authorization'),'Bearer '+secret)) throw forbidden();
      if (!integration) throw unconfigured();
      return freshJson(await integration.service.scheduled());
    }),
  };
}
