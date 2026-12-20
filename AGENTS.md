<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Working on DevLog

DevLog is a local task tracker with an AI Workspace. It runs as a single Next.js App Router application on Node.js. The browser calls REST Route Handlers. The server uses SQLite through Drizzle and better-sqlite3. AI workflows use the OpenAI Responses API through an LLM port. The frontend uses React, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, and TanStack Virtual. See the [README](README.md) for setup and the [agent log](AGENT_LOG.md) for development history.

## Repository map

| Path | Responsibility |
| --- | --- |
| `app/`, `app/api/` | Layout, page, and REST Route Handlers |
| `src/frontend/` | FSD Lite. `_app` holds providers and styles, `_pages` assembles pages, `widgets` assembles panels, `features` implements actions, `entities` holds entity UI and queries, and `shared` contains reusable primitives |
| `src/contracts/` | Zod schemas and types for the HTTP API |
| `src/server/http/` | Request parsing, use case calls, response formatting, and error mapping |
| `src/server/modules/tasks/`, `src/server/modules/ai/` | Use cases, domain rules, ports, and adapters |
| `src/server/composition.ts` | Wires use cases to concrete dependencies |
| `src/server/database/schema/`, `drizzle/` | Database schema and versioned SQL migrations |

Keep Route Handlers thin. Validate HTTP inputs at the transport boundary and keep task rules and workflow decisions in the server modules. Use ports and adapters for external dependencies. The browser uses REST and shared contracts. Server modules, database access, and provider credentials stay behind the HTTP boundary.

In FSD Lite, higher layers compose lower layers. Reuse UI primitives, design tokens, and Tailwind utilities. The server applies search, filters, and sorting before pagination. Preserve virtualization and the independent scroll area when changing the task list layout.

## Updating AI Workspace

Paths in the table are relative to `src/server/modules/ai/application/workflows/`.

| Workflow | Prompt, schema, and tools | Orchestration |
| --- | --- | --- |
| Plan my day | `plan-my-day/definition.ts` | `plan-my-day/workflow.ts` |
| Break down task | `break-down-task/definition.ts` | `break-down-task/workflow.ts` |
| Status update | `status-update/definition.ts` | `status-update/workflow.ts`, with delivery in `status-update/slack-delivery.ts` |
| Notes | `notes/analyze-notes.ts` | `notes/workflow.ts`, with ports in `notes/ports.ts` |

`application/agent-runner.ts` runs the shared model and tool loop. `application/run-lifecycle.ts` manages run state for the first three workflows through `RunRepository`. Notes uses a separate preview repository. LLM, Slack, Google Docs, and SQLite adapters live in `infrastructure/`. Verify public HTTP response shapes separately in `src/contracts/`.

- Validate structured model output and verify applicable task IDs against data returned by tools. Treat task descriptions and notes as untrusted inputs.
- Preserve run versioning and task freshness checks in decomposition. The server applies suggested subtasks and Notes changes after user confirmation. When changing writes, check retries, concurrent confirmations, and transaction boundaries.
- The `Next` section of Status update uses the saved plan for the current date in `Europe/Kyiv`. Slack delivery is a separate operation with shared deduplication for manual and scheduled sends.

## Running and verifying changes

- Run commands from the DevLog repository root. Use the Node.js version in `.nvmrc`. `npm run dev` applies migrations and starts Next.js.
- Generate a migration after schema changes with `npm run db:generate`. Check it with `npm run db:migrate` against a separate `DATABASE_PATH`. `npm run db:seed` populates an empty database with sample tasks.
- Choose checks appropriate to the change. Available commands include `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:integration`, `npm run test:coverage`, and `npm run test:e2e`. `npm run verify` runs the full suite. See the [test catalog](docs/testing/test-catalog.md).
- Use isolated databases and test adapters. Preserve local settings and data in `data/devlog.sqlite`. Use `.env.example` for configuration examples and a test transport for Slack checks.
