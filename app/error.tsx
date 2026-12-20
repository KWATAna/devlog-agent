'use client';

export default function WorkspaceError({reset}: {reset:() => void}) {
  return <main className="empty">
    <h1>Could not load DevLog</h1>
    <button className="button" onClick={reset}>Try again</button>
  </main>;
}
