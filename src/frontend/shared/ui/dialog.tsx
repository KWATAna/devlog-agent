'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';

export function Dialog({title,children,onClose,busy = false}: {
  title:string; children:ReactNode; onClose():void; busy?:boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  },[]);
  return <dialog ref={ref} aria-labelledby={id} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <h2 id={id}>{title}</h2>
    {children}
  </dialog>;
}
