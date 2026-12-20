import { ErrorResponseSchema } from '@/contracts/errors';
import type { ZodType } from 'zod';

export class ApiError extends Error {
  constructor(message: string, public readonly code: string, public readonly status: number) { super(message); }
}
export function messageFor(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export async function apiRequest<T>(path: string, init?: RequestInit, schema?: ZodType<T>): Promise<T> {
  const response = await fetch(path,init).catch(error => {
    if (init?.signal?.aborted) throw error;
    throw new ApiError('Could not reach DevLog. Check the connection and try again.','NETWORK_ERROR',0);
  });
  if (response.status === 204) return undefined as T;
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const result = ErrorResponseSchema.safeParse(value);
    throw new ApiError(result.success ? result.data.error.message : 'The request failed. Try again.',
      result.success ? result.data.error.code : 'REQUEST_FAILED',response.status);
  }
  if (!schema) return value as T;
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError('DevLog returned an invalid response.','INVALID_RESPONSE',response.status);
  return result.data;
}

export function jsonRequest(method: string, body: unknown, signal?: AbortSignal): RequestInit {
  return {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal};
}
