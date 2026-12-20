# DevLog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Реалізувати локальний DevLog із CRUD, Focus Graphite UI, пріоритизацією, декомпозицією з уточненнями та пірамідою unit/integration/E2E тестів.

**Architecture:** Один Next.js App Router застосунок. FSD Lite frontend спілкується через REST Route Handlers із серверними tasks/ai модулями; application services використовують власні порти, Drizzle/SQLite та OpenAI реалізують адаптери. Composition root зв'язує залежності без DI framework.

**Tech Stack:** Node.js 22.22.2, Next.js 16.x, React 19.x, TypeScript strict, Tailwind CSS, TanStack Query, Zod, Drizzle ORM, better-sqlite3, OpenAI SDK, Vitest/RTL/V8 coverage, Playwright.

**Spec:** [2026-12-01-devlog-design.md](../specs/2026-12-01-devlog-design.md). Read it and [test-catalog.md](../../testing/test-catalog.md) before implementing. Working root: `/Users/dmytrokasianchuk/workSpace/testAssignmentHolyWater/devlog`. All paths/commands below are relative to this root.

## Global Constraints

- Один Next.js застосунок; лише App Router і Route Handlers; усі API handlers використовують Node.js runtime.
- TypeScript strict; Node.js 22.22.2 (наявний у середовищі) як перевірена ціль; Next.js 16.x / React 19.x; сумісні stable версії інших пакетів фіксуються package-lock.json при scaffold, без canary/RC.
- Frontend: FSD Lite, TanStack Query, Tailwind CSS, Focus Graphite; англійські UI-підписи як на макеті.
- Backend: modules/tasks і modules/ai; application залежить від власних портів, infrastructure реалізує їх; HTTP та ORM/SDK не потрапляють у core.
- Сховище: SQLite + Drizzle ORM + better-sqlite3; файл за замовчуванням data/devlog.sqlite; жодних Redis, Docker чи зовнішньої БД.
- Статуси задач: todo, in-progress, done. Пріоритети: low, medium, high.
- Дві реальні AI-функції: пріоритизація і декомпозиція через OpenAI Responses API з tools; одна спільна реалізація циклу.
- Авторизація, multi-team, деплой, довільний чат, третій агент та автоматичні фонові завдання поза scope.
- npm install && npm run dev з кореня має працювати без AI-ключа; CRUD доступний, AI повертає явну помилку конфігурації. Міграції застосовуються автоматично перед dev/start.
- Ключі тільки на сервері; secrets, SQLite/WAL/SHM, coverage, Playwright reports, .next та node_modules не комітяться.
- Unit/integration: Vitest; browser E2E: Playwright; орієнтир 35/10/5 сценаріїв. Жодних реальних платних LLM-викликів в автоматичних тестах.
- README «Рішення і компроміси» пише користувач; AGENT_LOG містить лише фактичні промпти, помилки й правки з правдивим авторством.

## Review Focus

1. Повторне/паралельне підтвердження та частковий збій batch: одна атомарна зміна або нуль; payload conflict повертає409. Task 2 / I04,I10.
2. Уточнення після restart або зміни батька: контекст відновлюється, stale version/task відхиляється. Task 5 / U29,U31,I09.
3. Відсутній ключ, provider error, malformed output, нескінченні tools: обмежена помилка, CRUD працює. Tasks 4–5 / U20–U25,I08; Task7 / E05.
4. UI міняє selected task під час AI-запиту: пізня відповідь не перезаписує іншу задачу; нуль selected drafts не можна створити. Task6 / U32,U33.
5. Дані реально переживають restart; sort/filter/parent-child працюють разом; clean startup не вимагає ручних SQL-команд. Tasks2–3 / I01–I03,I06; Task7 / E01,E02.

---

## Послідовність та межі задач

Одна вертикальна реалізація: contracts → storage → task API → agent engine → agent scenarios → UI → browser acceptance → delivery. Це взаємозалежні частини одного продукту; окремі незалежні підпроєкти не потрібні. Не починати implementation до огляду цього плану та вибору execution mode користувачем. Поточні артефакти — тільки docs/reference і planning docs.

| Task | Результат | Сценарії |
|---|---|---|
| 1 | Runnable shell, contracts і тестовий harness | U01–U09 |
| 2 | Персистентний SQLite repository з міграціями | I01–I04,I10 |
| 3 | Робочий CRUD REST | U10–U17,I05,I06 |
| 4 | Обмежений tool loop і реальний provider adapter | U18–U25,I07,I08 |
| 5 | Два агенти, уточнення й відновлення runs | U26–U31,I09 |
| 6 | Focus Graphite UI з усіма сценаріями | U32–U35 |
| 7 | Browser acceptance усіх critical journeys | E01–E05 |
| 8 | Перевірена локальна здача і правдива документація | Quality gates + manual smoke |

## Карта файлів і спільні типи

