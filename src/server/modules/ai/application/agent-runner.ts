import { AppError } from '@/server/core/errors';
import type { ExecutableTool, JsonValue, LlmPort, ToolCall, ToolResult } from './ports/llm.port';

export const AGENT_TIMEOUT_MS = 90_000;
const MAX_MODEL_CALLS = 6;
const MAX_TOOL_CALLS = 12;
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

export async function runAgent<T>(input: {
  llm: LlmPort;
  instructions: string;
  userInput: string;
  tools: ExecutableTool[];
  outputSchema: Record<string,unknown>;
  providerState?: JsonValue;
  signal?: AbortSignal;
  validateFinal(value: unknown, observations: ToolResult[]): Promise<T>;
}) {
  const controller = new AbortController();
  const cancel = () => controller.abort(new AppError('AI_CANCELLED','The AI run was cancelled.'));
  const timer = setTimeout(() => controller.abort(new AppError('AI_TIMEOUT','The AI run timed out. Try again.')),AGENT_TIMEOUT_MS);
  const signal = controller.signal;
  if (input.signal?.aborted) cancel();
  input.signal?.addEventListener('abort',cancel,{once:true});

  try {
    const registry = new Map(input.tools.map(tool => [tool.definition.name,tool]));
    const observations: ToolResult[] = [];
    let pending: ToolResult[] = [];
    let providerState = input.providerState ?? null;
    let repairs = 0;
    let repairMessage: string | undefined;
    for (let round = 0; round < MAX_MODEL_CALLS; round++) {
      const turn = await abortable(signal, () => input.llm.next({
        instructions:input.instructions,userInput:round === 0 ? input.userInput : '',
        tools:input.tools.map(tool => tool.definition),outputSchema:input.outputSchema,
        providerState,toolResults:pending,repairMessage,signal,
      }));
      providerState = turn.providerState;
      pending = [];
      repairMessage = undefined;
      if (turn.kind === 'tools') {
        for (const call of turn.calls) {
          if (observations.length >= MAX_TOOL_CALLS) throw limits();
          const value = await execute(call,registry.get(call.name),signal);
          pending.push({callId:call.callId,name:call.name,value});
          observations.push(pending[pending.length-1]);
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
