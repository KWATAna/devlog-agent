import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { createSlackWebhook } from '@/server/modules/ai/infrastructure/slack-webhook';

import { createSlackDelivery, draftVersion, type SlackTransport } from '@/server/modules/ai/application/workflows/status-update/slack-delivery';
import { createSlackDeliveryRepository } from '@/server/modules/ai/infrastructure/drizzle-slack-delivery.repository';
import { createSlackHandlers } from '@/server/http/slack.handlers';
import { createTestDatabase } from '../support/database';

test('builds literal linked Slack bullets and waits for an explicit webhook acknowledgement', async () => {
  const section = {done:[{id:'00000000-0000-4000-8000-000000000001',title:'Test <@here> & CSV'}],inProgress:[],next:[]};
  const send = createSlackWebhook({
    webhookUrl:'https://hooks.slack.com/services/T00/B00/fixture',publicUrl:'https://devlog.example/work/',
  },async (_url,init) => {
    expect(init?.redirect).toBe('error');
    const body = JSON.parse(String(init?.body));
    expect(body.text).toContain('Test <@here> & CSV');
    expect(body.blocks[0].elements[1].elements[0].elements).toEqual([{
      type:'link',url:'https://devlog.example/work/?taskId='+section.done[0].id,text:'DEV-000000 — Test <@here> & CSV',
    }]);
    return new Response('ok');
  });
  expect(await send(section)).toEqual({state:'sent'});
});

test('classifies Slack throttling, definite rejection and unconfirmed transport failure', async () => {
  const config = {webhookUrl:'https://hooks.slack.com/services/T00/B00/fixture',publicUrl:'https://devlog.example/'};
  const empty = {done:[],inProgress:[],next:[]};
  expect(await createSlackWebhook(config,async () => new Response('',{status:429,headers:{'Retry-After':'7'}}))(empty))
    .toEqual({state:'failed',error:'rate_limited',retryAfterSeconds:7});
  expect(await createSlackWebhook(config,async () => new Response('channel_is_archived',{status:404}))(empty))
    .toEqual({state:'failed',error:'webhook_rejected'});
  expect(await createSlackWebhook(config,async () => {throw new DOMException('timeout','TimeoutError');})(empty))
    .toEqual({state:'unknown',error:'acknowledgement_missing'});
});

function fixture(send:SlackTransport) {
  const database = createTestDatabase();
  let now = new Date('2026-12-02T06:00:00Z');
  const planDate = '2026-12-02';
  const draft = {
    runId:randomUUID(),generatedAt:now.toISOString(),planDate,sections:{done:[],inProgress:[],next:[] as {id:string;title:string}[]},
  };
  const plan = {runId:randomUUID(),generatedAt:now.toISOString(),date:planDate,recommendations:[],
    context:{truncated:false,total:0}};
  const ai = {
    dailyPlans:vi.fn(async () => ({today:plan,yesterday:null})),
    latestStatusUpdate:vi.fn(async ():Promise<typeof draft|null> => draft),
    statusUpdate:vi.fn(async () => draft),
  };
  const createService = (scheduleTime?:string) => createSlackDelivery({
    ai,send,channelLabel:'#engineering',scheduleTime,deliveries:createSlackDeliveryRepository(database.handle),
    clock:{now:() => now},idGenerator:{next:randomUUID},
  });
  return {database,draft,ai,createService,input:{runId:draft.runId,draftVersion:draftVersion(draft)},
    setNow:(value:string) => {now = new Date(value);}};
}

test('manual and scheduled requests share one delivery claim that survives reopening SQLite', async () => {
  let unblock!: () => void;
  let started!: () => void;
  const inFlight = new Promise<void>(resolve => {started = resolve;});
  const sending = new Promise<void>(resolve => {unblock = resolve;});
  const send = vi.fn<SlackTransport>(async () => {started();await sending;return {state:'sent'};});
  const sample = fixture(send);
  try {
    const service = sample.createService();
    const manual = service.manual(sample.input);
    await inFlight;
    try {
      expect(await service.scheduled()).toMatchObject({state:'in_progress'});
    } finally { unblock(); }
    expect(await manual).toMatchObject({state:'sent',channelLabel:'#engineering'});
    sample.database.reopen();
    const reopened = sample.createService();
    expect(await reopened.scheduled()).toMatchObject({state:'already_sent'});
    expect(await reopened.manual(sample.input)).toMatchObject({state:'already_sent'});
    expect(send).toHaveBeenCalledTimes(1);
    expect(sample.ai.statusUpdate).not.toHaveBeenCalled();
  } finally { sample.database.cleanup(); }
});