`app/` — Next entry points, `src/frontend/` — FSD, `src/server/` — core/adapters, `src/contracts/` — Zod wire schemas. `drizzle/` — committed generated SQL/meta, `scripts/` — CLI, `tests/support/` — isolated fixtures/protocol stub (never imported by production), `tests/integration/`, `tests/e2e/`.

Test names/assertion fragments and fixture values are normative in test-catalog.md. Each task's first test step implements its listed IDs in the files there. The short code examples below pin especially important assertions; do not implement only those examples and omit the remaining listed IDs.

Domain/public application types (plain TS, not inferred from ORM):

- `Task`, `TaskStatus`, `TaskPriority`, `TaskDraft`, `TaskPatch`, `TaskListQuery`, `SubtaskDraft` in tasks/domain/task.ts. Fields/limits from spec. `TaskDraft` includes normalized defaults; `TaskPatch` includes only mutable fields; `TaskListQuery` includes optional status, sort and order.
- `Clock = () => Date`, `IdGenerator = () => string` in server/core/runtime.ts; production uses new Date/crypto.randomUUID, tests inject fixed values.
- `AppError {code: string; message: string; fields?: Record<string,string[]>}` in server/core/errors.ts; no HTTP status in core. HTTP adapter owns status map.
- `JsonValue` recursively JSON-serializable; `ToolCall {callId,name,arguments:unknown}`, `ToolResult {callId,output:JsonValue}`, `ToolDefinition {name,description,parameters:Record<string,unknown>}` in ai/application/ports/llm.port.ts.
- `TaskContext {task: Task; children: Task[]}`, `TaskSummary` projection adds ageDays and shortened description; task-context port definitions owned by AI application. Backend-to-frontend dates serialized only at HTTP boundary.

### Task 1: Scaffold, API contracts, test harness and environment

**Files:**
- Create: package.json, package-lock.json, .nvmrc, .gitignore, .env.example, tsconfig.json, next.config.ts, next-env.d.ts, eslint.config.mjs, postcss.config.mjs, vitest.config.ts.
- Create: app/layout.tsx, app/page.tsx; src/frontend/_app/styles/globals.css; src/contracts/tasks.ts, src/contracts/ai.ts, src/contracts/errors.ts; src/server/config/env.ts; src/server/core/runtime.ts, src/server/core/errors.ts; src/server/modules/tasks/domain/task.ts.
- Create: tests/support/fixtures.ts, tests/support/unit-setup.ts, tests/support/rtl-setup.ts, tests/support/server-only.stub.ts; AGENT_LOG.md.
- Test: src/contracts/tasks.test.ts, src/contracts/ai.test.ts, src/server/config/env.test.ts.

**Interfaces:**
- Consumes: spec Global Constraints and REST table; reference image stays intact.
- Produces: Zod `CreateTaskSchema`, `UpdateTaskSchema`, `TaskListQuerySchema`, `CreateSubtasksSchema`, `ContinueAgentSchema`, task/AI response schemas and inferred DTOs. Use strict object schemas.
- Produces: `getCoreConfig(env): {databasePath:string}` (works without AI config), `getAiConfig(env): {apiKey:string;model:string;baseURL?:string}` (throws AI_NOT_CONFIGURED only when called). Optional OPENAI_BASE_URL supports local provider test stub; default provider endpoint untouched.
- Produces: Clock/IdGenerator/AppError/domain types and fixtures identified above.

- [ ] **Step 1: Bootstrap only shell and test tooling.** Inspect existing docs and preserve them. At execution time initialize Git if still absent (`git init -b main`); do not create a worktree before a repository exists. Use npm, Next16/React19 and compatible stable dependencies; add TypeScript, Tailwind, Zod, TanStack Query, Drizzle/better-sqlite3, OpenAI and server-only. Dev dependencies include drizzle-kit, tsx, Vitest + coverage-v8, jsdom, RTL/user-event/jest-dom, Playwright, eslint-config-next and SQLite/Node/React types. Align package majors with their official setup guides and commit lockfile. Install Playwright Chromium at Task7. Do not run create-next-app over this nonempty docs directory.
- [ ] **Step 2: Configure test/lint boundaries.** Vitest projects: unit-node (`src/**/*.test.ts`, except .tsx), unit-dom (`src/**/*.test.tsx` + jsdom/RTL), integration (`tests/integration/**/*.test.ts`). Alias `@/`→src, sentinel `server-only`→empty test module only in Vitest. ESLint prevents frontend→server, core→ORM/SDK/Next and cross-slice feature imports; composition/adapters are allowed exceptions by path. Use eslint CLI, not removed/deprecated next lint assumptions.
- [ ] **Step 3: Write U01–U09 with exact inputs from catalog.** Example:
  ```ts
  expect(CreateTaskSchema.parse({ title: ' A ' })).toEqual({
    title: 'A', description: '', status: 'todo', priority: 'medium',
  });
  expect(UpdateTaskSchema.safeParse({}).success).toBe(false);
  expect(() => getCoreConfig({})).not.toThrow();
  expect(() => getAiConfig({})).toThrowError(expect.objectContaining({code:'AI_NOT_CONFIGURED'}));
  ```
