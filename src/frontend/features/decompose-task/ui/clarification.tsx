import { useState } from 'react';
import type { ContinueAgentRequest } from '@/contracts/ai';

export function Clarification({questions,version,onSubmit,busy = false}: {
  questions:{id:string;text:string}[]; version:number;
  onSubmit(input: ContinueAgentRequest):void; busy?:boolean;
}) {
  const [answers,setAnswers] = useState<Record<string,string>>({});
  const entries = questions.map(({id}) => ({questionId:id,text:answers[id]?.trim() ?? ''}));
  const ready = entries.every(({text}) => text.length > 0);
  return <form className="form" onSubmit={event => {
    event.preventDefault();
    if (ready && !busy) onSubmit({version,answers:entries});
  }}>
    <h3>A few details first</h3>
    {questions.map(({id,text}) => <label key={id}>{text}
      <textarea rows={2} required maxLength={2000} value={answers[id] ?? ''}
        disabled={busy} onChange={event => setAnswers({...answers,[id]:event.target.value})} />
    </label>)}
    <button className="button primary" disabled={!ready || busy}>Continue</button>
  </form>;
}
