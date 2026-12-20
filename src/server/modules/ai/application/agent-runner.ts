import { performance } from 'node:perf_hooks';
import { setTimeout as wait } from 'node:timers/promises';
import { AppError } from '@/server/core/errors';
import type { AgentTrace } from './agent-trace';
import { TransientProviderError, type ExecutableTool, type JsonValue, type LlmPort, type ToolCall, type ToolResult } from './ports/llm.port';

export const AGENT_TIMEOUT_MS = 90_000;
const MAX_MODEL_CALLS = 6;
const MAX_TOOL_CALLS = 12;
const RETRY_DELAYS_MS = [250,500];
const OUTPUT_LIMIT = 64 * 1024;

export class InvalidAgentOutput extends Error {}
const limits = () => new AppError('AGENT_LIMIT','The AI run reached its execution limit. Try again with more detail.');

async function abortable<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let onAbort: () => void = () => {};
  try {
    return await Promise.race([
      new Promise<never>((_,reject) => {
        onAbort = () => reject(signal.reason);
        signal.addEventListener('abort',onAbort,{once:true});
      }),
      operation(),
    ]);
  } finally { signal.removeEventListener('abort',onAbort); }
}

const toolErrors = new Set(['UNKNOWN_TOOL','INVALID_ARGUMENTS','OUTPUT_TOO_LARGE','TOOL_UNAVAILABLE','OUTSIDE_TASK_SCOPE']);

async function execute(call: ToolCall, tool: ExecutableTool | undefined, signal: AbortSignal): Promise<JsonValue> {
  if (!tool) return {error:'UNKNOWN_TOOL'};
  let args: unknown;
  try {
    if (Buffer.byteLength(call.arguments) > OUTPUT_LIMIT) return {error:'INVALID_ARGUMENTS'};
    args = tool.parse(JSON.parse(call.arguments));
  } catch { return {error:'INVALID_ARGUMENTS'}; }
  try {
    const value = await abortable(signal, () => tool.execute(args,signal));
    return Buffer.byteLength(JSON.stringify(value)) <= OUTPUT_LIMIT ? value : {error:'OUTPUT_TOO_LARGE'};
  } catch {
    signal.throwIfAborted();
    return {error:'TOOL_UNAVAILABLE'};
  }
}

function toolOutcome(value: JsonValue) {
  if (Array.isArray(value)) return {status:'ok' as const,resultCount:value.length};
  if (value === null || typeof value !== 'object') return {status:'ok' as const};
  if (typeof value.error === 'string') {
    return {status:'error' as const,errorCode:toolErrors.has(value.error) ? value.error : 'TOOL_ERROR'};
  }
  if (Array.isArray(value.tasks)) return {status:'ok' as const,resultCount:value.tasks.length};
  if (Array.isArray(value.done) && Array.isArray(value.inProgress)) {
    return {status:'ok' as const,resultCount:value.done.length + value.inProgress.length};
  }
  return {status:'ok' as const};
}

export async function runAgent<T>(input: {
  llm: LlmPort;
  instructions: string;
  userInput: string;
  tools: ExecutableTool[];
  outputSchema: Record<string,unknown>;
  providerState?: JsonValue;
  signal?: AbortSignal;
  trace?: AgentTrace;
  validateFinal(value: unknown, observations: ToolResult[]): Promise<T>;
}) {
  const controller = new AbortController();
  const cancel = () => controller.abort(new AppError('AI_CANCELLED','The AI run was cancelled.'));
  const deadline = Date.now()+AGENT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(new AppError('AI_TIMEOUT','The AI run timed out. Try again.')),AGENT_TIMEOUT_MS);
  const signal = controller.signal;
  if (input.signal?.aborted) cancel();
  input.signal?.addEventListener('abort',cancel,{once:true});

  let retries = 0;
  async function nextWithRetry(modelInput: Parameters<LlmPort['next']>[0], round: number) {
    while (true) {
      try {
        return await abortable(signal, () => input.llm.next(modelInput));
      } catch (error) {
        signal.throwIfAborted();
        const backoff = RETRY_DELAYS_MS[retries];
        if (!(error instanceof TransientProviderError) || backoff === undefined) throw error;
        const delayMs = Math.max(backoff,error.retryAfterMs ?? 0);
        if (delayMs >= deadline-Date.now()) throw error;
        input.trace?.({event:'agent.retry',round,retry:++retries,delayMs,reason:error.reason});
        await abortable(signal, () => wait(delayMs,undefined,{signal}));
      }
    }
  }

  try {
    const registry = new Map(input.tools.map(tool => [tool.definition.name,tool]));
    const tools = input.tools.map(tool => tool.definition);
    const observations: ToolResult[] = [];
    let pending: ToolResult[] = [];
    let providerState = input.providerState ?? null;
    let repairs = 0;
    let repairMessage: string | undefined;
    for (let round = 1; round <= MAX_MODEL_CALLS; round++) {
      const turn = await nextWithRetry({
        instructions:input.instructions,userInput:round === 1 ? input.userInput : '',
        tools,outputSchema:input.outputSchema,providerState,toolResults:pending,repairMessage,signal,
      },round);
      providerState = turn.providerState;
      pending = [];
      repairMessage = undefined;
      if (turn.kind === 'tools') {
        for (const call of turn.calls) {
          if (observations.length >= MAX_TOOL_CALLS) throw limits();
          const tool = registry.get(call.name);
          const toolName = tool?.definition.name ?? 'unknown';
          const start = performance.now();
          let value: JsonValue;
          try {
            value = await execute(call,tool,signal);
          } catch (error) {
            input.trace?.({
              event:'agent.tool',round,tool:toolName,status:'error',
              durationMs:Math.round(performance.now()-start),
              errorCode:error instanceof AppError ? error.code : 'TOOL_UNAVAILABLE',
            });
            throw error;
          }
          input.trace?.({event:'agent.tool',round,tool:toolName,durationMs:Math.round(performance.now()-start),...toolOutcome(value)});
          const result = {callId:call.callId,name:call.name,value};
          pending.push(result);
          observations.push(result);
        }
      } else {
        try {
          const serial = JSON.stringify(turn.value);
          if (!serial || Buffer.byteLength(serial) > OUTPUT_LIMIT) throw new InvalidAgentOutput();
          const value = await abortable(signal, () => input.validateFinal(turn.value,observations));
          return {value,providerState};
        } catch (error) {
          signal.throwIfAborted();
          if (!(error instanceof InvalidAgentOutput)) throw error;
          if (repairs++ > 0) throw new AppError('INVALID_AI_OUTPUT','The AI returned an unusable result. Try again.');
          if (round < MAX_MODEL_CALLS) input.trace?.({event:'agent.repair',round});
          repairMessage = 'The prior result was invalid. Read the required task data and return a corrected structured result.';
        }
      }
    }
    throw limits();
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener('abort',cancel);
  }
}
