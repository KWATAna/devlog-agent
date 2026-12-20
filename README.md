# DevLog

DevLog is a local task tracker for engineering teams with an AI Workspace. Create tasks and subtasks, search by title, ID, or description, and filter by status. The AI workflows recommend what to work on, break down tasks, draft Slack updates, and turn meeting notes into proposed backlog changes.

## Local setup

Use Node.js 22.22.2, as specified in `.nvmrc`. If you use nvm, run `nvm use` from the repository root.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The command applies database migrations before starting Next.js. Task creation, editing, and search are available immediately. Run `npm run db:seed` to add six sample tasks to an empty database. To start with a separate database, set a different `DATABASE_PATH` and restart the server.

For production, run `npm run build` and then `npm start`. Use `npm run db:generate` to generate a migration after a schema change, `npm run db:migrate` to apply it, and `npm run db:studio` to open Drizzle Studio.

## Configuration

To enable AI or Slack, create `.env.local` from the template. Restart the application after editing it.

```sh
cp -n .env.example .env.local
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_PATH` | SQLite file. Defaults to `data/devlog.sqlite` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Required for AI generation. The template sets `gpt-4.1-mini` |
| `OPENAI_BASE_URL` | Optional compatible Responses API endpoint for local testing |
| `SLACK_WEBHOOK_URL`, `SLACK_CHANNEL_LABEL` | The incoming webhook determines the destination channel. The label is displayed in the UI |
| `DEVLOG_PUBLIC_URL` | Shared HTTPS address for DevLog links in Slack |
| `DEVLOG_SLACK_LOCAL_ORIGIN`, `DEVLOG_SLACK_PROXY_SECRET` | Allow manual sending through a local origin or an authenticated proxy |
| `DEVLOG_CRON_SECRET`, `DEVLOG_SLACK_SCHEDULE_TIME`, `DEVLOG_INTERNAL_URL` | Authentication, schedule time, and application URL for the external scheduler |

Credentials are read on the server. The AI provider receives task context and, for Notes, the note text. See [the configuration template](.env.example).

## Architecture

```mermaid
flowchart LR
    UI["Browser · FSD Lite"] --> HTTP["Next.js Route Handlers"]
    HTTP --> Tasks["Task use cases"]
    HTTP --> AI["Four AI workflows"]
    Tasks --> Repo["Repositories"]
    AI --> Repo
    Repo --> DB["SQLite · Drizzle"]
    AI --> Runner["Shared runAgent"]
    Runner --> LLM["LLM port · OpenAI adapter"]
    Scheduler["External scheduler"] --> HTTP
    HTTP --> Delivery["Status delivery"]
    Delivery --> AI
    Delivery --> Repo
    Delivery --> Slack["Slack Incoming Webhook"]
```

The browser calls REST endpoints. TanStack Query loads tasks in pages and TanStack Virtual renders a window of rows. Each AI workflow has its own module. The model has read-only tools while the server validates proposals and controls writes. The first three workflows persist run state. Notes stores its own previews. See [AGENTS.md](AGENTS.md) for a map of the code.

## AI Workspace

The shared `runAgent` loop accepts a structured response or executes allowed tool calls and returns their results to the model. Each run allows up to six model calls, twelve tool calls, and 90 seconds. The server validates the schema with Zod and checks the result against the data read during the run. It allows one attempt to repair invalid output within those limits. The fields below describe model output. The HTTP API uses separate [response contracts](src/contracts/) for the UI.

### Plan my day

- **Steps and tools.** Select **Recommend next tasks** or **Regenerate**. The model calls `listTasks` and considers priority, age, and progress for up to 100 open root tasks. The UI indicates when context was truncated.
- **Completion and output.** `result: [{ taskId, reason }]` contains up to three recommendations in execution order. An empty list is valid when there is no useful work to recommend.
- **Validation and persistence.** The server checks that IDs are unique, appeared in the tool result, and still refer to open root tasks. It saves the result by date in `Europe/Kyiv`. Today's plan appears immediately when saved, and **Yesterday’s plan** expands the previous day's plan.
- **Invalid recommendations.** The server rejects IDs missing from the tool results and tasks that are already complete. If the repair attempt fails, the UI shows an error and the user can retry.

### Break down task

- **Steps and tools.** The model calls `getTask` and `getSubtasks` for the selected root task. It requests clarification when essential details are missing and reads the task and its subtasks again after the user answers.
- **Completion and output.** The `result` is either `needs_clarification` with one to three `questions`, or `proposal` with three to seven `subtasks` containing `title`, `description`, and `priority`. If context is still insufficient after two rounds of clarification, add details to the task and start a new breakdown.
- **Validation and persistence.** The server checks the schema, duplicate titles, run version, and task freshness. The UI can restore state using `aiRunId`. Edit and select the desired proposals, then confirm to create the selected subtasks in one batch.
- **Stale tasks and retries.** Continuing after the original task changes returns `409 TASK_CHANGED`. Retrying an already confirmed batch returns the original result without creating duplicate subtasks.

