import { z } from 'zod';

export const ErrorDetailsSchema = z.strictObject({
  code: z.string().min(1),
  message: z.string().min(1),
  fields: z.record(z.string(), z.array(z.string())).optional(),
});

export const ErrorResponseSchema = z.strictObject({ error: ErrorDetailsSchema });

export type ErrorDetails = z.infer<typeof ErrorDetailsSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
