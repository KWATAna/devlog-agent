import { expect, test, vi } from 'vitest';
import { InvalidAgentOutput, runAgent } from './agent-runner';
import { TransientProviderError, type ExecutableTool, type LlmPort, type LlmTurn, type ToolCall } from './ports/llm.port';

const tool: ExecutableTool = {
  definition:{name:'read',description:'Read a task',parameters:{type:'object'}},
  parse(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Bad args');
    return value;
  },
  async execute() { return {title:'Actual task'}; },
};
const turn = (calls: ToolCall[] = [{callId:'one',name:'read',arguments:'{}'}]): LlmTurn =>
  ({kind:'tools',calls,providerState:['opaque']});
const final = (value: unknown): LlmTurn => ({kind:'final',value,providerState:[]});
function run(llm: LlmPort, options: Partial<Pick<Parameters<typeof runAgent>[0],'tools'|'signal'|'trace'>> = {}) {
  return runAgent({llm,instructions:'Read',userInput:'start',tools:[tool],outputSchema:{},
    async validateFinal(value) {
      if (value !== 'valid') throw new InvalidAgentOutput();
      return value;
    },...options});
}
test('U18–U19 returns matching tool results and opaque continuation', async () => {
  const next = vi.fn<LlmPort['next']>().mockResolvedValueOnce(turn()).mockResolvedValueOnce(final('valid'));
  expect((await run({next})).value).toBe('valid');
  expect(next.mock.calls[1][0]).toMatchObject({
    providerState:['opaque'],toolResults:[{callId:'one',value:{title:'Actual task'}}],
  });
});
test('U20 stops after six model calls', async () => {
  const next = vi.fn<LlmPort['next']>().mockResolvedValue(turn());
  await expect(run({next})).rejects.toMatchObject({code:'AGENT_LIMIT'});
  expect(next).toHaveBeenCalledTimes(6);
});
test('U21 executes at most 12 tool calls', async () => {
  const execute = vi.fn(tool.execute);
  const calls = Array.from({length:13},(_,i) => ({callId:String(i),name:'read',arguments:'{}'}));
  await expect(run({next:async () => turn(calls)},{tools:[{...tool,execute}]})).rejects.toMatchObject({code:'AGENT_LIMIT'});
  expect(execute).toHaveBeenCalledTimes(12);
});
test('U22 bounds even a provider that never settles', async () => {
  vi.useFakeTimers();
  try {
    const next = vi.fn<LlmPort['next']>(() => new Promise(() => {}));
    const failure = expect(run({next})).rejects.toMatchObject({code:'AI_TIMEOUT'});
    await vi.advanceTimersByTimeAsync(90_000);
    await failure;
    expect(next.mock.calls[0][0].signal.aborted).toBe(true);
  } finally { vi.useRealTimers(); }
});
test('U23 browser cancellation stops model wait', async () => {
  const abort = new AbortController();
  const outcome = expect(run({next:() => new Promise(() => {})},{signal:abort.signal}))
    .rejects.toMatchObject({code:'AI_CANCELLED'});
  abort.abort();
  await outcome;
});
test('U24 allows one output repair', async () => {
  const next = vi.fn<LlmPort['next']>().mockResolvedValueOnce(final({})).mockResolvedValueOnce(final('valid'));
  expect((await run({next})).value).toBe('valid');
  expect(next.mock.calls[1][0].repairMessage).toBeTruthy();
  const repeatedlyInvalid = vi.fn<LlmPort['next']>().mockResolvedValue(final({}));
  await expect(run({next:repeatedlyInvalid})).rejects.toMatchObject({code:'INVALID_AI_OUTPUT'});
  expect(repeatedlyInvalid).toHaveBeenCalledTimes(2);
});
test('U25 rejects unregistered and malformed calls without executing a tool', async () => {
  const execute = vi.fn(tool.execute);
  const next = vi.fn<LlmPort['next']>().mockResolvedValueOnce(turn([
    {callId:'a',name:'deleteTask',arguments:'{}'},{callId:'b',name:'read',arguments:'{'},
  ])).mockResolvedValueOnce(final('valid'));
  const trace = vi.fn();
  await run({next},{tools:[{...tool,execute}],trace});
  expect(execute).not.toHaveBeenCalled();
  expect(trace.mock.calls.map(([event]) => event)).toMatchObject([
    {event:'agent.tool',status:'error',tool:'unknown',errorCode:'UNKNOWN_TOOL'},
    {event:'agent.tool',status:'error',tool:'read',errorCode:'INVALID_ARGUMENTS'},
  ]);
  expect(next.mock.calls[1][0].toolResults).toEqual([
    {callId:'a',name:'deleteTask',value:{error:'UNKNOWN_TOOL'}},
    {callId:'b',name:'read',value:{error:'INVALID_ARGUMENTS'}},
  ]);
});

test('the retry budget is shared across model rounds and successful tool calls are not replayed', async () => {
  const error = new TransientProviderError('server');
  const next = vi.fn<LlmPort['next']>()
    .mockRejectedValueOnce(error).mockResolvedValueOnce(turn()).mockRejectedValue(error);
  const execute = vi.fn(tool.execute);
  const trace = vi.fn();
  await expect(run({next},{tools:[{...tool,execute}],trace})).rejects.toMatchObject({code:'AI_PROVIDER'});
  expect(next).toHaveBeenCalledTimes(4);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(next.mock.calls[2][0]).toBe(next.mock.calls[3][0]);
  expect(trace.mock.calls.filter(([event]) => event.event === 'agent.retry').map(([event]) => event)).toMatchObject([
    {round:1,retry:1,delayMs:250},{round:2,retry:2,delayMs:500},
  ]);
});

test('a retry respects the remaining run time', async () => {
  const next = vi.fn<LlmPort['next']>().mockRejectedValue(new TransientProviderError('rate_limit',90_000));
  const trace = vi.fn();
  await expect(run({next},{trace})).rejects.toMatchObject({code:'AI_PROVIDER'});
  expect(next).toHaveBeenCalledTimes(1);
  expect(trace).not.toHaveBeenCalled();
});

test('cancelling during backoff stops any further provider request', async () => {
  const controller = new AbortController();
  const next = vi.fn<LlmPort['next']>().mockRejectedValue(new TransientProviderError('rate_limit',30_000));
  await expect(run({next},{signal:controller.signal,trace:event => {
    if (event.event === 'agent.retry') controller.abort();
  }})).rejects.toMatchObject({code:'AI_CANCELLED'});
  expect(next).toHaveBeenCalledTimes(1);
});
