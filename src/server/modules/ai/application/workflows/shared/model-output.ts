import { z } from 'zod';
import { InvalidAgentOutput } from '../../agent-runner';
import type { ToolResult } from '../../ports/llm.port';

export const objectResult = (value: ToolResult['value']) => value && typeof value === 'object' && !Array.isArray(value) ? value : null;

export function successfulRead(observations: ToolResult[], name: string) {
  for (const observation of observations.toReversed()) {
    if (observation.name !== name) continue;
    const value = objectResult(observation.value);
    if (value && !('error' in value)) return value;
  }
  throw new InvalidAgentOutput();
}

export function modelSchema(schema: z.ZodType): Record<string,unknown> {
  const json = z.toJSONSchema(schema,{target:'draft-7'});
  delete json.$schema;
  return json;
}

export function parseOutput<T>(schema: z.ZodType<T>, data: unknown): T {
  const output = schema.safeParse(data);
  if (!output.success) throw new InvalidAgentOutput();
  return output.data;
}
