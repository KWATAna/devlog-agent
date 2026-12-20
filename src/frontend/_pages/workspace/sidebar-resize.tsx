import { useRef } from 'react';

const MIN_SHARE = 34;
const MAX_SHARE = 56;
export const DEFAULT_SIDEBAR_SHARE = 42;

export function SidebarResize({share,onChange}: {share:number;onChange(share:number):void}) {
  const drag = useRef<{x:number;share:number;width:number} | null>(null);
  const resize = (value: number) => onChange(Math.max(MIN_SHARE,Math.min(MAX_SHARE,value)));
  return <div className="absolute inset-y-0 right-[calc(var(--sidebar-size)-7px)] z-10 hidden w-3.5 cursor-col-resize touch-none select-none before:absolute before:top-[min(44%,42dvh)] before:left-1.25 before:h-9 before:w-1 before:rounded before:bg-muted-foreground/65 hover:bg-primary/15 hover:before:bg-primary focus-visible:bg-primary/15 focus-visible:outline-2 focus-visible:outline-ring active:before:bg-primary min-[961px]:block" role="separator" tabIndex={0}
    aria-label="Resize AI workspace" aria-orientation="vertical" aria-controls="ai-workspace"
    aria-valuemin={MIN_SHARE} aria-valuemax={MAX_SHARE} aria-valuenow={Math.round(share)}
    aria-valuetext={`${Math.round(share)}% of workspace width`}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      const width = event.currentTarget.parentElement?.clientWidth;
      if (!width) return;
      drag.current = {x:event.clientX,share,width};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const start = drag.current;
      if (start && event.currentTarget.hasPointerCapture(event.pointerId)) {
        resize(start.share + (start.x - event.clientX) / start.width * 100);
      }
    }}
    onLostPointerCapture={() => {drag.current = null;}}
    onKeyDown={event => {
      const sizes: Record<string, number> = {
        ArrowLeft:share+2,ArrowRight:share-2,Home:MIN_SHARE,End:MAX_SHARE,
      };
      const next = sizes[event.key];
      if (!Number.isFinite(next)) return;
      event.preventDefault();
      resize(next);
    }}
  />;
}