### Status update

- **Steps and tools.** `readStatusContext` returns up to 12 recently updated tasks or subtasks for each status, **Done** and **In Progress**. The model selects the most relevant entries. **Done** reflects current status and may include tasks completed on an earlier date.
- **Completion and output.** The model returns `result: { done: [id], inProgress: [id] }` with up to three IDs per section. The server checks that each ID is unique within its section, came from that section's candidates, and that sections with candidates have at least one selection.
- **Persistence and delivery.** The server saves exact task titles with the selected IDs. When building the draft, it reads **Next** from the saved plan for the current Kyiv date, preserves its order, and skips completed or deleted tasks. The message uses bullet points with the task ID, title, and link. **Copy message** uses the address of the instance open in the browser.
- **Missing daily plan.** The draft has an empty **Next** section. Scheduled delivery skips the run with `missing_daily_plan`.

### Notes

- **Input.** Paste text or import a `.txt` file of up to 50,000 characters. You can also add a source link. If the text is empty, DevLog can read a Google Doc shared by link with downloading permitted. For restricted documents, paste the text or import a TXT file. If both fields are supplied, DevLog analyzes the pasted or imported text.
- **Steps and tools.** `searchTasks` searches root tasks and subtasks, with support for refining the query and paging through results. The model relates decisions to existing tasks, assesses the scope of completed work, and proposes follow-ups.
- **Completion and output.** `suggestions` contains up to 50 entries with `kind`, `taskId`, `title`, `quote`, and `scope`. The kinds are `mark_done`, `create_subtask`, `existing`, and `create_task`. A new root task has a `null` task ID and includes `priority`. An empty array means the model found no grounded actions or matches.
- **Validation and confirmation.** The server checks quotes against the note and IDs against search results, handles duplicates, and saves a preview. **Apply selected** writes the selected changes after checking that the affected tasks are still current.
- **Ambiguous matches.** Proposals that need review start unchecked. The server rejects fabricated quotes.

If the API key or model is missing, new generation requests return `503 AI_NOT_CONFIGURED`. Saved data and basic task management remain available.

## Sending status updates to Slack

