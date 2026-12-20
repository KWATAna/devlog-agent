# DevLog: каталог тестів

Каталог описує цільові сценарії. Фактичні результати запуску наведені у [verification-results.md](verification-results.md). Суміжні сценарії можуть бути в одному тесті або в спільному файлі.

Орієнтир: **35 unit / 10 integration / 5 E2E = 70% / 20% / 10%**. Рахуємо поведінкові сценарії, не кількість expect(), не coverage і не час. Параметризовані перевірки дозволені. Нові дефекти отримують регресійні тести без штучного підтримання точного відсотка.

Unit = один модуль із fake ports; integration = кілька реальних модулів/SQLite/HTTP adapter; E2E = browser → реальний Next HTTP → services → SQLite, із підміною лише зовнішнього LLM. RTL-тест із mocked network не називати E2E.

Фіксовані fixtures: NOW=`2026-12-01T10:00:00.000Z`; task A id=`00000000-0000-4000-8000-000000000001`, title=`Fix session timeout`, description=`Keep active sessions alive; expire idle sessions after 30 minutes.`, status=in-progress, priority=high, createdAt=`2026-11-26T10:00:00.000Z`; task B id ending 002, todo/high, createdAt Nov 27; C ending 003, todo/low, Nov 29; D ending 004, done/medium, Nov 25. task.updatedAt початково дорівнює createdAt. Run id ending 100; requestId ending 200. `drafts` = 3 distinct title/description/priority записи: Reproduce expiry/high, Refresh on activity/high, Test idle sessions/medium. `task()` і `draft()` — helpers з overrides у tests/support/fixtures.ts. Нижче assertion fragments описують перевірюваний результат; setup використовує Interfaces відповідної задачі плану.

## Unit: 35 сценаріїв