- [ ] **Step 4: Verify RED.** `npm run test:unit -- src/contracts src/server/config/env.test.ts` must fail because contract/config behavior is missing, not because runner discovery is broken.
- [ ] **Step 5: Implement contracts/config and minimal app shell.** Include conditional response union inside `{result:...}`; task limits/defaults match spec; put server timestamps outside request input. Lazy config means no API key check at module import/build. Record the actual scaffold prompt in AGENT_LOG, including that scaffold was agent-generated. Initial globals/layout belong to frontend layer.
- [ ] **Step 6: Configure scripts and verify GREEN.** Scripts: dev=`next dev`, build=`next build`, start=`next start`, lint=`eslint .`, typecheck=`tsc --noEmit`, test:unit=`vitest run --project unit-node --project unit-dom`, test:integration=`vitest run --project integration`, test:coverage=unit+integration with V8. No passWithNoTests on required suites. Run Step4 command, lint, typecheck and build; all pass. Integration script may be invoked once tests exist at Task2.
- [ ] **Step 7: Commit scoped changes.** Commit only files created in this task and existing reviewed planning/reference docs; message `chore: scaffold DevLog and define API contracts`. No secret or DB files.

### Task 2: SQLite, migrations and atomic task repository

**Files:**
- Create: drizzle.config.ts; scripts/migrate.ts, scripts/seed.ts; src/server/database/connection.ts, src/server/database/database-path.ts, src/server/database/schema/tasks.ts, agent-runs.ts, creation-batches.ts, index.ts.
- Create: src/server/modules/tasks/application/ports/task-repository.port.ts; src/server/modules/tasks/infrastructure/drizzle-task.repository.ts, task.mapper.ts; tests/support/database.ts.
- Generate: drizzle/ SQL/meta through installed Drizzle Kit (do not guess version-dependent generated names).
- Modify: package.json (predev/prestart, db commands), .gitignore, .env.example.
- Test: tests/integration/migrations.test.ts, tasks.repository.test.ts, subtask-batches.test.ts.

**Interfaces:**
- Consumes: Task/TaskDraft/TaskPatch/TaskListQuery/SubtaskDraft, Clock/IdGenerator.
- Produces: `openDatabase(path:string): DatabaseHandle` with `{db,sqlite,close():void}` and `applyMigrations(handle,folder):void` in connection.ts; `resolveDatabasePath(env,root):string` in database-path.ts; tests/support/database.ts exports `createTestDatabase(): {handle,path,reopen,cleanup}`. Migrations code is reusable by scripts/tests and does not import Next-specific server-only.
- Produces `TaskRepository`: `list(query):Promise<Task[]>`, `findById(id):Promise<Task|null>`, `listChildren(parentId):Promise<Task[]>`, `insert(task:Task):Promise<Task>`, `update(id,patch:TaskPatch,updatedAt:Date):Promise<Task|null>`, `remove(id):Promise<boolean>`.
- Produces: `createSubtasksOnce(input:{parentId,requestId,payloadHash,children:Task[]}):Promise<{tasks:Task[];replayed:boolean}>` as atomic repository operation. It rechecks parent depth, existence and existing title conflicts within transaction. No generic UnitOfWork abstraction needed.

- [ ] **Step 1: Write I01–I04 and I10 using real temporary DB files.** Include migration twice, close/reopen, filtered ordering, FK/cascade and failure after first batch item. Example:
  ```ts
  expect(afterReopen.title).toBe('Updated title');
  expect(priorityDescending.map(x => x.id)).toEqual([A, B, D, C]);
  expect(await repo.listChildren(A)).toHaveLength(0); // after injected rollback
  expect(replay.tasks.map(x => x.id)).toEqual(first.tasks.map(x => x.id));
  expect(await repo.listChildren(A)).toHaveLength(3); // after replay
  ```
