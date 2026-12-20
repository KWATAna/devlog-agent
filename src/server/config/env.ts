import { AppError } from '../core/errors';

type Environment = Readonly<Record<string, string | undefined>>;

type CoreConfig = { databasePath: string };
type AiConfig = { apiKey: string; model: string; baseURL?: string };

export function getCoreConfig(env: Environment = process.env): CoreConfig {
  return { databasePath: env.DATABASE_PATH?.trim() || 'data/devlog.sqlite' };
}

export function getAiConfig(env: Environment = process.env): AiConfig {
  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.OPENAI_MODEL?.trim();
  if (!apiKey || !model) {
    throw new AppError('AI_NOT_CONFIGURED', 'Set OPENAI_API_KEY and OPENAI_MODEL to enable AI features.');
  }

  const baseURL = env.OPENAI_BASE_URL?.trim();
  return baseURL ? { apiKey, model, baseURL } : { apiKey, model };
}

export function getSlackConfig(env: Environment = process.env) {
  function httpsUrl(value: string | undefined) {
    try {
      const url = new URL(value?.trim() ?? '');
      return url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search ? url : null;
    } catch {
      return null;
    }
  }
  const webhook = httpsUrl(env.SLACK_WEBHOOK_URL);
  const site = httpsUrl(env.DEVLOG_PUBLIC_URL);
  const channelLabel = env.SLACK_CHANNEL_LABEL?.trim() || '';
  if (!webhook || webhook.host !== 'hooks.slack.com' || !/^\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(webhook.pathname)
      || !site || !channelLabel) return null;
  return {webhookUrl:webhook.href,publicUrl:site.href,channelLabel};
}

export function getSlackScheduleTime(env: Environment = process.env) {
  const value = env.DEVLOG_SLACK_SCHEDULE_TIME?.trim() || '08:00';
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new AppError('SLACK_NOT_CONFIGURED','Set DEVLOG_SLACK_SCHEDULE_TIME in HH:MM format.');
  }
  return value;
}
