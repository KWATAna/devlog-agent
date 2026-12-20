# План рефакторингу сценаріїв AI DevLog

> **Для виконавців.** Виконай завдання через `superpowers:executing-plans` або `superpowers:subagent-driven-development` відповідно до обраного способу виконання. Позначай пройдені кроки через `- [x]`.

**Мета.** Зробити кожен із чотирьох сценаріїв AI окремим модулем, придатним для читання й перевірки через його звичайний виклик.

**Архітектура.** Чотири папки в `application/workflows/` містять операції та налаштування відповідного сценарію. `createAiService` зберігає наявний інтерфейс для HTTP і Slack та збирає перші три сценарії. Notes підключається окремою фабрикою з портами імпорту й збереження. Спільний runner і адаптери залишаються в модулі AI.

**Стек.** Next.js App Router, TypeScript, Zod, OpenAI Responses API, Drizzle, SQLite, Vitest і Playwright.

**Специфікація.** [Організація сценаріїв AI у DevLog](../specs/2026-12-03-ai-workflow-organization.md)

## Обмеження

- Використовуємо наявний стек проєкту та Node.js 22.22.2.
- Зберігаємо всі наявні URL, HTTP-контракти, UI та поведінку. Збережені SQLite-дані сумісні без міграції.
- Чотири сценарії використовують спільні `runAgent`, порт моделі й адаптер OpenAI. Кожен сценарій визначає власний контекст і допустимі дії.
- Серверне ядро залежить від портів. Next.js, Drizzle, OpenAI SDK, Slack і завантаження Google Docs підключаються через наявні адаптери. `composition.ts` збирає залежності.
- Підтвердження підзадач і змін Notes, а також відправка Slack зберігають поточні правила запису, повторів і авторизації.

## Що перевірити під час рев’ю

| Сценарій | Очікування | Завдання |
|---|---|---|
| Завислий запуск | Після 90 секунд читання позначає запуск як `INTERRUPTED`. | 1 |
| Старий план доступний із вимкненою моделлю | Читання SQLite повертає збережені дані без створення клієнта моделі. | 2 |
| Два запити продовжують одне уточнення | Лише один отримує право продовжити запуск. | 3 |
| Старий Slack-апдейт у форматі `{message}` | Читання повертає текст без токена на відправку. | 4 |
| У запиті Notes є і текст, і посилання | Агент отримує введений текст, а посилання зберігається як джерело. | 5 |

## Карта файлів

Шляхи в цій секції відносні до `src/server/modules/ai/`. Тестові шляхи нижче відносні до кореня репозиторію.

| Шлях | Відповідальність |
|---|---|
| `application/agent-runner.ts`, `application/ports/llm.port.ts`, `infrastructure/openai.adapter.ts` | Спільний цикл інструментів, порт моделі та адаптер Responses API. |
| `application/run-lifecycle.ts` | Спільні операції з `AgentRun` поверх чинного `RunRepository`. |
| `application/workflows/shared/{model-output.ts,task-tools.ts}` | Перевірка виходу моделі та спільний код для опису й читання задач. |
| `application/workflows/plan-my-day/{workflow.ts,definition.ts}` | Генерація та читання плану. Тут лежать промпт, схема й `listTasks`. |
| `application/workflows/break-down-task/{workflow.ts,definition.ts}` | Генерація та продовження декомпозиції. Тут лежать промпт, схема, `getTask` і `getSubtasks`. |
| `application/workflows/status-update/{workflow.ts,definition.ts,slack-delivery.ts}` | Чернетка, актуальний Next і правила відправки. Slack HTTP-адаптер і репозиторій доставки залишаються в `infrastructure/`. |
| `application/workflows/notes/{workflow.ts,analyze-notes.ts,ports.ts}` | Вибір джерела тексту, аналіз, збереження чернетки й підтвердження. Промпт і схеми аналізу залишаються поруч із ним. |
| `application/ai.service.ts`, `src/server/composition.ts` | Фасад наявного AI API та підключення залежностей. |

## Завдання 1. Виділити керування записами запусків

**Файли.** Створи `application/run-lifecycle.ts`. Зміни `application/ai.service.ts`. Тести в `src/server/modules/ai/application/ai.service.test.ts` та `tests/integration/ai-workflows.test.ts`.

**Інтерфейс.** `createRunLifecycle({runs,clock,idGenerator})` споживає `RunRepository`, `Clock` і `IdGenerator`. Повертає `start(kind: AgentRun['kind'], taskId: string | null, taskUpdatedAt: Date | null): Promise<AgentRun>`, `find(id: string): Promise<AgentRun>`, `transition(run: AgentRun, patch: Omit<RunPatch, 'updatedAt'>): Promise<AgentRun>`, `execute<T>(run: AgentRun, operation: () => Promise<T>): Promise<T>` та `getRun(id: string): Promise<AgentRun>`.

