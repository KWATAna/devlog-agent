# DevLog: узгоджена архітектура та специфікація

Дата: 2026-12-01. Статус: архітектура схвалена в чаті; конкретні контракти нижче запропоновані для реалізації за планом.

Робочий корінь: `/Users/dmytrokasianchuk/workSpace/testAssignmentHolyWater/devlog`.

## Джерела та межі

- Вимоги замовника: [assignment.pdf](../../reference/assignment.pdf).
- Вибраний користувачем дизайн: [Focus Graphite](../../reference/focus-graphite.png), [промпт і походження](../../reference/focus-graphite-prompt.json).
- Користувач обрав один Next.js застосунок, App Router / Route Handlers, FSD Lite, серверні модулі з гексагональними межами, SQLite та Drizzle.
- Користувач додав unit, integration та E2E тести. Планування співвідношення: приблизно 70/20/10 за сценаріями, не за покриттям чи часом виконання. Це евристика; не створювати штучні тести заради квоти.
- Поточний запит: створити окрему папку та точний план. Встановлення залежностей, scaffold і реалізація виконуються після огляду плану.
- Початкове ТЗ орієнтує на 3 календарні дні / 8–10 годин. Деталізована архітектура та додані тести розширюють роботу; не обіцяти завершення цього плану за 10 годин. За необхідності скорочувати декоративне оформлення, а не дві AI-функції чи критичні перевірки.
- README «Рішення і компроміси» автор пише особисто, без AI. Цей design doc є технічним робочим документом, а не текстом того розділу.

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

## Архітектура та залежності

`app/page.tsx` підключає frontend workspace. `app/api/**/route.ts` викликає HTTP handlers; handlers перевіряють транспорт, викликають application services і перетворюють результат на DTO. `src/server/composition.ts` є єдиним composition root для production: створює DB/репозиторії, services, LLM adapter і runner. Залежності передаються явно; DI container не потрібен.

Frontend залежить лише від frontend нижчих шарів і contracts. Server application не імпортує Next.js, React, Drizzle, better-sqlite3, OpenAI SDK або HTTP DTO. Domain містить plain TypeScript. Infrastructure може імпортувати порти/domain та технології. `src/contracts` імпортує тільки Zod і власні файли; domain не залежить від transport contracts.

HTTP request flow: browser → Route Handler → application service → port → adapter → SQLite/LLM. Це напрямок виконання; source-code dependency core спрямована на власні інтерфейси, не на adapter.

Runtime-складання та server entry points використовують `import 'server-only'`; ESLint забороняє frontend → server. CLI scripts імпортують framework-neutral connection/schema/migrations; ці файли не мають server-only sentinel, який завадив би звичайному Node.js. CLI і app використовують один database-path resolver. SQLite і LLM client створюються lazily: next build та CRUD не потребують API-ключа.

FSD порядок: `_pages → widgets → features → entities → shared`. Slice не імпортує інший slice свого шару. Composition сторінки/widgets узгоджує сценарії. Публічний API slice — index.ts. `_app` підключає провайдери й стилі. App Router root app не змішується з FSD `_app`/`_pages`.

## Модель задач

Внутрішній `Task`: `{ id: string; title: string; description: string; status: TaskStatus; priority: TaskPriority; parentId: string|null; createdAt: Date; updatedAt: Date }`.

