import { expect, test } from 'vitest';
import { createOpenAiAdapter } from '@/server/modules/ai/infrastructure/openai.adapter';
import { finalMessage, functionCall, startOpenAiStub } from '../support/openai-http-stub';

const input = {
  instructions:'Read tasks',userInput:'Go',tools:[{name:'listTasks',description:'Read tasks',
    parameters:{type:'object',properties:{},required:[],additionalProperties:false}}],
  outputSchema:{type:'object',properties:{},required:[],additionalProperties:false},
  providerState:null,toolResults:[],signal:new AbortController().signal,
};
test('I07 the official SDK sends tool schemas and replays function and reasoning items', async () => {
  const reasoning = {type:'reasoning',id:'rs1',encrypted_content:'opaque',summary:[]};
  const stub = await startOpenAiStub(request => ({
    output:Array.isArray(request.input) && request.input.some(item => item.type === 'function_call_output')
      ? [finalMessage({result:'done'})] : [reasoning,functionCall('listTasks','one',{})],
  }));
  try {
    const adapter = createOpenAiAdapter({apiKey:'fixture',model:'fixture',baseURL:stub.baseURL});
    const first = await adapter.next(input);
    expect(first).toMatchObject({kind:'tools',calls:[{callId:'one',name:'listTasks',arguments:'{}'}]});
    const final = await adapter.next({...input,userInput:'',providerState:first.providerState,
      toolResults:[{callId:'one',name:'listTasks',value:[]}]});
    expect(final).toMatchObject({kind:'final',value:{result:'done'}});
    expect(stub.requests[0]).toMatchObject({instructions:'Read tasks',tools:[{type:'function',strict:true}],text:{format:{type:'json_schema',strict:true}}});
    expect(stub.requests[1].input).toEqual(expect.arrayContaining([reasoning,
      {type:'function_call_output',call_id:'one',output:'[]'}]));
  } finally { await stub.stop(); }
});
test('I08 maps HTTP failure, refusal and incomplete responses without retries', async () => {
  for (const [fixture,code] of [
    [{http:401},'AI_PROVIDER'],
    [{http:429,error:{code:'insufficient_quota',message:'private billing text'}},'AI_PROVIDER'],
    [{output:[{type:'message',role:'assistant',content:[{type:'refusal',refusal:'private provider text'}]}]},'AI_REFUSAL'],
    [{status:'incomplete'},'AI_INCOMPLETE'],
  ] as const) {
    const stub = await startOpenAiStub(() => ({...fixture,output:'output' in fixture ? [...fixture.output] : undefined}));
    try {
      const adapter = createOpenAiAdapter({apiKey:'fixture',model:'fixture',baseURL:stub.baseURL});
      await expect(adapter.next(input)).rejects.toMatchObject({code});
      expect(stub.requests).toHaveLength(1);
    } finally { await stub.stop(); }
  }
});

test('the adapter reports retryable failures and Retry-After without retrying internally', async () => {
  const cases: {http:number;headers?:Record<string,string>;reason:string;retryAfterMs?:number}[] = [
    {http:408,reason:'timeout'},
    {http:429,headers:{'Retry-After':'2'},reason:'rate_limit',retryAfterMs:2000},
    {http:503,headers:{'retry-after-ms':'350'},reason:'server',retryAfterMs:350},
  ];
  for (const {reason,retryAfterMs,...response} of cases) {
    const stub = await startOpenAiStub(() => response);
    try {
      const adapter = createOpenAiAdapter({apiKey:'fixture',model:'fixture',baseURL:stub.baseURL});
      await expect(adapter.next(input)).rejects.toMatchObject({code:'AI_PROVIDER',reason,retryAfterMs});
      expect(stub.requests).toHaveLength(1);
    } finally { await stub.stop(); }
  }
});
