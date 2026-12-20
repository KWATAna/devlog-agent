import 'server-only';
import OpenAI from 'openai';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { AppError } from '@/server/core/errors';
import type { JsonValue, LlmPort } from '../application/ports/llm.port';

const HISTORY_LIMIT = 2 * 1024 * 1024;
const outputError = () => new AppError('AI_PROVIDER','The AI provider could not complete the request. Try again.');
function boundedJson(value: unknown) {
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > HISTORY_LIMIT) {
    throw new AppError('AGENT_LIMIT','The AI run reached its context limit. Try a narrower task.');
  }
  return json;
}

export function createOpenAiAdapter({apiKey,model,baseURL}: {
  apiKey: string; model: string; baseURL?: string;
}): LlmPort {
  const client = new OpenAI({apiKey,baseURL,maxRetries:0});

  return {
    async next({instructions,userInput,tools,outputSchema,providerState,toolResults,repairMessage,signal}) {
      const history = Array.isArray(providerState) ? providerState as unknown as ResponseInputItem[] : [];
      const input: ResponseInputItem[] = [...history];
      if (userInput) input.push({role:'user',content:userInput});
      for (const result of toolResults) {
        input.push({type:'function_call_output',call_id:result.callId,output:JSON.stringify(result.value)});
      }
      if (repairMessage) input.push({role:'user',content:repairMessage});
      boundedJson(input);

      let response;
      try {
        response = await client.responses.create({
          model,instructions,input,store:false,include:['reasoning.encrypted_content'],
          max_output_tokens:8000,
          tools:tools.map(tool => ({...tool,type:'function',strict:true})),
          text:{format:{type:'json_schema',name:'devlog_result',strict:true,schema:outputSchema}},
        },{signal});
      } catch {
        signal.throwIfAborted();
        throw outputError();
      }
      if (response.status === 'incomplete') throw new AppError('AI_INCOMPLETE','The AI response was incomplete. Try again.');
      if (response.status !== 'completed' || !Array.isArray(response.output)) throw outputError();
      const calls = [];
      const messages: string[] = [];
      for (const item of response.output) {
        if (item.type === 'function_call') {
          calls.push({name:item.name,callId:item.call_id,arguments:item.arguments});
        } else if (item.type === 'message') {
          for (const content of item.content) {
            if (content.type === 'refusal') throw new AppError('AI_REFUSAL','The AI declined this request.');
            if (content.type === 'output_text') messages.push(content.text);
          }
        } else if (item.type !== 'reasoning') {
          throw outputError();
        }
      }
      const state = JSON.parse(boundedJson([...input,...response.output])) as JsonValue;
      if (calls.length) return {kind:'tools',calls,providerState:state};
      let value: unknown;
      try { value = JSON.parse(messages.join('')); } catch { value = undefined; }
      return {kind:'final',value,providerState:state};
    },
  };
}
