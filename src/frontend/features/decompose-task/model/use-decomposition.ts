import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AgentRunResponseSchema, DecompositionResultSchema, type DecompositionResult } from '@/contracts/ai';
import { apiRequest, messageFor } from '@/frontend/shared/api/http-client';
import { decompositionReducer, emptyDecomposition } from './state';

export function useDecomposition(taskId: string, initialRunId: string | null, onRun: (id: string | null) => void) {
  const [state,dispatch] = useReducer(decompositionReducer,taskId,emptyDecomposition);
  const current = useRef<{generation:number; controller?:AbortController}>({generation:0});
  const [initial] = useReducer((value: string | null) => value,initialRunId);
  const request = useCallback(async (operation: (signal:AbortSignal) => Promise<DecompositionResult>) => {
    current.current.controller?.abort();
    const controller = new AbortController();
    const generation = current.current.generation + 1;
    current.current = {generation,controller};
    const scope = {taskId,generation};
    dispatch({type:'start',...scope});
    try {
      const result = await operation(controller.signal);
      if (controller.signal.aborted) return;
      dispatch({type:'success',result,...scope});
      onRun(result.runId);
    } catch (error) {
      if (!controller.signal.aborted) dispatch({type:'failure',message:messageFor(error),...scope});
    } finally {
      if (current.current.controller === controller) current.current = {generation};
    }
  },[taskId,onRun]);

  useEffect(() => {
    if (initial) {
      void request(async signal => {
        const run = await apiRequest('/api/ai/runs/'+initial,{signal},AgentRunResponseSchema);
        if (run.kind !== 'decompose' || run.taskId !== taskId) throw new Error('This run belongs to another task.');
        if (run.status === 'failed') throw new Error(run.error.message);
        if (run.status === 'running') throw new Error('This run is still in progress. Reload to check it or start again.');
        return {runId:run.runId,version:run.version,result:run.result};
      });
    }
    return () => current.current.controller?.abort();
  },[initial,request,taskId]);

  function clear() {
    current.current.controller?.abort();
    const generation = current.current.generation + 1;
    current.current = {generation};
    dispatch({type:'clear',taskId,generation});
    onRun(null);
  }
  const post = (path: string, body: unknown) => request(signal =>
    apiRequest(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal},DecompositionResultSchema),
  );
  return {state,clear,post};
}
