# Meeting notes implementation plan

**Goal**: Add the approved fourth AI workspace tab, from pasted or imported notes to reviewed task changes. The approved graphite mockup in the conversation is the design reference.

1. Define the notes contract. POST /api/ai/notes accepts text and an optional source URL. Return a stored preview ID and suggestions with exact source excerpts and canonical task references. Support completing a task, adding a child and pointing to an existing match. Require explicit selection for uncertain suggestions.
2. Analyze through the existing server-side LLM runner. Validate model output against the notes and actual task records. Analyze must leave tasks untouched.
3. Store previews in SQLite. POST /api/ai/notes/apply accepts the preview ID and selected suggestion IDs. Apply atomically, guard stale data, and return task references. Handle retries without duplicate changes.
4. Add Notes to workspace navigation. Implement the compact mockup with text, TXT import, optional source link, loading and review states, selected count and results. Refresh task queries on apply.
5. Exercise the analysis, persistence, selective apply, retries and browser flow with isolated fixtures. Update README with usage and a separate Google Meet roadmap. Verify with npm run verify.
