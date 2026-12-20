import { createHash } from 'node:crypto';
import { AppError } from '@/server/core/errors';
import type { Clock, IdGenerator } from '@/server/core/runtime';
import { PLAN_TIME_ZONE, planDate } from '../../../domain/plan-date';
import type { createPlanMyDay } from '../plan-my-day/workflow';
import type { createStatusUpdate, StatusDraft } from './workflow';

type Draft = Extract<StatusDraft,{sections:unknown}>;
type Source = 'manual'|'scheduled';
export type DeliveryState = 'sending'|'sent'|'failed'|'unknown';
export type Delivery = {
  date:string;attemptId:string;runId:string|null;source:Source;state:DeliveryState;
  channelLabel:string;updatedAt:Date;error:string|null;retryAt:Date|null;
};
export type SlackTransport = (sections:Draft['sections']) => Promise<
  {state:'sent'} | {state:'unknown';error:string} | {state:'failed';error:string;retryAfterSeconds?:number}
>;

export interface DeliveryRepository {
  get(date:string, now:Date): Delivery | null;
  claim(delivery:Delivery): Delivery;
  attachRun(delivery:Delivery,runId:string): boolean;
  finish(delivery:Delivery,outcome:Pick<Delivery,'state'|'updatedAt'|'error'|'retryAt'>): Delivery | null;
}

export function draftVersion(draft: Draft) {
  return createHash('sha256').update(JSON.stringify([draft.runId,draft.planDate,draft.sections])).digest('hex');
}

function structuredDraft(draft: StatusDraft | null,date:string): Draft | null {
  return draft && 'sections' in draft && planDate(new Date(draft.generatedAt)) === date && draft.planDate === date
    ? draft : null;
}

const localTime = new Intl.DateTimeFormat('en-GB',{timeZone:PLAN_TIME_ZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

function minutesSinceMidnight(time: string) {
  const [hour,minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}
const draftChanged = () => new AppError('DRAFT_CHANGED','The status draft changed. Review today’s draft and confirm again.');

export function deliveryResult(delivery: Delivery, newSend = false) {
  const state = delivery.state === 'sending' ? 'in_progress'
    : delivery.state === 'sent' && !newSend ? 'already_sent' : delivery.state;
  return {
    state,channelLabel:delivery.channelLabel,sentAt:delivery.state === 'sent' ? delivery.updatedAt.toISOString() : null,
    error:delivery.error,retryAt:delivery.retryAt?.toISOString() ?? null,
  };
}

export function createSlackDelivery({ai,deliveries,clock,idGenerator,send,channelLabel,scheduleTime = '08:00'}: {
  ai:ReturnType<typeof createStatusUpdate> & Pick<ReturnType<typeof createPlanMyDay>,'dailyPlans'>;
  deliveries:DeliveryRepository;clock:Clock;idGenerator:IdGenerator;send:SlackTransport;channelLabel:string;scheduleTime?:string;
}) {
  const start = minutesSinceMidnight(scheduleTime);
  const inScheduleWindow = (now: Date) => {
    const elapsed = minutesSinceMidnight(localTime.format(now)) - start;
    return elapsed >= 0 && elapsed < 60;
  };

  async function publishStatusUpdate(date:string,source:Source,resolveDraft:() => Promise<Draft>) {
    const attempt: Delivery = {
      date,source,channelLabel,attemptId:idGenerator.next(),runId:null,state:'sending',
      updatedAt:clock.now(),error:null,retryAt:null,
    };
    const claimed = deliveries.claim(attempt);
    if (claimed.attemptId !== attempt.attemptId) return deliveryResult(claimed);

    function finish(state:DeliveryState,error:string|null,retryAt:Date|null = null) {
      const now = clock.now();
      const row = deliveries.finish(attempt,{state,error,retryAt,updatedAt:now}) ?? deliveries.get(date,now);
      if (!row) throw new Error('Missing delivery claim.');
      return deliveryResult(row,state === 'sent' && row.attemptId === attempt.attemptId);
    }

    let draft: Draft;
    try {
      draft = await resolveDraft();
      const now = clock.now();
      if (planDate(now) !== date || (source === 'scheduled' && !inScheduleWindow(now))) {
        return finish('failed','delivery_window_closed');
      }
    } catch (error) {
      finish('failed','draft_unavailable');
      throw error;
    }

    if (!deliveries.attachRun(attempt,draft.runId)) {
      const row = deliveries.get(date,clock.now());
      if (!row) throw new Error('Missing delivery claim.');
      return deliveryResult(row);
    }
    const outcome = await send(draft.sections).catch(() => ({state:'unknown',error:'acknowledgement_missing'} as const));
    if (outcome.state === 'sent') return finish('sent',null);
    const retryAt = 'retryAfterSeconds' in outcome && outcome.retryAfterSeconds
      ? new Date(clock.now().getTime()+outcome.retryAfterSeconds*1000) : null;
    return finish(outcome.state,outcome.error,retryAt);
  }

  return {
    getDelivery() {
      const now = clock.now();
      const record = deliveries.get(planDate(now),now);
      return record ? deliveryResult(record) : null;
    },
    async manual(input:{runId:string;draftVersion:string}) {
      const now = clock.now();
      const date = planDate(now);
      const existing = deliveries.get(date,now);
      if (existing && existing.state !== 'failed') return deliveryResult(existing);
      const draft = structuredDraft(await ai.latestStatusUpdate(),date);
      if (!draft || draft.runId !== input.runId || draftVersion(draft) !== input.draftVersion) throw draftChanged();
      return publishStatusUpdate(date,'manual',async () => draft);
    },
    async scheduled() {
      const now = clock.now();
      const date = planDate(now);
      if (!inScheduleWindow(now)) return {state:'skipped',reason:'outside_morning_window'} as const;
      const existing = deliveries.get(date,now);
      if (existing && existing.state !== 'failed') return deliveryResult(existing);
      if ((await ai.dailyPlans()).today?.date !== date) return {state:'skipped',reason:'missing_daily_plan'} as const;
      return publishStatusUpdate(date,'scheduled',async () => {
        const draft = structuredDraft(await ai.latestStatusUpdate(),date)
          ?? structuredDraft(await ai.statusUpdate(),date);
        if (!draft) throw draftChanged();
        return draft;
      });
    },
  };
}
