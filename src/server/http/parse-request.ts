import { z } from 'zod';
import { AppError } from '../core/errors';

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const fields: Record<string,string[]> = Object.create(null);
  for (const issue of parsed.error.issues) {
    const key = issue.path.join('.') || 'request';
    (fields[key] ??= []).push(issue.message);
  }
  throw new AppError('INVALID_INPUT','Check the request fields.',fields);
}

export async function parseBody<T>(schema: z.ZodType<T>, request: Request): Promise<T> {
  let body: unknown;
  try { body = await request.json(); }
  catch { throw new AppError('INVALID_INPUT','Request body must be valid JSON.'); }
  return parse(schema,body);
}

export function parseQuery(request: Request) {
  const params = new URL(request.url).searchParams;
  const fields = Object.fromEntries(params);
  if (Object.keys(fields).length !== params.size) throw new AppError('INVALID_INPUT','Query parameters must be unique.');
  return fields;
}