| ID | Файл (від кореня devlog) / test name | Вхід і ключові assertions |
|---|---|---|
| U01 | src/contracts/tasks.test.ts — create_defaults | `CreateTaskSchema.parse({title:' A '})` → `expect(value).toEqual({title:'A',description:'',status:'todo',priority:'medium'})` |
| U02 | той самий — rejects_blank_or_long_title | `''`, spaces, 161 chars → `expect(schema.safeParse(input).success).toBe(false)`; 160 chars accepted |
| U03 | той самий — rejects_unknown_status_priority | status=`blocked`, priority=`urgent` → `success=false` |
| U04 | той самий — description_boundary | 10000 chars accepted, 10001 rejected |
| U05 | той самий — rejects_immutable_and_empty_patch | PATCH `{}`, `{id:A}`, `{parentId:A}`, `{createdAt:NOW}` rejected |
| U06 | той самий — validates_batch_shape | requestId UUID required; items 1/7 accepted, 0/8 rejected; blank item title rejected |
| U07 | той самий — validates_list_query | absent params → createdAt/desc; status=blocked, sort=title, order=random rejected |
| U08 | src/contracts/ai.test.ts — validates_answer_shape | noninteger/negative version, blank answer, >2000 chars, duplicate questionId rejected |
| U09 | src/server/config/env.test.ts — missing_ai_key_does_not_break_core | core config loads with no key; AI config accessor throws `AI_NOT_CONFIGURED`, not an import-time error |
| U10 | src/server/modules/tasks/application/tasks.service.test.ts — create_uses_server_clock_and_id | fake clock/id; `expect(created.id).toBe(A)`; `expect(created.createdAt.toISOString()).toBe(NOW)` |
| U11 | той самий — update_preserves_identity | change title; id/parentId/createdAt same, updatedAt equals injected now |
| U12 | той самий — unknown_task | get/update/remove missing ID → `rejects.toMatchObject({code:'NOT_FOUND'})` |
| U13 | той самий — rejects_second_level_subtask | createSubtasks on child → `INVALID_PARENT`; `expect(repo.createSubtasksOnce).not.toHaveBeenCalled()` |
| U14 | той самий — rejects_duplicate_subtask_titles | case/trim-equivalent titles within proposal or against existing children → validation/conflict; no write |
| U15 | той самий — validates_before_batch_write | invalid draft in selected batch → no call to atomic repository operation |
| U16 | src/server/modules/tasks/application/batch-hash.test.ts — canonical_batch_hash | same normalized values/property order → same hash; changed priority or item order → different hash |
| U17 | src/server/http/error-response.test.ts — maps_safe_errors | NOT_FOUND→404, TASK_CHANGED→409, AI_NOT_CONFIGURED→503, AI_TIMEOUT→504; unknown error→500 and no raw secret in JSON |
| U18 | src/server/modules/ai/application/agent-runner.test.ts — tool_result_round_trip | scripted LLM requests getTask; assert result fed back with matching callId; final returned only after required read |
| U19 | той самий — preserves_provider_state | next input providerState equals previous output providerState, including opaque continuation items |
| U20 | той самий — bounds_model_calls | endless tool loop → AGENT_LIMIT; `expect(llm.next).toHaveBeenCalledTimes(6)` |
| U21 | той самий — bounds_tool_calls | model requests 13 calls; at most 12 execute; no unbounded batch; AGENT_LIMIT |
| U22 | той самий — overall_deadline | fake timers 90000ms; AbortSignal aborted; `AI_TIMEOUT`; no further tool call |
| U23 | той самий — browser_abort | abort supplied signal during provider wait; stop execution and return controlled cancelled failure |
| U24 | той самий — one_output_repair | invalid final then valid → success; invalid twice → INVALID_AI_OUTPUT; repair counts toward 6-call limit |
| U25 | той самий — rejects_unknown_or_malformed_tool | deleteTask/invalid taskId never dispatched; safe tool error returned; budget still counts call |
| U26 | src/server/modules/ai/application/prioritize-tasks.test.ts — rejects_bad_recommendations | unknown/done/duplicate IDs rejected; completion must follow listTasks observation |
| U27 | той самий — empty_and_truncated_context | zero tasks → `recommendations=[]`; 101 tasks → tool sees 100 and `{truncated:true,total:101}`; metadata reaches UI response |
| U28 | src/server/modules/ai/application/decompose-task.test.ts — asks_before_proposal | fake returns question; status awaiting_input, 1–3 questions, no task writes; getTask/getSubtasks observed |
| U29 | той самий — stale_task_on_continue | updatedAt changed → TASK_CHANGED; missing parent→NOT_FOUND; no model invocation |
| U30 | той самий — bounds_clarification_rounds | already two rounds then asks again → INSUFFICIENT_CONTEXT; run failed |
| U31 | той самий — rejects_invalid_resume | wrong version, unknown/missing answer IDs, completed/failed/running state → conflict/validation; no model call |
| U32 | src/frontend/features/decompose-task/model/state.test.ts — ignores_late_other_task_result | selected B; response tagged A arrives → `expect(state.taskId).toBe(B)` and A proposal absent |
| U33 | src/frontend/features/decompose-task/ui/proposal.test.tsx — selection_controls_confirmation | deselect all → create disabled; select 2 → label Create 2 subtasks; saving disables repeated click |
| U34 | src/frontend/features/decompose-task/ui/clarification.test.tsx — answers_required | blank response blocks submit; valid values submit original questionId + run version |
| U35 | src/frontend/features/task-management/ui/task-form.test.tsx — form_validation_and_server_error | blank title shows field error; server error retains draft and permits retry |

## Integration: 10 сценаріїв

Each test owns an isolated temporary file DB, real migrations, and a close/cleanup hook. A suite may share fixtures, never developer data. Use explicit injected connections; never process-global production singleton. SQL failure injection is test-only.

