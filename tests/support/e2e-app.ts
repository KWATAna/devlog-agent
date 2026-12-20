import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyMigrations, openDatabase } from '@/server/database/connection';
import { finalMessage, functionCall, startOpenAiStub } from './openai-http-stub';

const proposed = [
  {title:'Reproduce expiry',description:'Capture the failing session behavior.',priority:'high'},
  {title:'Refresh on activity',description:'Update the session during active use.',priority:'high'},
  {title:'Test idle sessions',description:'Check expiry for inactive sessions.',priority:'medium'},
];

async function startFixture() {
  return startOpenAiStub(request => {
    if (!Array.isArray(request.input)) return {http:400};
    const index = request.input.findLastIndex(item => 'role' in item && item.role === 'user');
    const latest = request.input[index];
    const user = latest && 'content' in latest && typeof latest.content === 'string' ? latest.content : '';
    const outputs = request.input.slice(index+1).filter(item => item.type === 'function_call_output');
    if (request.tools?.some(tool => tool.type === 'function' && tool.name === 'searchTasks')) {
      if (user.includes('баг в авторизації')) {
        if (!outputs.length) return {output:[functionCall('searchTasks','login',{query:'авторизація',offset:0})]};
        return {output:[finalMessage({suggestions:[{
          kind:'create_task',taskId:null,title:'Виправити баг в авторизації',
          quote:'треба буде створити задачу під це',scope:'full',priority:'low',
        }]})]};
      }
      if (!outputs.length) return {output:[
        functionCall('searchTasks','author',{query:'author search',offset:0}),
        functionCall('searchTasks','csv',{query:'CSV import',offset:0}),
      ]};
      function firstFound(callId: string) {
        const output = outputs.find(item => item.call_id === callId);
        const page = JSON.parse(String(output?.output)) as {tasks:{id:string}[]};
        return page.tasks[0].id;
      }
      return {output:[finalMessage({suggestions:[
        {kind:'mark_done',taskId:firstFound('author'),title:null,quote:'Author search is done.',scope:'full'},
        {kind:'create_subtask',taskId:firstFound('csv'),title:'Prevent duplicate books',quote:'Importing the same CSV twice creates duplicate books.',scope:'full'},
      ]})]};
    }
    if (request.tools?.some(tool => tool.type === 'function' && tool.name === 'readStatusContext')) {
      if (!outputs.length) return {output:[functionCall('readStatusContext','status',{})]};
      const data = JSON.parse(String(outputs[0].output)) as Record<string,{id:string;title:string}[]>;
      const result = Object.fromEntries(Object.entries(data).map(([key,rows]) =>
        [key,rows.slice(0,3).map(row => row.id)]));
      return {output:[finalMessage({result})]};
    }
    if (request.tools?.some(tool => tool.type === 'function' && tool.name === 'listTasks')) {
      if (!outputs.length) return {output:[functionCall('listTasks','list',{})]};
      const value = JSON.parse(String(outputs[0].output)) as {tasks:{id:string;status:string}[]};
      const next = value.tasks.find(row => row.status !== 'done');
      return {output:[finalMessage({result:next ? [{taskId:next.id,reason:'High priority and ready to work on.'}] : []})]};
    }

    if (!outputs.length) {
      const taskId = user.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0];
      return {output:[functionCall('getTask',`task_${index}`,{taskId}),functionCall('getSubtasks',`children_${index}`,{taskId})]};
    }
    return {output:[finalMessage({result:user.startsWith('{')
      ? {type:'proposal',subtasks:proposed}
      : {type:'needs_clarification',questions:[{text:'Who experiences the timeout?'}]},
    })]};
  });
}

async function shutdown(child: ChildProcess | undefined) {
  if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const exited = once(child,'exit');
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'),3000);
  try { await exited; } finally { clearTimeout(timer); }
}

export async function startE2eApp({aiMode}: {aiMode:'fixture'|'unconfigured'}) {
  const folder = mkdtempSync(join(tmpdir(),'devlog-e2e-'));
  const databasePath = join(folder,'test.sqlite');
  const stub = aiMode === 'fixture' ? await startFixture() : undefined;
  let child: ChildProcess | undefined;
  let baseURL = '';

  async function start() {
    const db = openDatabase(databasePath);
    try { applyMigrations(db); } finally { db.close(); }
    const spawned = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','0'],{
      env:{...process.env,NODE_ENV:'production',DATABASE_PATH:databasePath,
        OPENAI_API_KEY:stub ? 'fixture-key' : '',OPENAI_MODEL:stub ? 'fixture-model' : '',OPENAI_BASE_URL:stub?.baseURL ?? '',
      },
      stdio:['ignore','pipe','pipe'],
    });
    child = spawned;
    let logs = '';
    spawned.stdout.on('data',chunk => {logs += chunk;});
    spawned.stderr.on('data',chunk => {logs += chunk;});
    let spawnError: Error | undefined;
    spawned.once('error',error => {spawnError = error;});
    const deadline = Date.now()+12_000;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (spawned.exitCode !== null) break;
      const match = logs.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match && await fetch(match[0]+'/api/tasks',{signal:AbortSignal.timeout(1000)}).then(r => r.ok,() => false)) {
        baseURL = match[0];
        return;
      }
      await new Promise(resolve => setTimeout(resolve,80));
    }
    throw new Error('Could not start DevLog for Playwright.\n'+logs);
  }

  async function stop() {
    try { await shutdown(child); }
    finally {
      await stub?.stop();
      rmSync(folder,{recursive:true,force:true});
    }
  }

  try { await start(); } catch (error) { await stop(); throw error; }
  return {
    get baseURL() { return baseURL; },
    databasePath,
    async restart() { await shutdown(child); await start(); },
    stop,
  };
}