- [ ] **Step 2: Verify RED.** `npm run test:integration -- tests/integration/migrations.test.ts tests/integration/tasks.repository.test.ts tests/integration/subtask-batches.test.ts` fails on missing DB/repository behavior.
- [ ] **Step 3: Implement schema/connection.** Exact columns, defaults, FK/CHECK/indexes and PRAGMAs from spec. Drizzle enums alone are not SQL CHECKs. Mapper converts ms ↔ Date. Filesystem mkdir/path resolver used by CLI and app; no directory under public/. Seed exact six design examples only when DB empty. Stable tie-breaks match spec.
- [ ] **Step 4: Implement atomic batch operation and migrations.** requestId uniqueness checked before existing-title conflict so legitimate replay succeeds. Same key with changed payload/parent conflicts; same payload on two connections returns same saved IDs. Every failure rolls back both tasks and batch row. Do not do network I/O inside transaction. Generate SQL, inspect and apply on a new test DB.
- [ ] **Step 5: Wire local startup.** `db:generate` runs Drizzle Kit generate; `db:migrate` runs `tsx scripts/migrate.ts`; `db:seed` runs `tsx scripts/seed.ts`; `db:studio` runs Drizzle Kit studio. `predev` and `prestart` run db:migrate. Use @next/env for CLI env loading. Add default DATABASE_PATH behavior without requiring env file. Production connection reuse belongs to composition at Task3; tests get independent handles.
- [ ] **Step 6: Verify GREEN.** Step2 command passes; run `npm run db:migrate` twice against a temporary DB, then close/reopen read test. Confirm ignored developer DB files with git check-ignore; migrations remain tracked. Restore test env after each case.
- [ ] **Step 7: Commit.** `feat: persist tasks with Drizzle and SQLite` for these files and migrations.

### Task 3: Task service and REST API

**Files:**
- Create: src/server/modules/tasks/domain/task.rules.ts; src/server/modules/tasks/application/tasks.service.ts, batch-hash.ts; src/server/modules/tasks/index.ts; src/server/composition.ts.
- Create: src/server/http/tasks.handlers.ts, parse-request.ts, task-response.ts, error-response.ts.
- Create: app/api/tasks/route.ts, app/api/tasks/[taskId]/route.ts, app/api/tasks/[taskId]/subtasks/route.ts.
- Test: src/server/modules/tasks/application/tasks.service.test.ts, batch-hash.test.ts; src/server/http/error-response.test.ts; tests/integration/tasks.http.test.ts.

**Interfaces:**
- Consumes: TaskRepository, Clock, IdGenerator, request contracts from Task1 (only HTTP layer imports contracts).
- Produces `createTasksService({repository,clock,idGenerator})` with methods: `list(query):Promise<Task[]>`, `get(id):Promise<{task:Task;children:Task[]}>`, `create(draft):Promise<Task>`, `update(id,patch):Promise<Task>`, `remove(id):Promise<void>`, `createSubtasks(parentId,{requestId,items}):Promise<{tasks:Task[];replayed:boolean}>`. Core validates invariants also when called by tools without HTTP.
- Produces `createTasksHandlers(service)` with `list(request)`, `create(request)`, `get(request,id)`, `update(request,id)`, `remove(request,id)`, `createSubtasks(request,id)`, all returning Promise<Response>.
- Produces `getCoreServices(): {tasks:TasksService;database:DatabaseHandle}` lazy singleton in composition; mark server-only. Production handlers reuse it; tests inject services directly.

- [ ] **Step 1: Write U10–U17 and I05–I06.** Catalog defines missing ID, immutable fields, server clock, parent depth, canonical batch hash, validation and safe error responses. Example:
  ```ts
  expect(created.createdAt.toISOString()).toBe(NOW);
  await expect(service.createSubtasks(childId, batch)).rejects.toMatchObject({code:'INVALID_PARENT'});
  expect((await handlers.create(new Request(url,{method:'POST',body:'{'}))).status).toBe(400);
  expect(deleteResponse.status).toBe(204);
  expect(await repository.findById(childId)).toBeNull();
  ```
- [ ] **Step 2: Verify RED.** `npm run test:unit -- src/server/modules/tasks src/server/http` and `npm run test:integration -- tests/integration/tasks.http.test.ts` fail on not-yet-implemented service/HTTP behavior.
- [ ] **Step 3: Implement service + HTTP factories.** Normalize title/description before hash; preserve creation time on update; throw AppError for expected conditions. Parse JSON/query, apply strict schemas, map Dates to ISO; errors never expose raw causes. Unknown query values rejected. GET routes read current data and explicitly return `Cache-Control: no-store`.
- [ ] **Step 4: Wire thin Route Handlers.** Export Node runtime; await dynamic params per current App Router API. app routes only obtain composition service and delegate to handler. Export GET/POST/PATCH/DELETE only at specified routes. Return 201 for first batch,200 for replay,204 for delete; remove no-content body.
- [ ] **Step 5: Verify GREEN.** Step2 commands pass; run full integration suite from Task2 to check persistence rules unchanged. `npm run build` works without AI env. Exercise create/get/update/delete over actual localhost HTTP once.
- [ ] **Step 6: Commit.** `feat: expose task CRUD through Route Handlers`.

### Task 4: Bounded agent runner and OpenAI adapter

**Files:**
- Create: src/server/modules/ai/application/ports/llm.port.ts; src/server/modules/ai/application/agent-runner.ts; src/server/modules/ai/definitions/tools/registry.ts; src/server/modules/ai/infrastructure/openai.adapter.ts.
- Create: tests/support/scripted-llm.ts, tests/support/openai-http-stub.ts.
- Test: src/server/modules/ai/application/agent-runner.test.ts; tests/integration/openai.adapter.test.ts.