| ID | Файл / test name | Вхід і ключові assertions |
|---|---|---|
| I01 | tests/integration/migrations.test.ts — migrations_are_repeatable | empty file → migrate twice → expected tables once; PRAGMA foreign_keys=1; close/reopen succeeds |
| I02 | tests/integration/tasks.repository.test.ts — persists_crud_after_reopen | create/edit via repository, close/reopen, same title/status; delete persists after next reopen |
| I03 | той самий — filter_sort_and_children | fixtures A–D + child; root list excludes child, detail includes child; priority desc B,A,D,C; todo only B,C; date asc D,A,B,C; reverse direction and ties verified. Task5 extension:101 unfinished roots → agent query returns100, total101 |
| I04 | tests/integration/subtask-batches.test.ts — atomic_batch_rollback | force failure after first child insert; `expect(children).toHaveLength(0)` and no creation_batches row; foreign-key-invalid insert rejected |
| I05 | tests/integration/tasks.http.test.ts — request_and_error_boundary | real Request malformed JSON→400, invalid enum→400, missing ID→404, unexpected repo error→500 safe body; no stack/provider key |
| I06 | той самий — real_crud_and_cascade | POST201, GET200, PATCH200, children POST201, parent DELETE204; children absent; invalid root/child parent operation rejected |
| I07 | tests/integration/openai.adapter.test.ts — sdk_tool_and_structured_output | official SDK + local HTTP fixture, no model mock; request contains tools/schema/instructions; tool call IDs and continuation retained; final parsed to neutral LlmTurn |
| I08 | той самий — provider_failure_is_explicit | local HTTP error/refusal/incomplete→mapped error; aborted request stops; no fake success; missing key accessor503; unrelated CRUD still succeeds |
| I09 | tests/integration/ai-workflows.test.ts — clarification_survives_restart | real services/repositories + scripted LlmPort; start→awaiting_input, close/reopen DB, resume with answers→proposal; tasks unchanged; run version CAS allows one concurrent claimant; expired running run→INTERRUPTED |
| I10 | tests/integration/subtask-batches.test.ts — replay_and_conflict | two connections submit same requestId concurrently; total children=3 and same IDs; different payload with same key→409; deleting parent then confirmation→404 |

## E2E: 5 сценаріїв

Playwright uses built Next.js app on loopback ports. Four scenarios use real OpenAI SDK pointed to a local protocol stub (controlled by test server, not by public UI). Fifth uses a second isolated app with OPENAI_API_KEY and OPENAI_MODEL unset. Browser → /api requests are never intercepted. Worker count=1 initially; reset only test-owned database before each scenario. Clean app server restarts needed for persistence assertions.

| ID | Файл / test name | Ключові assertions |
|---|---|---|
| E01 | tests/e2e/tasks.spec.ts — task_lifecycle | UI create/edit status+priority, reload, restart app against same test DB, task remains, delete with confirmation, `expect(row).toHaveCount(0)` |
| E02 | той самий — filter_sort_keyboard_mobile | seeded tasks; choose todo then priority desc → B,C; switch date; keyboard opens detail; at 375px `document.documentElement.scrollWidth <= innerWidth` and controls reachable |
| E03 | tests/e2e/ai.spec.ts — prioritization_is_grounded | Plan my day → valid recommendations with reasons; Done task not recommended; list unchanged; can open recommended task |
| E04 | той самий — clarification_preview_confirmation | unclear task→question→answer→proposal; before confirm children=0; cancel leaves0; regenerate/edit/select2→Create2→children2; retry same confirmed request doesn't duplicate |
| E05 | tests/e2e/ai-unavailable.spec.ts — no_key_keeps_crud_working | clean startup without AI key, create task succeeds; AI action shows configuration error, no fabricated result; edit/delete still work |

## Команди та coverage

Після реалізації: `npm run test:unit`, `npm run test:integration`, `npm run test:e2e`, `npm run test:coverage`. Unit тести co-located, integration/E2E у tests/. Vitest projects розділяють Node і jsdom. V8 coverage включає contracts, domain, application; орієнтир ≥80% statements/lines/functions і ≥75% branches. Generated migrations, config, framework wrappers, external SDK, fixtures, styles не додаються в denominator. Coverage — окремий показник від 70/20/10.

Команди наведено в README. Фактичну кількість тестів отримуємо зі звітів Vitest і Playwright.

## Ручні перевірки

Реальний LLM: обидва агенти, уточнення і failure; model ID/date/outcome записати без ключів. Visual review Focus Graphite на desktop і 375px: нормальні стани, empty, loading, error, modal, clarification, proposal. README author-only section і AGENT_LOG evidence перевіряє автор. Не фіксувати це як автоматично пройдені тести.

Джерела: [Google Testing Blog](https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html), [Vitest у Next.js](https://nextjs.org/docs/app/guides/testing/vitest), [Playwright у Next.js](https://nextjs.org/docs/app/guides/testing/playwright).
