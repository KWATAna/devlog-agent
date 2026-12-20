import type { DecompositionResult } from '@/contracts/ai';

interface Scope {taskId:string;generation:number}
interface State extends Scope {
  pending:boolean;
  result:DecompositionResult | null;
  error:string;
}
type Event = Scope & (
  | {type:'start'|'clear'}
  | {type:'success';result:DecompositionResult}
  | {type:'failure';message:string}
);

export const emptyDecomposition = (taskId: string): State => ({taskId,generation:0,pending:false,result:null,error:''});
export function decompositionReducer(state: State,event: Event): State {
  if (event.taskId !== state.taskId) return state;
  if (event.type === 'start') {
    if (event.generation <= state.generation) return state;
    return {...state,generation:event.generation,pending:true,error:''};
  }
  if (event.type === 'clear') return {...emptyDecomposition(state.taskId),generation:event.generation};
  if (event.generation !== state.generation) return state;
  if (event.type === 'success') return {...state,pending:false,result:event.result,error:''};
  if (event.type === 'failure') return {...state,pending:false,error:event.message};
  return state;
}