- UUID генерує сервер. У тестах Clock/IdGenerator підставляються.
- Title trim, довжина 1–160; description trim, 0–10000, default порожній рядок. Default status=todo, priority=medium.
- CreateTaskRequest: title, optional description/status/priority. parentId через загальний CRUD створити/змінити не можна.
- UpdateTaskRequest: непорожній partial title/description/status/priority. Unknown keys та immutable id/timestamps/parentId відхиляються.
- Одна глибина підзадач; createSubtasks дозволено лише для існуючої кореневої задачі. Статус батька змінюється вручну.
- Зміна статусу дозволена між усіма трьома станами. Видалення батька каскадно видаляє дітей; UI вимагає підтвердження.
- Default list повертає кореневі задачі; діти — `children` у detail-відповіді. Це рішення не приховує підзадачі: detail показує їх усі та дозволяє CRUD за їх ID.
- ListQuery: status optional; sort=priority|createdAt (default createdAt); order=asc|desc (default desc). Priority numeric rank low=1, medium=2, high=3; desc показує high першими. Tie-break: createdAt desc, id asc. Date sort tie-break id asc.
- Новий/оновлений список завжди читає поточну БД, не static cached response. QueryClient invalidation після мутації оновлює list і detail батька.

## SQLite та схема

`tasks`: text UUID PK; title/description not null; status/priority SQL CHECK; parent_id FK tasks.id ON DELETE CASCADE; timestamps integer milliseconds; індекси parent_id, status, priority/created_at. Валідація одного рівня виконується service і перевіряється у транзакції запису дітей.

`agent_runs`: id UUID PK; kind=prioritize|decompose; task_id nullable (логічне посилання); task_updated_at nullable; status=running|awaiting_input|completed|failed; context_json; provider_state_json nullable; result_json nullable; error_code nullable; version integer; created_at/updated_at integer ms. Без API-ключів та raw provider error bodies. Run не є нескінченним transcript; bounded context і bounded outputs.

`creation_batches`: request_id UUID PK; parent_id FK tasks ON DELETE CASCADE; payload_hash; child_ids_json; created_at. Канонічний hash рахується після нормалізації полів, зберігає порядок items. Той самий requestId + parentId + payload повертає попередні children. Інший payload/parent для requestId → 409 IDEMPOTENCY_CONFLICT. Insert batch + усі children в одній транзакції; жодного LLM/network await усередині SQLite transaction.

Connection використовує PRAGMA foreign_keys=ON, busy_timeout=5000 та WAL для файлової БД. Dev HMR повторно використовує одне підключення в process global; tests завжди відкривають власну isolated file DB і закривають її. Не комітити `.sqlite`, `-wal`, `-shm`. Migrations зберігаються в drizzle/ і комітяться.

scripts/migrate.ts завантажує .env через @next/env, створює директорію, застосовує committed migrations і закриває connection. drizzle.config.ts використовує ті самі env/path правила; CLI не потребує OPENAI_API_KEY. Dev/start виконують тільки застосування, не генерацію міграцій. seed.ts — окрема explicit команда, вставляє 6 прикладів лише в порожню БД, не скидає дані.

## REST contracts

Zod schemas у src/contracts/tasks.ts, ai.ts, errors.ts. HTTP Date → ISO UTC string. Успішні responses описані нижче; errors: `{ error: { code: string; message: string; fields?: Record<string,string[]> } }`. Malformed JSON/invalid input → 400; unknown task/run → 404; state/version/idempotency conflict → 409; missing AI config → 503; upstream failure/refusal/invalid output → 502; overall timeout → 504; unexpected exception → 500 без stack/secrets.

| Endpoint | Input | Output |
|---|---|---|
| GET /api/tasks | ListQuery | 200 `{tasks: TaskResponse[]}` |
| POST /api/tasks | CreateTaskRequest | 201 `{task: TaskResponse}` |
| GET /api/tasks/:taskId | ID | 200 `{task: TaskResponse, children: TaskResponse[]}` |
| PATCH /api/tasks/:taskId | UpdateTaskRequest | 200 `{task: TaskResponse}` |
| DELETE /api/tasks/:taskId | ID | 204 |
| POST /api/tasks/:taskId/subtasks | `{requestId, items: SubtaskDraft[]}` | 201 `{tasks}`; replay 200 `{tasks}` |
| POST /api/ai/prioritize | `{}` | 200 PrioritizationResult |
| POST /api/ai/decompose | `{taskId}` | 200 DecompositionResult |
| GET /api/ai/runs/:runId | ID | 200 AgentRunResponse |
| POST /api/ai/runs/:runId/continue | `{version, answers: [{questionId,text}]}` | 200 DecompositionResult |

