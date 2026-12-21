# DevLog

DevLog is a local task tracker for engineering teams with an AI Workspace. During sprint planning, a team lead often has to turn a vague ticket into reviewable work, check for existing subtasks, and resolve missing details. DevLog reads the task and its existing subtasks, asks targeted questions when needed, and drafts a breakdown for the lead to approve. A team evaluating it could compare time to a reviewable breakdown and the number of duplicate suggestions against its manual process.

## Scope and business cases

| Business case | What DevLog delivers |
| --- | --- |
| Prepare an unclear task for sprint planning | Reads the task and existing subtasks, asks for missing details, and proposes subtasks for confirmation. |
| Choose what to work on next | Reads the open backlog and produces a ranked daily plan with reasons. |
| Prepare a team status update | Selects current work, adds next steps from the saved daily plan, and drafts a status message. Slack delivery is optional. |
| Turn meeting decisions into backlog changes | Searches existing tasks, cites supporting excerpts, and previews changes for review. |

The model uses read-only tools. Reviewers can edit and approve proposals before task changes are applied. Slack supports separate confirmed sending and explicitly configured scheduled delivery. Project estimates, staffing decisions, automatic task assignment and synchronization with external issue trackers are outside scope.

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

The browser sends a request to a Next.js route handler, which validates the input and starts the workflow. The runner sends instructions and a tool allowlist through the LLM port. When the model requests a tool, the runner validates its arguments, reads task data, and returns the observation to the model to inform the next step. The workflow validates the final result and saves the run or preview to SQLite before returning JSON to the UI. The runner and workflow write structured events to stdout. The first three workflows persist run state. Notes stores its own previews.

### Orchestrator choice

DevLog uses a [custom TypeScript runner](src/server/modules/ai/application/agent-runner.ts) with the OpenAI Responses API through the OpenAI JavaScript client. The workflows share a bounded loop that sends tool results back to the model and validates the final output. The breakdown workflow also needs to pause for a user answer and resume the same versioned SQLite run. The custom runner keeps the tool policy, cancellation, and retry budget explicit. The LLM port lets tests replay provider responses through the same orchestrator and persistence code.

