import { DraftVersionSchema } from './slack-delivery';
import { z } from 'zod';
import { StatusSectionsSchema, StatusSnapshotSchema } from './status-update';
import { ErrorDetailsSchema } from './errors';
import { SubtaskDraftSchema, TaskIdSchema } from './tasks';

export const RunIdSchema = z.uuid();
export const PrioritizeSchema = z.strictObject({});
export const DecomposeSchema = z.strictObject({ taskId: TaskIdSchema });

const versionSchema = z.int().nonnegative();

const answerSchema = z.strictObject({
  questionId: z.uuid(),
  text: z.string().trim().min(1).max(2000),
});

export const ContinueAgentSchema = z.strictObject({
  version: versionSchema,
  answers: z.array(answerSchema).min(1).max(3).refine(
    (answers) => new Set(answers.map(({ questionId }) => questionId.toLowerCase())).size === answers.length,
    'Each question may be answered only once.',
  ),
});

const recommendationSchema = z.strictObject({
  taskId: TaskIdSchema,
  reason: z.string().trim().min(1).max(1000),
});

const prioritizationFields = {
  recommendations: z.array(recommendationSchema).max(3).refine(
    (recommendations) => new Set(recommendations.map(({ taskId }) => taskId.toLowerCase())).size === recommendations.length,
    'Each task may be recommended only once.',
  ),
  context: z.strictObject({ truncated: z.boolean(), total: z.int().nonnegative() }),
};

export const PrioritizationResultSchema = z.strictObject({ runId: RunIdSchema, ...prioritizationFields });

const DailyPlanSchema = PrioritizationResultSchema.extend({date:z.iso.date(),generatedAt:z.iso.datetime()});
export const DailyPlansSchema = z.strictObject({today:DailyPlanSchema.nullable(),yesterday:DailyPlanSchema.nullable()});
export type DailyPlan = z.infer<typeof DailyPlanSchema>;

export const StatusUpdateRequestSchema = z.strictObject({});
const statusMessage = z.strictObject({message:z.string().min(1)});
export const StatusUpdateSchema = statusMessage.extend({
  generatedAt:z.iso.datetime(),runId:RunIdSchema,sections:StatusSectionsSchema.optional(),draftVersion:DraftVersionSchema.optional(),
});

const clarificationSchema = z.strictObject({
  type: z.literal('needs_clarification'),
  questions: z.array(z.strictObject({ id: z.uuid(), text: z.string().trim().min(1) })).min(1).max(3),
});

const proposalSchema = z.strictObject({
  type: z.literal('proposal'),
  subtasks: z.array(SubtaskDraftSchema).min(3).max(7),
});

export const DecompositionPayloadSchema = z.union([clarificationSchema, proposalSchema]);
export const DecompositionResultSchema = z.strictObject({
  runId: RunIdSchema,
  version: versionSchema,
  result: DecompositionPayloadSchema,
});

const runFields = { runId: RunIdSchema, version: versionSchema };
const prioritizationRun = { ...runFields, kind: z.literal('prioritize'), taskId: z.null() };
const decompositionRun = { ...runFields, kind: z.literal('decompose'), taskId: TaskIdSchema };

export const AgentRunResponseSchema = z.union([
  z.strictObject({ ...prioritizationRun, status: z.literal('running') }),
  z.strictObject({ ...runFields, kind:z.literal('status-update'),taskId:z.null(),status:z.literal('running') }),
  z.strictObject({ ...runFields, kind:z.literal('status-update'),taskId:z.null(),status:z.literal('completed'),result:z.union([statusMessage,StatusSnapshotSchema]) }),
  z.strictObject({ ...decompositionRun, status: z.literal('running') }),
  z.strictObject({
    ...prioritizationRun,
    status: z.literal('completed'),
    result: z.strictObject(prioritizationFields),
  }),
  z.strictObject({
    ...decompositionRun,
    status: z.literal('completed'),
    result: proposalSchema,
  }),
  z.strictObject({
    ...decompositionRun,
    status: z.literal('awaiting_input'),
    result: clarificationSchema,
  }),
  z.strictObject({
    ...runFields,
    kind: z.enum(['prioritize', 'decompose', 'status-update']),
    taskId: TaskIdSchema.nullable(),
    status: z.literal('failed'),
    error: ErrorDetailsSchema,
  }),
]);

export type PrioritizeRequest = z.infer<typeof PrioritizeSchema>;
export type DecomposeRequest = z.infer<typeof DecomposeSchema>;
export type ContinueAgentRequest = z.infer<typeof ContinueAgentSchema>;
export type PrioritizationResult = z.infer<typeof PrioritizationResultSchema>;
export type DecompositionPayload = z.infer<typeof DecompositionPayloadSchema>;
export type DecompositionResult = z.infer<typeof DecompositionResultSchema>;
export type AgentRunResponse = z.infer<typeof AgentRunResponseSchema>;
