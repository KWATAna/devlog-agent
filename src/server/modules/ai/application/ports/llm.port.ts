export type JsonValue = null | boolean | number | string | JsonValue[] | {[key: string]: JsonValue};
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string,unknown>;
}
export interface ToolCall { callId: string; name: string; arguments: string }
export interface ToolResult { callId: string; name: string; value: JsonValue }
export interface ExecutableTool {
  definition: ToolDefinition;
  parse(args: unknown): unknown;
  execute(args: unknown, signal: AbortSignal): Promise<JsonValue>;
}
export interface LlmInput {
  instructions: string;
  userInput: string;
  tools: ToolDefinition[];
  outputSchema: Record<string,unknown>;
  providerState: JsonValue;
  toolResults: ToolResult[];
  repairMessage?: string;
  signal: AbortSignal;
}
export type LlmTurn =
  | {kind:'tools';calls:ToolCall[];providerState:JsonValue}
  | {kind:'final';value:unknown;providerState:JsonValue};
export interface LlmPort {
  next(input: LlmInput): Promise<LlmTurn>;
}
