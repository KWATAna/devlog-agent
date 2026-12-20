import type { Clock, IdGenerator } from '@/server/core/runtime';
import type { LlmPort } from './ports/llm.port';
import type { RunRepository } from './ports/run-repository.port';
import { createRunLifecycle } from './run-lifecycle';
import { createBreakDownTask } from './workflows/break-down-task/workflow';
import { createPlanMyDay } from './workflows/plan-my-day/workflow';
import type { TaskContext } from './workflows/shared/task-tools';
import { createStatusUpdate } from './workflows/status-update/workflow';

export function createAiService({tasks,runs,llmFactory,clock,idGenerator}: {
  tasks: TaskContext;
  runs: RunRepository;
  llmFactory: () => LlmPort;
  clock: Clock;
  idGenerator: IdGenerator;
}) {
  const lifecycle = createRunLifecycle({runs,clock,idGenerator});
  return {
    ...createPlanMyDay({tasks,runs,clock,llmFactory,lifecycle}),
    ...createBreakDownTask({tasks,llmFactory,lifecycle,idGenerator}),
    ...createStatusUpdate({tasks,runs,clock,llmFactory,lifecycle}),
    getRun:lifecycle.getRun,
  };
}

export type AiService = ReturnType<typeof createAiService>;