| Option | Fit for DevLog |
| --- | --- |
| Custom runner with the Responses API | Chosen for the shared tool loop and the existing SQLite workflow state. The application owns the retry, cancellation, and tracing code. |
| OpenAI Agents SDK | Provides a managed agent loop and built-in tracing. It would reduce maintenance of the general-purpose loop. DevLog would still need to integrate its version checks, stored run state, and user-confirmed writes. [Agents SDK documentation](https://openai.github.io/openai-agents-js/) |
| LangGraph | Provides explicit graph state and durable execution. Its checkpoints would be useful if workflows grew to include several independent branches or needed to resume across multiple services. DevLog's current flows fit a shared loop and a small set of persisted run states. [LangGraph overview](https://docs.langchain.com/oss/javascript/langgraph/overview) |

See [AGENTS.md](AGENTS.md) for the code map.

## AI Workspace

The shared `runAgent` loop accepts a structured response or executes allowed tool calls and returns their results to the model. Each execution allows up to six model turns, twelve tool calls, and 90 seconds, with a separate budget of two additional provider requests for transient failures. The server validates arguments and output with Zod and checks the result against the data read during the run. Task descriptions, answers and notes are treated as data. Tool allowlists, scope checks and confirmation protect task writes even when the input contains instructions. It allows one attempt to repair invalid output within those limits. The fields below describe model output. The HTTP API uses separate [response contracts](src/contracts/) for the UI.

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

## Example input and output

The **Break down task** fixture starts with the root task **Fix session timeout**, whose description is “Keep active sessions alive; expire idle sessions after 30 minutes.” It has no subtasks. The example mirrors the [integration fixture](tests/integration/agent-observability.test.ts) and the [HTTP contracts](src/contracts/ai.ts). Run and question IDs below are illustrative.

Send this input to `POST /api/ai/decompose`:

```json
{"taskId":"00000000-0000-4000-8000-000000000001"}
```

The agent returns a clarification after reading the task and its subtasks:

```json
{
  "runId": "00000000-0000-4000-8000-000000000100",
  "version": 1,
  "result": {
    "type": "needs_clarification",
    "questions": [
      {"id":"00000000-0000-4000-8000-000000000200","text":"Who experiences the timeout?"}
    ]
  }
}
```

Send the answer to `POST /api/ai/runs/{runId}/continue` using the IDs and version from the response:

```json
{
  "version": 1,
  "answers": [
    {"questionId":"00000000-0000-4000-8000-000000000200","text":"All signed-in users"}
  ]
}
```

Expected fixture result:

```json
{
  "runId": "00000000-0000-4000-8000-000000000100",
  "version": 3,
  "result": {
    "type": "proposal",
    "subtasks": [
      {
        "title": "Reproduce expiry",
        "description": "Record the current idle-session behavior.",
        "priority": "high"
      },
      {
        "title": "Refresh on activity",
        "description": "Extend the session on activity.",
        "priority": "high"
      },
      {
        "title": "Test idle sessions",
        "description": "Verify expiry after 30 minutes.",
        "priority": "medium"
      }
    ]
  }
}
```

The UI shows the three editable items under **Proposed subtasks**. The log summarizes the decision as “Proposed 3 subtasks for user confirmation.” The task list changes when the user confirms a selection. The [trace demo](#agent-trace-and-retry-demo) runs the fixture with a temporary database. A live model can choose different clarification wording and proposals.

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

### Manual verification

1. Configure your own `OPENAI_API_KEY` in `.env.local` and start the app. Create a root task titled **Fix session timeout** with the description from the example above. Open the task and select **Break down task** in the AI Workspace. Answer any clarification and check that the proposal refers to the selected task.
2. Check the terminal for both tool calls and the decision under the same `runId`. While reviewing the proposal, check that the task still has zero subtasks. Select and confirm two proposals, then reload and check that exactly two subtasks were saved.
3. Check invalid input with the request below. Expect HTTP 400 with error code `INVALID_INPUT` before any provider request.

```sh
curl -i http://localhost:3000/api/ai/decompose \
  -H 'Content-Type: application/json' \
  -d '{"taskId":"invalid-id"}'
```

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
| Agent orchestration | A shared TypeScript loop with the Responses API. | DevLog maintains retries and tracing. See the [comparison with Agents SDK and LangGraph](#orchestrator-choice). |
| Storage | SQLite keeps local setup simple and supports transactions. When a user confirms several subtasks, DevLog can save the entire batch in one transaction. | The database file needs persistent storage. Running multiple application instances against shared data would be a reason to revisit this choice. |
| Application architecture | The frontend follows FSD Lite. The backend uses ports and adapters where workflows depend on external services. For example, AI workflows call the model through an LLM port, so tests can substitute a local adapter. | Ports and adapters add files and dependencies to trace. During review, the author found it difficult to follow a single AI workflow across shared files. Grouping each workflow’s prompt, tools, and validation together made it easier to follow. |
| Meeting note analysis | The fourth workflow turns meeting decisions into proposed backlog changes. The first version accepts pasted text, TXT files, and supported Google Docs links. | Deferring Google Meet integration reduced implementation effort and allowed the team to evaluate the analysis using ordinary meeting notes. Users still need to provide the text or a document link after each meeting. |


## Real-world usage

Not in production today.

- A small SaaS engineering team could prepare ambiguous backlog items for sprint planning and review proposed subtasks together.
- A software consultancy could draft daily status updates from project tasks and review them before sharing with the team.
- A product operations team could turn planning meeting notes into traceable backlog proposals with supporting quotes.

A shared rollout would need authentication, workspace-level authorization, least-privilege access to task and document sources, managed credentials, and persistent storage with backups. Collect redacted traces centrally and alert on failed runs, latency, and repeated retries. Keep reviewer approval for backlog writes and manual Slack sends, and record who approved each change. Review privacy and retention requirements for prompts, meeting notes, and saved results, and verify that the chosen AI provider and integrations meet the organization's compliance requirements.