**Interfaces:**
- Consumes: AppError/Clock; no concrete TasksService in generic runner.
- Produces `LlmPort.next(input:LlmInput):Promise<LlmTurn>`; LlmInput = `{instructions:string,userInput:string,tools:ToolDefinition[],outputSchema:Record<string,unknown>,providerState:JsonValue|null,toolResults:ToolResult[],repairMessage?:string,signal:AbortSignal}`.
- `LlmTurn = {kind:'tools';calls:ToolCall[];providerState:JsonValue} | {kind:'final';value:unknown;providerState:JsonValue}`. Refusal/incomplete/provider error throws mapped AppError. Adapter alone interprets opaque state and SDK objects.
- `ExecutableTool = {definition:ToolDefinition;parse(args:unknown):unknown;execute(args:unknown,signal:AbortSignal):Promise<JsonValue>}`. Registry by allowlisted name; never eval.
- `runAgent<T>(input:{llm:LlmPort,instructions:string,userInput:string,tools:ExecutableTool[],outputSchema:Record<string,unknown>,providerState?:JsonValue|null,signal?:AbortSignal,validateFinal:(value:unknown,observations:ToolResult[])=>Promise<T>}):Promise<{value:T;providerState:JsonValue}>`.
- `createOpenAiAdapter({apiKey,model,baseURL?}):LlmPort`, model/credentials validated lazily by caller. SDK retries=0; calls inherit abort signal.

- [ ] **Step 1: Write U18–U25 and I07–I08.** ScriptedLlm implements the port; SDK adapter integration uses local HTTP protocol stub rather than mocked adapter. Example:
  ```ts
  expect(nextInput.toolResults[0].callId).toBe('call-1');
  expect(nextInput.providerState).toEqual(previousTurn.providerState);
  expect(llm.next).toHaveBeenCalledTimes(6); // exhausting model budget
  expect(executedTools).toHaveLength(12); // maximum, 13th rejected
  expect(signal.aborted).toBe(true); // at 90000 ms
  ```
- [ ] **Step 2: Verify RED.** `npm run test:unit -- src/server/modules/ai/application/agent-runner.test.ts`; `npm run test:integration -- tests/integration/openai.adapter.test.ts`.
- [ ] **Step 3: Implement runner and registry.** 6 model calls,12 total tools,90s total deadline,1 output repair inside same budgets. Validate tool names/args, cap serialized outputs, count failed calls, pass safe errors back, support multiple function calls with matching IDs. Deadline includes tool execution and output validation; release listeners/timers in finally. Abort must stop awaited calls; no orphaned background retry.
- [ ] **Step 4: Implement provider adapter against current official SDK.** Use Responses with strict tool schemas and structured final output. Preserve full required continuation items (including provider reasoning items) in opaque state. Do not assume output_text is always present, treat refusal/incomplete/errors separately. Validate data in application even when schema format is correct. Test request serialization plus returning function_call_output, not just stubbed plain text.
- [ ] **Step 5: Verify GREEN.** Step2 commands pass without network to public API and without a real key. Check I08 also exercises lazy missing-key config and that an existing CRUD handler remains callable.
- [ ] **Step 6: Commit.** `feat: add bounded tool-calling agent runtime`.

### Task 5: Prioritization, decomposition and resumable runs

**Files:**
- Create: src/server/modules/ai/application/prioritize-tasks.ts, decompose-task.ts, continue-agent-run.ts, agent-run.ts; ports/task-context.port.ts, ports/agent-run-repository.port.ts.
- Create: src/server/modules/ai/definitions/prompts/prioritize.ts, prompts/decompose.ts; tools/task-tools.ts; output-schemas/prioritization.ts, output-schemas/decomposition.ts.
- Create: src/server/modules/ai/infrastructure/task-context.adapter.ts, drizzle-agent-run.repository.ts; src/server/modules/ai/index.ts; src/server/http/ai.handlers.ts, ai-response.ts.
- Create: app/api/ai/prioritize/route.ts, app/api/ai/decompose/route.ts, app/api/ai/runs/[runId]/route.ts, app/api/ai/runs/[runId]/continue/route.ts.
- Modify: src/server/composition.ts; src/server/modules/tasks/application/tasks.service.ts, application/ports/task-repository.port.ts, infrastructure/drizzle-task.repository.ts; tests/integration/tasks.repository.test.ts.
- Test: src/server/modules/ai/application/prioritize-tasks.test.ts, decompose-task.test.ts; tests/integration/ai-workflows.test.ts.

