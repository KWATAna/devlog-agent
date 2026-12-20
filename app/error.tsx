'use client';

import { Empty } from '@/frontend/shared/ui/feedback';
import { Button } from '@/frontend/shared/ui/shadcn/button';

export default function WorkspaceError({reset}: {reset:() => void}) {
  return <main><Empty>
    <h1 className="text-xl font-semibold">Could not load DevLog</h1>
    <Button variant="outline" onClick={reset}>Try again</Button>
  </Empty></main>;
}
