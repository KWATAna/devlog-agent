import type { ReactNode } from 'react';
import { cn } from '@/frontend/shared/lib/utils';

export function Empty({children,className}: {children:ReactNode;className?:string}) {
  return <div className={cn('grid place-items-center gap-1.5 rounded-lg border bg-card px-3 py-5 text-center',className)}>{children}</div>;
}

export function Notice({children,success = false}: {children:ReactNode;success?:boolean}) {
  return <p role={success ? 'status' : 'alert'} className={cn('w-full rounded-lg px-2.5 py-2 wrap-anywhere',
    success ? 'bg-ok-surface text-ok' : 'bg-error-surface text-error',
  )}>{children}</p>;
}