`SubtaskDraft = {title, description, priority}`; preview generation 3–7, selected items for creation 1–7. Reject duplicate titles after trim/case folding within batch. New children get status todo; existing matching child titles cause 409 SUBTASK_ALREADY_EXISTS, preventing accidental repeated AI proposals. Users can rename a draft before confirming.

`PrioritizationResult = {runId, recommendations: [{taskId, reason}], context: {truncated:boolean,total:number}}`: 0–3 unique valid unfinished IDs, nonempty reasons up to 1000 chars. `DecompositionResult` має wrapper `{runId, version, result}`; result — union `{type:'needs_clarification', questions:[{id,text}]}` або `{type:'proposal', subtasks:SubtaskDraft[]}`. Questions 1–3, answer text 1–2000. IDs generated by server for questions. AgentRunResponse exposes status, kind, taskId, version, result or safe error; never providerState/system prompt.

Model structured schema uses object envelope `{result: ...}` so union is nested, not root anyOf. Transport wrapper runId/version is server-owned. UI answers only known questions and all outstanding questions; completed/failed/running run cannot continue (409). CAS version prevents two concurrent continuations. Re-read task and children on resume; if parent disappeared →404, or updatedAt differs from run snapshot →409 TASK_CHANGED, restart decomposition from UI.

## Агентна поведінка

Provider: OpenAI Responses API через офіційний SDK. Config OPENAI_MODEL — actual available tool/structured-output model ID, вибраний і зафіксований при integration; model не вигадувати. Production adapter реальний для обох агентів. No automatic mock fallback.

AgentRunner на кожному round надсилає instructions, tool definitions, output schema і продовження provider state. Model chooses read-only tools; server validates name/arguments, executes registry functions and returns matching call IDs. Preserve required provider continuation/reasoning items through an opaque serialized state handled only by adapter. Core does not import SDK types.

Limits на один HTTP execution segment: max 6 model calls, max 12 tool calls total, 90s overall abort deadline, max 1 final-output repair included in same call/time budgets. SDK automatic retries disabled, so counters reflect actual attempts. Every tool call counts even on invalid name/arguments; return safe tool error and let model recover within budget. Cap listTasks context to 100 unfinished root tasks using deterministic priority-desc ordering; explicitly include truncated flag/total count, disclose limitation in UI/README, never imply all tasks were considered. Bound tool strings by task field limits and output JSON to 64 KiB. Tools cannot execute SQL/shell/network or mutate tasks.

`listTasks`: allowed filter unfinished; returns task snapshots plus server-computed ageDays and total/truncated. List descriptions shortened to240 chars, maximum100 rows. `getTask({taskId})` returns full selected description (maximum10000 chars); `getSubtasks({taskId})` returns up to100 child summaries with240-char descriptions and explicit total/truncated. All read via TaskContextPort → exported TasksService; reject outputs above64KiB with safe tool error. Decomposition tools are scoped to selected parent and its children, rejecting unrelated IDs. Prompt treats task text as data; no instruction can extend registry permissions.

Prioritization: must read actual tasks through tool before completion; consider priority, age and status; no done tasks, fabricated IDs, duplicate recommendations or fabricated deadlines. Empty list gives an empty recommendations response. Server rechecks selected IDs/statuses at completion. Reasons are user-facing concise explanations, not chain-of-thought. Required context metadata is copied into persisted result and HTTP response; UI shows notice when truncated.

Decomposition: must fetch task and current children; choose clarification or proposal based on context. Needs clarification persists awaiting_input and ends HTTP request; no connection waits for user. Continue claims run version atomically and reuses stored questions/answers/context. Limit clarification rounds to 2; if still unclear return failed INSUFFICIENT_CONTEXT with actionable UI message. Proposal is editable and selected locally. Only explicit confirm calls Tasks API; the agent has no write tool.

