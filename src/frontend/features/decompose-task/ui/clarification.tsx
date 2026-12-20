import { useState } from 'react';
import type { ContinueAgentRequest } from '@/contracts/ai';

import { Button } from '@/frontend/shared/ui/shadcn/button';
import { Textarea } from '@/frontend/shared/ui/shadcn/textarea';

export function Clarification({questions,version,onSubmit,busy = false}: {
  questions:{id:string;text:string}[]; version:number;
  onSubmit(input: ContinueAgentRequest):void; busy?:boolean;
}) {
  const [answers,setAnswers] = useState<Record<string,string>>({});
  const entries = questions.map(({id}) => ({questionId:id,text:answers[id]?.trim() ?? ''}));
  const ready = entries.every(({text}) => text.length > 0);
  return <form className="grid w-full gap-2.5" onSubmit={event => {
    event.preventDefault();
    if (ready && !busy) onSubmit({version,answers:entries});
  }}>
    <h3 className="text-base font-semibold">A few details first</h3>
    {questions.map(({id,text}) => <label className="grid gap-1 wrap-anywhere" key={id}>{text}
      <Textarea className="resize-y" rows={2} required maxLength={2000} value={answers[id] ?? ''}
        disabled={busy} onChange={event => setAnswers({...answers,[id]:event.target.value})} />
    </label>)}
    <Button type="submit" className="justify-self-start" disabled={!ready || busy}>Continue</Button>
  </form>;
}
