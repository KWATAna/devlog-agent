import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ResponseCreateParamsNonStreaming as Input } from 'openai/resources/responses/responses';

export function functionCall(name: string, callId: string, args: unknown) {
  return {type:'function_call',id:'fc_'+callId,call_id:callId,name,arguments:JSON.stringify(args),status:'completed'};
}
export function finalMessage(value: unknown) {
  return {type:'message',id:'msg_final',role:'assistant',status:'completed',
    content:[{type:'output_text',text:JSON.stringify(value),annotations:[]}]};
}
type FixtureResponse = {
  output?: unknown[];
  status?: string;
  http?: number;
  headers?: Record<string,string>;
  error?: {code:string;message?:string};
};
export async function startOpenAiStub(respond: (input: Input) => FixtureResponse) {
  const requests: Input[] = [];
  const server = createServer(async (request,response) => {
    try {
      if (request.method !== 'POST' || request.url !== '/v1/responses') {
        response.writeHead(404).end();
        return;
      }
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const input = JSON.parse(Buffer.concat(chunks).toString()) as Input;
      requests.push(input);
      const {output = [],status = 'completed',http = 200,headers,error} = respond(input);
      const body = error ? {error} : {
        id:'resp_'+requests.length,object:'response',created_at:0,model:input.model,status,output,
      };
      response.writeHead(http,{'Content-Type':'application/json',...headers}).end(JSON.stringify(body));
    } catch { response.writeHead(500).end(); }
  });
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  return {requests,baseURL:`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    stop:() => new Promise<void>((resolve,reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
