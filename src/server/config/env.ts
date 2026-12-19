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
