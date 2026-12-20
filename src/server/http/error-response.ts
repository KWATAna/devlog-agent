import { AppError } from '../core/errors';

const statuses = new Map([
  ['NOTE_SOURCE_UNAVAILABLE',422],
  ['SLACK_NOT_CONFIGURED',503],['SLACK_FORBIDDEN',403],['DRAFT_CHANGED',409],
  ['INVALID_INPUT',400],['NOT_FOUND',404],['INVALID_PARENT',409],
  ['IDEMPOTENCY_CONFLICT',409],['SUBTASK_ALREADY_EXISTS',409],['TASK_CHANGED',409],
  ['RUN_CONFLICT',409],['AI_NOT_CONFIGURED',503],['AI_TIMEOUT',504],
  ['AI_CANCELLED',409],['AGENT_LIMIT',502],['INVALID_AI_OUTPUT',502],
  ['INSUFFICIENT_CONTEXT',502],['AI_PROVIDER',502],['AI_REFUSAL',502],['AI_INCOMPLETE',502],
]);

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError && statuses.has(error.code)) {
    const {code,message,fields} = error;
    return Response.json({error:{code,message,fields}}, {status:statuses.get(code)});
  }
  return Response.json({error:{code:'INTERNAL_ERROR',message:'Something went wrong. Please try again.'}}, {status:500});
}

export function handle(operation: () => Response | Promise<Response>) {
  return Promise.resolve().then(operation).catch(errorResponse);
}