- [x] Запусти чинні `ai.service.test.ts` та `ai-workflows.test.ts` через відповідні Vitest projects, щоб зафіксувати базову поведінку. В I09 є перевірка, що прострочений запуск переходить у `{status:'failed',errorCode:'INTERRUPTED',providerState:null}`.
- [x] Перенеси наявний код цих п’яти операцій у фабрику. Збережи `RUN_CONFLICT`, версію, часові позначки, очищення стану після помилки й поточну поведінку `getRun` при одночасному оновленні.
- [x] Підключи фабрику до `createAiService`. Залиш `AiService.getRun` доступним для обох маршрутів читання й продовження запуску.
- [x] Повтори тести. Очікування — проходить I09 із перезапуском SQLite і всі тести AI service.

## Завдання 2. Виділити Plan my day і спільні функції для інструментів

**Файли.** Створи `application/workflows/plan-my-day/{workflow.ts,definition.ts}` та `application/workflows/shared/{model-output.ts,task-tools.ts}`. Зміни `application/ai.service.ts`, `definitions/{prompts.ts,output-schemas.ts,tools/task-tools.ts}` і `application/analyze-notes.ts`. Тест у `tests/integration/ai-workflows.test.ts`.

**Інтерфейс.** `createPlanMyDay({tasks,runs,clock,llmFactory,lifecycle})` повертає `prioritize(signal?: AbortSignal): Promise<{runId:string} & Prioritization>` та `dailyPlans(): Promise<{today:DailyPlan | null;yesterday:DailyPlan | null}>`. Використовує `lifecycle` із завдання 1 і `RunRepository.listDailyPlans`. Для задач потрібні `find` і `listUnfinishedForAgent`.

- [x] У тесті відновлення плану після повторного відкриття БД підстав фабрику моделі, яка кидає помилку при виклику. Перевір `expect(await reloaded.dailyPlans()).toEqual({today:todayPlan,yesterday:yesterdayPlan})` з очікуваними знімками фікстури. Для рефакторингу це тест сумісності на чинній реалізації.
- [x] Перенеси чинні `modelSchema`, `parseOutput`, `objectResult` та `successfulRead(observations: ToolResult[], name: string)` у `shared/model-output.ts`. Перенеси `tool<T>`, `snapshot`, `summary`, `TaskContext` і ліміт коротких знімків у `shared/task-tools.ts`. Онови імпорти чинних споживачів.
- [x] Перенеси `prioritizeInstructions`, `prioritizationOutput` та `prioritizationTools` у `definition.ts`. Спільну частину чинних промптів тримай одним експортом `taskPolicy` у `shared/task-tools.ts`.
- [x] Перенеси `dailyPlans` і `prioritize` у фабрику сценарію та підключи її через `createAiService`. Збережи до 100 кандидатів, максимум три рекомендації, віковий контекст, перевірку ID та київську дату.
- [x] Запусти `npm run test:unit -- ai.service.test.ts` та `npm run test:integration -- ai-workflows.test.ts analyze-notes.test.ts`. Очікування — план читається без моделі, дублікати й завершені задачі відхиляються, Notes використовує спільні функції схеми.

## Завдання 3. Виділити Break down task

**Файли.** Створи `application/workflows/break-down-task/{workflow.ts,definition.ts}`. Зміни `application/ai.service.ts` та три файли в `definitions/`, які містять старі визначення. Тести в `src/server/modules/ai/application/ai.service.test.ts` і `tests/integration/ai-workflows.test.ts`.

**Інтерфейс.** `createBreakDownTask({tasks,llmFactory,lifecycle,idGenerator})` повертає `decompose(taskId: string, signal?: AbortSignal): Promise<BreakdownResult>` та `continue(id: string, input: ContinueInput, signal?: AbortSignal): Promise<BreakdownResult>`. `BreakdownResult` має форму `{runId:string;version:number;result:Decomposition}`. Для задач потрібні `find`, `get` та `listChildrenForAgent`.

- [x] Зафіксуй проходження I09. Одночасні продовження на одній версії мають дати один успішний результат і один `RUN_CONFLICT`.
- [x] Перенеси `decomposeInstructions`, `decompositionOutput` та `decompositionTools` у визначення сценарію. Збережи видимість лише вибраної кореневої задачі та її дітей.
- [x] Перенеси `validateAnswers`, `breakdown`, `decompose` і `continue` у фабрику. Залиш максимум два раунди уточнення, перевірку `taskUpdatedAt`, стан провайдера для продовження та перевірку дублікатів назв.
- [x] Підключи методи фабрики через `createAiService` і повтори unit та integration тести попереднього завдання. Очікування — проходять U28–U31 та I09.

## Завдання 4. Виділити Status update і відправку Slack

**Файли.** Створи `application/workflows/status-update/{workflow.ts,definition.ts}`. Перенеси `application/slack-delivery.ts` у цю саму папку. Зміни `application/ai.service.ts`, `src/server/{composition.ts,http/ai.handlers.ts,http/slack.handlers.ts}` та імпорти тестів. Після переносу видали три старі файли визначень, коли в них більше немає споживачів.