test('binds manual confirmation to the current draft and holds unconfirmed deliveries', async () => {
  const send = vi.fn<SlackTransport>(async () => ({state:'unknown',error:'acknowledgement_missing'}));
  const sample = fixture(send);
  try {
    const service = sample.createService();
    const next = {id:randomUUID(),title:'Reordered plan'};
    const draft = {...sample.draft,sections:{...sample.draft.sections,next:[next]}};
    sample.ai.latestStatusUpdate.mockResolvedValue(draft);
    await expect(service.manual(sample.input)).rejects.toMatchObject({code:'DRAFT_CHANGED'});
    expect(send).not.toHaveBeenCalled();
    expect(await service.manual({...sample.input,draftVersion:draftVersion(draft)})).toMatchObject({state:'unknown'});
    expect(await service.scheduled()).toMatchObject({state:'unknown'});
    expect(send).toHaveBeenCalledTimes(1);
  } finally { sample.database.cleanup(); }
});

test('the scheduler uses a current saved plan and a current draft inside the Kyiv morning window', async () => {
  const send = vi.fn<SlackTransport>(async () => ({state:'sent'}));
  const sample = fixture(send);
  try {
    const service = sample.createService();
    sample.setNow('2026-12-02T05:59:59Z');
    expect(await service.scheduled()).toEqual({state:'skipped',reason:'outside_morning_window'});
    sample.setNow('2026-12-02T06:05:00Z');
    sample.ai.dailyPlans.mockResolvedValueOnce({today:{
      ...((await sample.ai.dailyPlans()).today),date:'2026-12-01',
    },yesterday:null});
    expect(await service.scheduled()).toEqual({state:'skipped',reason:'missing_daily_plan'});
    expect(sample.ai.statusUpdate).not.toHaveBeenCalled();
    sample.ai.latestStatusUpdate.mockResolvedValueOnce(null);
    expect(await service.scheduled()).toMatchObject({state:'sent'});
    expect(sample.ai.statusUpdate).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    sample.setNow('2026-12-02T07:00:00Z');
    expect(await service.scheduled()).toEqual({state:'skipped',reason:'outside_morning_window'});
  } finally { sample.database.cleanup(); }
});

test('Slack handlers require separate backend credentials for scheduled and manual actions', async () => {
  const sample = fixture(async () => ({state:'sent'}));
  try {
    const env = {DEVLOG_CRON_SECRET:'fixture-cron',DEVLOG_SLACK_PROXY_SECRET:'fixture-proxy'};
    const handlers = createSlackHandlers({
      service:sample.createService(),channelLabel:'#engineering',publicOrigin:'https://devlog.example',
    },env);
    const post = (headers:HeadersInit = {}) => new Request('https://devlog.example/',{
      method:'POST',headers,body:JSON.stringify(sample.input),
    });
    expect((await handlers.publish(post())).status).toBe(403);
    expect((await handlers.publish(post({Authorization:'Bearer fixture-proxy'}))).status).toBe(403);
    expect((await handlers.send(post({'x-devlog-slack-proxy-secret':'fixture-proxy',Origin:'https://elsewhere.example'}))).status).toBe(403);
    expect((await handlers.send(post({Origin:'https://devlog.example'}))).status).toBe(403);
    const allowed = await handlers.send(post({'x-devlog-slack-proxy-secret':'fixture-proxy',Origin:'https://devlog.example'}));
    expect(await allowed.json()).toMatchObject({state:'sent',channelLabel:'#engineering'});
    const repeated = await handlers.publish(post({Authorization:'Bearer fixture-cron'}));
    expect(await repeated.json()).toMatchObject({state:'already_sent'});
    expect((await createSlackHandlers(null,env).publish(post({Authorization:'Bearer fixture-cron'}))).status).toBe(503);
  } finally { sample.database.cleanup(); }
});

test('a configured 13:08 Kyiv schedule starts at the requested minute and retains the daily deduplication', async () => {
  const send = vi.fn<SlackTransport>(async () => ({state:'sent'}));
  const sample = fixture(send);
  try {
    const service = sample.createService('13:08');
    sample.setNow('2026-12-02T11:07:59Z');
    expect(await service.scheduled()).toMatchObject({state:'skipped',reason:'outside_morning_window'});
    sample.setNow('2026-12-02T11:08:00Z');
    expect(await service.scheduled()).toMatchObject({state:'sent'});
    expect(await service.scheduled()).toMatchObject({state:'already_sent'});
    expect(send).toHaveBeenCalledTimes(1);
  } finally { sample.database.cleanup(); }
});