**Interfaces:**
- Consumes: TasksService, DatabaseHandle, LlmPort/runAgent, Clock/IdGenerator. Core output types are plain TS; HTTP maps them to Task1 contracts.
- Produces `TaskContextPort`: `listUnfinished(limit:100):Promise<{tasks:TaskSummary[];total:number;truncated:boolean}>`, `get(id):Promise<TaskContext>`. Adapter calls public TasksService API; add `listUnfinishedForAgent(limit:number):Promise<{tasks:Task[];total:number}>` to TasksService/TaskRepository with unfinished-root-only priority-desc ordering. Adapter computes ageDays, projects240-char descriptions and derives truncated. U27 tests projection; extend I03 for real SQL limit/total behavior.
- Produces `AgentRun` with fields from spec; `AgentRunRepository.create(run):Promise<void>`, `findById(id):Promise<AgentRun|null>`, `compareAndSet(id,expectedVersion,allowedStatuses,patch):Promise<AgentRun|null>` returning updated row or null on contention. Every successful transition increments version.
- Produces `createAiService({llmFactory,taskContext,runs,clock,idGenerator})` with `prioritize(signal?):Promise<PrioritizationOutcome>`, `decompose(taskId,signal?):Promise<DecompositionOutcome>`, `continue(runId,{version,answers},signal?):Promise<DecompositionOutcome>`, `getRun(runId):Promise<AgentRunView>`. Exact result fields follow REST spec; `context:{truncated,total}` on prioritization.
- Produces `createAiHandlers(aiService)` with prioritize(request), decompose(request), getRun(request,id), continue(request,id). `getAiService()` composition lazily loads AI credentials; getRun must work without credentials, so llmFactory called only during model execution.

- [ ] **Step 1: Write U26–U31 and I09; extend I03 with101 unfinished roots.** Assert listUnfinishedForAgent(100) returns100 rows and total101. Persist a clarification, reopen DB and continue with same runId/version. Example:
  ```ts
  expect(first.result.type).toBe('needs_clarification');
  expect((await runs.findById(first.runId))?.status).toBe('awaiting_input');
  expect(await taskRepo.listChildren(A)).toHaveLength(0);
  expect(resumed.result.type).toBe('proposal');
  await expect(ai.continue(runId, staleInput)).rejects.toMatchObject({code:'TASK_CHANGED'});
  ```
- [ ] **Step 2: Verify RED.** `npm run test:unit -- src/server/modules/ai/application/prioritize-tasks.test.ts src/server/modules/ai/application/decompose-task.test.ts`; `npm run test:integration -- tests/integration/ai-workflows.test.ts`.
- [ ] **Step 3: Implement tools, prompts and validators.** Require relevant tool observations before final output. Tool descriptions and policies reflect spec; no write tools. listTasks exposes ageDays from server clock and truncation; decomposition restricted to selected task/children. Validate recommendation IDs against current unfinished tasks; validate proposal cardinality/titles/known duplicates and question cardinality. Use full task description for selected task, bounded summaries for lists.
- [ ] **Step 4: Implement run storage and resume.** Persist awaiting_input before returning; server-generated question IDs and runVersion; two clarification rounds maximum. CAS claim run before execution; reject busy/completed/invalid answers. Re-read task, compare updatedAt snapshot. Failure/abort updates safe run state; getRun marks expired running run interrupted. Provider state stored as JSON never exposed via REST. Fake ports only tests; real code creates OpenAI adapter.
- [ ] **Step 5: Wire AI routes and composition.** POST start/continue consumes AbortSignal and returns only validated HTTP payload; getRun needs no model key. Missing configuration is503 and no fabricated result. Preserve task CRUD independence. Confirm creation remains Task3 API with idempotency key, not an AI tool.
- [ ] **Step 6: Verify GREEN.** Step2 commands, full unit/integration suite, lint/typecheck/build pass. With a supplied local API key, perform a small real smoke for both agents; if no key, record NOT RUN and leave final real-API acceptance open. Never request pasted secrets.
- [ ] **Step 7: Commit.** `feat: implement prioritization and resumable decomposition`.

### Task 6: Focus Graphite frontend and user interaction

**Files:**
- Create: src/frontend/_app/providers/query-provider.tsx, styles/tokens.css; src/frontend/_pages/workspace/ui/workspace-page.tsx, model/workspace-url.ts, index.ts.
- Create: src/frontend/widgets/task-list/ui/task-list.tsx, index.ts; widgets/task-details/ui/task-details.tsx, index.ts; widgets/ai-workspace/ui/ai-workspace.tsx, index.ts.
- Create: src/frontend/features/task-management/ui/task-form.tsx, ui/delete-task-dialog.tsx, api/task-mutations.ts, index.ts.
- Create: src/frontend/features/prioritize-tasks/ui/recommendations.tsx, api/prioritize.ts, index.ts.
- Create: src/frontend/features/decompose-task/ui/decomposition.tsx, ui/clarification.tsx, ui/proposal.tsx, model/state.ts, api/decompose.ts, index.ts.
- Create: src/frontend/entities/task/api/task-queries.ts, api/task-query-keys.ts, model/task-view-model.ts, ui/task-status.tsx, ui/task-priority.tsx, index.ts.
- Create: src/frontend/shared/api/http-client.ts, api/api-error.ts, ui/button.tsx, ui/input.tsx, ui/dialog.tsx, ui/select.tsx, lib/format-date.ts.
- Modify: app/page.tsx, app/layout.tsx; create app/loading.tsx, app/error.tsx; update src/frontend/_app/styles/globals.css, AGENT_LOG.md.
- Test: src/frontend/features/decompose-task/model/state.test.ts, ui/proposal.test.tsx, ui/clarification.test.tsx; src/frontend/features/task-management/ui/task-form.test.tsx.

