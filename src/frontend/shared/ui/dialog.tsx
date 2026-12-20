'use client';

import { useState, type ReactNode } from 'react';
import { Dialog as Modal, DialogContent, DialogTitle } from './shadcn/dialog';

export function Dialog({title,children,onClose,busy = false}: {
  title:string; children:ReactNode; onClose():void; busy?:boolean;
}) {
  const [opener] = useState(() => typeof document === 'undefined' ? null : document.activeElement);
  return <Modal open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent showCloseButton={false} aria-describedby={undefined}
      className="max-h-[90dvh] overflow-y-auto gap-3 border-input bg-card p-4"
      onInteractOutside={event => event.preventDefault()}
      onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
      }}>
      <DialogTitle className="text-xl leading-tight">{title}</DialogTitle>
      {children}
    </DialogContent>
  </Modal>;
}