1. Enable Incoming Webhooks in your Slack app and create a webhook for the intended channel. Set its URL as `SLACK_WEBHOOK_URL`, its channel label as `SLACK_CHANNEL_LABEL`, and the shared DevLog HTTPS address as `DEVLOG_PUBLIC_URL` in `.env.local`.
2. For local manual testing, run `npm run dev -- --hostname 127.0.0.1`, set `DEVLOG_SLACK_LOCAL_ORIGIN=http://127.0.0.1:3000`, and open [http://127.0.0.1:3000](http://127.0.0.1:3000).
3. For a shared instance, configure an authenticated reverse proxy. The proxy strips any client-supplied `X-Devlog-Slack-Proxy-Secret` header and injects its configured `DEVLOG_SLACK_PROXY_SECRET` value on requests to the send endpoint. Block direct access to the application port. In proxy mode, the manual POST `Origin` must match the origin of `DEVLOG_PUBLIC_URL`.
4. Generate today's draft in **Status update**. Its header provides **Copy message** and **Send to Slack**. The confirmation dialog displays the destination channel.

### Scheduled delivery at 08:00

Set the same randomly generated `DEVLOG_CRON_SECRET` in the application and scheduler environments. `npm run slack:publish-status` calls DevLog at `http://127.0.0.1:3000` by default. Set `DEVLOG_INTERNAL_URL` to override the address. The command loads environment files using Next.js conventions from the project directory.

On a Linux host, create a `devlog-status.service` and a `devlog-status.timer`. Set the working directory, npm path, and Node.js path for your installation.

```ini
[Service]
Type=oneshot
WorkingDirectory=/path/to/devlog
Environment=PATH=/path/to/node/bin:/usr/bin:/bin
ExecStart=/path/to/node/bin/npm run slack:publish-status
```

```ini
[Timer]
OnCalendar=*-*-* 08:00:00 Europe/Kyiv
Persistent=true

[Install]
WantedBy=timers.target
```

Install the user units on an always-on host running DevLog and enable the timer with `systemctl --user enable --now devlog-status.timer`. The default delivery window starts at 08:00 Kyiv time and closes at 09:00. To move it, set `DEVLOG_SLACK_SCHEDULE_TIME` in `HH:MM` format and match the time in the host timer. The server accepts scheduled calls for one hour from that time within the same Kyiv date.

Scheduled delivery requires today's saved Daily Plan, even when a status draft already exists. If the plan is missing, the command reports `missing_daily_plan`. Otherwise it reuses a current draft or generates one for delivery.

SQLite tracks delivery by Kyiv date. A successful manual send counts toward the same day's scheduled send. When receipt cannot be confirmed, check the channel before attempting to send again. DevLog keeps the record in `unknown` state for the rest of that day. After a Slack 429 response, a retry becomes available after `Retry-After`.

## Verification

```sh
npx playwright install chromium
npm run verify
```

The verification command runs ESLint, TypeScript, Vitest unit and integration tests, V8 coverage, a production build, and Playwright. The browser tests use an isolated SQLite database and a local stand-in for OpenAI. See the [recorded verification results](docs/testing/verification-results.md).

### Agent trace and retry demo

After `npm ci`, run the **Break down task** integration demo from the repository root. It uses test data in a temporary SQLite database and a local OpenAI Responses fixture. It requires no API key and sends no requests to OpenAI.

```sh
DEVLOG_TRACE_DEMO=1 npm run test:integration -- tests/integration/agent-observability.test.ts -t "traces a resumed breakdown" --disableConsoleIntercept
```

The fixture starts with a task about session timeout. After `getTask` and `getSubtasks` return, the provider fails once with HTTP 503. The agent retries the model request with the same tool results. The fixture then asks who is affected. After the answer, the agent reads the task again and saves a proposal of three subtasks for user confirmation. The test checks that no subtasks have been created.

Selected fields from the JSON Lines trace. The start, tools, retry and decisions share one `runId` across both requests.

```jsonl
{"event":"agent.tool","round":1,"tool":"getTask","status":"ok"}
{"event":"agent.tool","round":1,"tool":"getSubtasks","status":"ok","resultCount":0}
{"event":"agent.retry","round":2,"retry":1,"delayMs":250,"reason":"server"}
{"event":"agent.decision","status":"awaiting_input","summary":"Asked 1 clarification question(s)."}
{"event":"agent.decision","status":"completed","summary":"Proposed 3 subtasks for user confirmation."}
```

For a live run, set your own `OPENAI_API_KEY` in `.env.local`, run `npm run dev`, and select **Break down task** in the AI Workspace. The server writes the JSON Lines trace to stdout. Records include the workflow, run ID, time, outcome, and, where applicable, tool name, duration, error code or result count. Logs omit prompts, task content, notes, tool argument values, credentials and provider response bodies.

The agent permits two additional provider requests per execution, including an execution resumed after clarification. Retries use 250 ms and 500 ms backoff and honor longer `Retry-After` delays when they fit within the 90-second deadline. Network failures, timeouts, temporary rate limits and server failures are retryable. Authentication and quota failures and model refusals end the execution. Schema repair has its own limit of one attempt.

## Limitations and future work

A shared instance needs persistent storage for SQLite and access control at the host or proxy. DevLog is designed for local use and has no built-in accounts or per-user data isolation. AI context is bounded by each workflow's selection and execution limits. Review suggested task changes before applying them and messages before sending them manually.

Automatic Daily Plan generation at 01:00 could run as a separate scheduled job. The current status delivery reads the plan already saved for that date. Notes currently accepts text, TXT files, and supported Google Docs links. A future integration could use Google OAuth and the Google Meet API to read accessible transcripts, feed them to the existing analyzer, and present proposed changes in Notes for confirmation.

See [AGENTS.md](AGENTS.md) for development guidance and [AGENT_LOG.md](AGENT_LOG.md) for the record of agent collaboration.

## Decisions and trade-offs

| Topic | Decision | Trade-offs |
| --- | --- | --- |
| Storage | SQLite keeps local setup simple and supports transactions. When a user confirms several subtasks, DevLog can save the entire batch in one transaction. | The database file needs persistent storage. Running multiple application instances against shared data would be a reason to revisit this choice. |
| Application architecture | The frontend follows FSD Lite. The backend uses ports and adapters where workflows depend on external services. For example, AI workflows call the model through an LLM port, so tests can substitute a local adapter. | Ports and adapters add files and dependencies to trace. During review, the author found it difficult to follow a single AI workflow across shared files. Grouping each workflow’s prompt, tools, and validation together made it easier to follow. |
| Meeting note analysis | The fourth workflow turns meeting decisions into proposed backlog changes. The first version accepts pasted text, TXT files, and supported Google Docs links. | Deferring Google Meet integration reduced implementation effort and allowed the team to evaluate the analysis using ordinary meeting notes. Users still need to provide the text or a document link after each meeting. |