**Interfaces:**
- Consumes: REST contracts/handlers from Tasks3/5; props use DTOs, never ORM/domain imports.
- Produces: `apiRequest<T>(path,init):Promise<T>` validates safe errors and supports204/AbortSignal; `taskKeys.list(query)`, `taskKeys.detail(id)` shared between reads/mutations.
- Produces `useTasks(query)`, `useTask(id)`, `useCreateTask()`, `useUpdateTask()`, `useDeleteTask()`, `useCreateSubtasks()`; mutation success invalidates root list + affected detail. Hook ownership follows entity-read/feature-mutation split.
- Produces `usePrioritize()`, `useDecomposition(taskId)` exposing idle/running/clarification/proposal/saving/error states and start/answer/confirm actions; server runId/version retained. `decompositionReducer(state,event)` scopes every response by taskId + local request generation.
- Workspace URL keys: status (absent=all), sort, order, taskId, aiRunId optional for rehydration. Invalid browser URL values normalize to defaults before API call. runId can rehydrate through GET API after reload.

- [ ] **Step 1: Write U32–U35 before interactions.** Catalog asserts exact stale response and checkbox behavior. Example:
  ```ts
  expect(reducer(stateForB, proposalForA).taskId).toBe(B);
  expect(screen.getByRole('button',{name:'Create 0 subtasks'})).toBeDisabled();
  expect(screen.getByLabelText('Title')).toHaveValue('Unsaved title'); // after server error
  ```
- [ ] **Step 2: Verify RED.** `npm run test:unit -- src/frontend` fails on missing intended state/components.
- [ ] **Step 3: Scaffold UI with coding agent, record prompt.** Use docs/reference/focus-graphite.png as composition/palette reference. Exact tokens from spec; task list and details left, AI panel right, responsive stack at375px. Use generated icon library assets, real labels, accessible controls. No screenshot-as-UI. Reference inconsistencies (unsorted priority rows) must not become behavior. Record generated portions and actual human/agent changes honestly.
- [ ] **Step 4: Connect CRUD, URL state and cache.** Forms/client components own UI state; API owns persistence. List root tasks, selected detail shows children and child editing. Child CRUD reachable from detail. Show loading/empty/error states, keyboard focus, delete confirmation with child impact. RSC shell stays small; no direct browser import of server services.
- [ ] **Step 5: Connect AI flows.** Visible Plan my day and Break down task tabs; clarify, edit/select proposal, cancellation, confirm. No DB write before confirm. Maintain requestId for same-payload retry, change it when payload changes. Prevent duplicate clicks; retain proposal on save error. Generic loading until final result; do not fake step telemetry. Ignore outdated response after selection change; restore saved run through aiRunId.
- [ ] **Step 6: Verify GREEN.** Step2 passes. Inspect desktop and375px screenshot of real app; check empty/loading/error/clarification/proposal states and keyboard focus. Run lint/typecheck; no cross-layer import violations. Update AGENT_LOG with observed issues only.
- [ ] **Step 7: Commit.** `feat: build Focus Graphite task and AI workspace`.

### Task 7: Browser acceptance and reproducible quality gates

**Files:**
- Create: playwright.config.ts; tests/support/e2e-app.ts, tests/support/e2e-fixtures.ts; tests/e2e/tasks.spec.ts, ai.spec.ts, ai-unavailable.spec.ts.
- Modify: tests/support/openai-http-stub.ts, package.json, vitest.config.ts, .gitignore.

**Interfaces:**
- Consumes: built Next app, real migrations, HTTP contracts; stub from Task4 returns valid Responses protocol fixtures, including tool requests and final structured output.
- Produces `startE2eApp({aiMode:'fixture'|'unconfigured'}):Promise<{baseURL,databasePath,restart():Promise<void>,stop():Promise<void>}>`; owns temporary DB/processes, fixture clock/data. Provider stub runs loopback on ephemeral port; fixture model/key are non-secret test-only strings. Missing-key mode removes inherited AI env. Per-test isolated app; workers=1 to keep deterministic resource use. Cleanup even on test failure.
- `test:e2e`=playwright test; `pretest:e2e`=npm run build. Browser suite runs production next start, not dev/HMR. Install Chromium explicitly (`npx playwright install chromium`); document OS prerequisite when needed.
- `verify` runs lint, typecheck, test:unit, test:integration, test:coverage, test:e2e (its pre-script builds). Coverage threshold scope exactly spec, not full project.