**Інтерфейс.** `createStatusUpdate({tasks,runs,lifecycle,clock,llmFactory})` повертає `statusUpdate(signal?: AbortSignal): Promise<StatusDraft>` і `latestStatusUpdate(): Promise<StatusDraft | null>`. `StatusDraft` містить `runId:string`, `generatedAt:string` і або `message:string`, або `planDate:string` та `sections:StatusSnapshot & {next:StatusTask[]}`. Для задач потрібні `find` і `listRecentByStatus`. Slack споживає лише `dailyPlans`, `latestStatusUpdate` і `statusUpdate` через чинний структурний інтерфейс.

- [x] Додай до `tests/integration/ai-workflows.test.ts` тест з успішним старим запуском `status-update` і `result:{message:'Legacy update'}`. Виклич `createAiHandlers(ai).latestStatusUpdate()` й перевір `expect(await response.json()).toEqual({runId:legacy.id,generatedAt:legacy.updatedAt.toISOString(),message:'Legacy update'})`.
- [x] Перенеси визначення статусу, побудову відповіді та методи сценарію. Збережи точні назви задач і читання Next із сьогоднішнього плану під час кожного отримання чернетки. Збережи порядок і пропуск видалених та завершених задач.
- [x] Перенеси `createSlackDelivery` і `draftVersion`, онови імпорти. Збережи спільний запис доставки Manual і Cron, перевірку версії чернетки й `DEVLOG_SLACK_SCHEDULE_TIME`, включно із поточним значенням за замовчуванням `08:00`.
- [x] Запусти `npm run test:integration -- ai-workflows.test.ts slack-delivery.test.ts`. Очікування — проходять сумісність старої чернетки, узгодження Next і плану, авторизація та дедуплікація Slack.

## Завдання 5. Виділити Notes і спростити підключення залежностей

**Файли.** Створи `application/workflows/notes/{workflow.ts,ports.ts}`. Перенеси `application/analyze-notes.ts` у цю папку. Зміни `src/server/composition.ts`, `src/server/modules/ai/infrastructure/drizzle-notes.repository.ts` і `tests/integration/analyze-notes.test.ts`. Створи `src/server/modules/ai/application/workflows/notes/workflow.test.ts`.

**Інтерфейс.** Порт `NotesRepository` має `save(input: {sourceUrl?:string;suggestions:NoteSuggestion[]}): NotePreview` і `apply(input: {previewId:string;selectedIds:string[]}): NoteApplyResult`. Типи ядра перенеси з аналізатора та опиши в `ports.ts` зі структурою поточних відповідей. `NotePreview` містить `previewId`, `suggestions` і опційне `sourceUrl`. `NoteApplyResult` містить `tasks: {id:string;title:string}[]`. `createNotesWorkflow({tasks,repository,llmFactory,importSource})` повертає `preview(input: {text?:string;sourceUrl?:string},signal: AbortSignal): Promise<NotePreview>` і `apply(input: {previewId:string;selectedIds:string[]}): NoteApplyResult`. `importSource(source: string | undefined, signal: AbortSignal): Promise<string>` реалізує чинний адаптер Google Docs.

- [x] Напиши тест фабрики до переносу. Виклич `preview({text:'Investigate login',sourceUrl:'https://docs.google.com/document/d/example/edit'},signal)` з тестовою відповіддю моделі `{kind:'final',value:{suggestions:[]},providerState:null}`. У тесті задай `sourceUrl` цією самою адресою. Перевір `expect(importSource).not.toHaveBeenCalled()`, `expect(llm.next).toHaveBeenCalledWith(expect.objectContaining({userInput:JSON.stringify({notes:'Investigate login'})}))` і `expect(repository.save).toHaveBeenCalledWith({suggestions:[],sourceUrl})`.
- [x] Запусти `npm run test:unit -- workflows/notes/workflow.test.ts`. Очікування — тест падає, бо ще немає фабрики.
- [x] Перенеси аналізатор та створи фабрику. У `preview` збережи поточний порядок створення клієнта моделі, вибору тексту, аналізу й збереження. `apply` делегує до чинного SQLite-репозиторію. У composition root тільки підключи адаптери до фабрики. HTTP-контракти залишаються у `src/contracts/notes.ts`.
- [x] Повтори unit-тест і запусти `npm run test:integration -- analyze-notes.test.ts notes.repository.test.ts google-doc-notes.test.ts`. Очікування — проходять імпорт посилання, перевірка цитат, окрема задача без батька, повтор підтвердження та відкат конфліктної вибірки.

## Підсумкова перевірка

- [x] Онови лише абзац «Архітектура» в `README.md`, щоб він відповідав файловій структурі.
- [x] Запусти `npm run verify` і `git diff --check`. Очікування — код проходить ESLint, TypeScript, Vitest, production build і Playwright. Браузерні тести використовують ізольовану SQLite та тестовий OpenAI endpoint.
- [x] Перевір diff. Маршрути й формати даних збережено. Міграцій і змін UI немає. Під час перевірок використовуй тестовий Slack-транспорт та збережи сторонні зміни робочого дерева. Якщо домовлено про коміти, після кожного зеленого етапу індексуй тільки файли цього етапу.
