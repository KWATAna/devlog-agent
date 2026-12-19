import { z } from 'zod';
import { InvalidAgentOutput } from '../application/agent-runner';

const recommendation = z.strictObject({
  taskId:z.uuid(),reason:z.string().trim().min(1).max(1000),
});
export const prioritizationOutput = z.strictObject({result:z.array(recommendation).max(3)});

const clarification = z.strictObject({
  type:z.literal('needs_clarification'),
  questions:z.array(z.strictObject({text:z.string().trim().min(1).max(500)})).min(1).max(3),
});
const proposal = z.strictObject({
  type:z.literal('proposal'),
  subtasks:z.array(z.strictObject({
    title:z.string().trim().min(1).max(160),
    description:z.string().trim().max(10000),
    priority:z.enum(['low','medium','high']),
  })).min(3).max(7),
});
export const decompositionOutput = z.strictObject({result:z.union([clarification,proposal])});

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