- [ ] **Step 1: Write E01–E05 with actual browser/API/SQLite.** UI create→edit→restart→delete; filter/sort/mobile; prioritization; clarification/preview/cancel/confirm; absent-key CRUD. No page.route mocking of /api. E04 also replays confirmation via browser request context with same requestId to prove no duplicates. Examples:
  ```ts
  await app.restart(); await page.reload();
  await expect(page.getByText('Updated title',{exact:true})).toBeVisible();
  expect(await countChildrenFromApi()).toBe(0); // proposal before confirm
  expect(await countChildrenFromApi()).toBe(2); // selected two after confirm/replay
  ```
- [ ] **Step 2: Verify RED on a real expected failure.** `npm run test:e2e` reports the missing journey/assertion, not only missing browser binaries. If existing implementation already passes a scenario, do not break it artificially; demonstrate the test catches its target with a temporary test-only fault/stub and restore it before committing.
- [ ] **Step 3: Complete test harness and fix observed defects at owning layer.** Restart preserves same test DB; each scenario gets a fresh path. Correct UI/API/SDK adapter failures with regression coverage. No fixture logic in production services and no automatic mock fallback. Capture traces/screenshots on failure only; ignore reports in Git.
- [ ] **Step 4: Verify GREEN.** All five scenarios pass Chromium. Coverage report meets specified core thresholds or genuine uncovered branches receive meaningful tests; never inflate numbers via trivial assertions. Run `npm run verify` once after fixes; repeat only failed/affected checks during iteration.
- [ ] **Step 5: Commit.** `test: cover core DevLog journeys end to end`.

### Task 8: Documentation, real API smoke and clean delivery

**Files:**
- Create: README.md, docs/testing/verification-results.md.
- Modify: AGENT_LOG.md, .env.example; update planning docs only for actual accepted deviations.
- No new tests merely to check prose or mirror script strings.

**Interfaces:**
- Consumes: built product, test reports, real development history, original assignment.
- Produces: exact runnable setup, documented agent steps/tools/termination/output validation/failure cases, truthfully dated verification evidence.

- [ ] **Step 1: Write operational README.** Include prerequisites, npm install/dev, optional env setup, DB migrations/seed, reset instructions requiring deliberate user action, test commands and actual architecture. Explain both agents' tools, clarification, confirmations, limits and truncation; list1–2 observed failure cases. User-authored «Рішення і компроміси» must remain explicitly assigned to the human until they provide it; never synthesize their reasoning or manual fixes.
- [ ] **Step 2: Audit AGENT_LOG.** Include agents actually used,3–5 actual prompts/chat references, generated UI, specific errors/fixes with true authorship, and work consciously retained by user. If two genuine human corrections or the author-only README section are missing, report those human deliverables as open; do not mark assignment fully ready or fabricate history.
- [ ] **Step 3: Verify fresh local setup.** Copy/checkout tracked project to a new temporary directory, preserve developer data, run npm install then npm run dev without .env. Confirm auto-migration, CRUD and AI configuration error. Restart and confirm persistence. Run with valid local key/model for both AI functions and one clarification; document model/date/observations. A key not provided is NOT RUN, not a passed test.
- [ ] **Step 4: Record actual checks.** verification-results.md lists commands/date/pass-fail-not-run, test counts and scoped coverage from reports, real API smoke, visual states checked and known limitations. Never claim all50 tests exist because the catalog lists50 scenarios. Confirm .env.example covers used config and no secrets/DB artifacts staged. GitHub publication and Loom remain separate user-directed actions.
- [ ] **Step 5: Commit and hand off.** `docs: document DevLog setup and agent behavior`. Report artifacts, commands passed, outstanding human inputs and limitations. Do not deploy/push merely because implementation is done.

## Self-review and execution handoff

Planning self-review: every original required feature maps to Tasks1–8; exact status/priority literals and endpoints are shared through spec; test catalog maps35/10/5 scenarios to owning tasks. Review Focus cases are exercised. Interface return types use Date internally and ISO at HTTP boundary. Constraints are copied from spec. Generated migration filenames intentionally delegated to pinned Drizzle Kit, not invented. No implementation or tests have run yet.

Execution preference is not selected. Recommend **Native** for this small, tightly connected task: implementer works sequentially against these interfaces, with final independent review according to the applicable execution skill. **Subagent-driven** is available if user prefers fresh implementer/reviewer per task and accepts additional context cost. Read the selected execution skill before starting. Do not dispatch agents during this planning task.