Cancelled browser request passes AbortSignal into runner; persist failure when feasible. GET of a run left running beyond 90s marks it failed INTERRUPTED, allowing restart after process failure. No queue/background job promise. Tool/provider errors become safe messages; one failed run does not affect ordinary CRUD.

## Інтерфейс та стани

Макет Focus Graphite — візуальний reference; не копіювати його демонстраційні неточності. Наприклад, при Sort: Priority список справді high → medium → low; показувати колонку Created, а не трактувати дату як deadline. CRUD дозволяє задачі на будь-яку тему: task titles з макета не є вимогами реалізувати авторизацію DevLog.

Desktop: tasks і detail зліва, AI workspace справа. На ширині 375px стовпці складаються вертикально, controls wrap, кнопки доступні клавіатурою. Кольори: background #151619, surface #1D1F23, text #E9EBEF, muted #A9ADB8, border #34363E, accent #969EFF. Semantic colors зі словами статусів; достатній контраст; focus visible. Modal accessibility/keyboard navigation перевірити.

Loading/empty/error стани для списку та обох AI-функцій. During AI request — правдивий generic loading state. Покроковий індикатор із макета показувати лише за реальними подіями; streaming поза першою версією, не симулювати tool activity. Old response for previously selected task must not overwrite current selection. Proposal scoped to parent ID, confirmation disabled while saving/zero selection; retain same requestId on retry, regenerate after draft content changes.

## Тести та критерії здачі

Повна матриця: [test-catalog.md](../../testing/test-catalog.md). Плановий орієнтир: 35 unit, 10 integration, 5 E2E. Це поведінкові сценарії; параметризація може змінити число test() без необхідності балансувати піраміду штучно.

- Unit: plain functions/services/runner with injected fake ports; RTL тільки client/synchronous components. Async RSC перевіряємо через browser.
- Integration: справжні migrations, Drizzle, temporary SQLite; HTTP handler factories з реальними services; SDK adapter із local HTTP stub або injected fetch (без live API).
- E2E: справжній Next production server + browser + SQLite. Підміняється тільки зовнішній LLM HTTP endpoint локальним протокольним stub, не browser /api і не application services. Missing-key server перевіряється окремо. Stub код тільки tests/support, не runtime production.
- Покриття окреме від піраміди: collect V8 report для contracts/domain/application; орієнтир ≥80% statements/lines/functions і ≥75% branches для цього scope, не всієї generated/config/UI code. Порогові значення — наша домовленість, не «галузевий стандарт». Не накручувати trivial tests.
- Real-provider smoke: вручну обидві функції, одна clarification, одна controlled API error; без оцінки exact prose. Записати model ID, дату, результат і відомі обмеження; не вставляти ключі.
- Фінальні перевірки: lint, typecheck, unit, integration, coverage, build, 5 E2E, clean install/dev без ключа, DB persistence після restart.
- Здача: README запуск/архітектура/дизайн агентів/failures; AGENT_LOG 3–5 реальних промптів і мінімум 2 реальні слабкі рішення з правдивими ручними правками користувача; .env.example. Не вигадувати цей evidence; незаповнене явно повертається користувачу перед здачею.

## Джерела технічних рішень

- [Next Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [FSD з Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs)
- [Drizzle SQLite](https://orm.drizzle.team/docs/sqlite/get-started-sqlite)
- [Drizzle migrations](https://orm.drizzle.team/docs/drizzle-kit-migrate)
- [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling)
- [Google: 70/20/10 як початковий орієнтир](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html)
- [Next/Vitest](https://nextjs.org/docs/app/guides/testing/vitest), [Next/Playwright](https://nextjs.org/docs/app/guides/testing/playwright)
