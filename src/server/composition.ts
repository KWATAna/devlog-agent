import 'server-only';
import { getAiConfig } from './config/env';
import { createAiHandlers } from './http/ai.handlers';
import { createAiService } from './modules/ai/application/ai.service';
import { createRunRepository } from './modules/ai/infrastructure/drizzle-run.repository';
import { createOpenAiAdapter } from './modules/ai/infrastructure/openai.adapter';
import { systemClock, uuidGenerator } from './core/runtime';
import { openDatabase } from './database/connection';
import { resolveDatabasePath } from './database/database-path';
import { createTasksService } from './modules/tasks/application/tasks.service';
import { createTaskRepository } from './modules/tasks/infrastructure/drizzle-task.repository';
import { createTasksHandlers } from './http/tasks.handlers';

function makeCoreServices() {
  const database = openDatabase(resolveDatabasePath());
  const tasks = createTasksService({repository:createTaskRepository(database),clock:systemClock,idGenerator:uuidGenerator});
  return {database,tasks,taskHandlers:createTasksHandlers(tasks)};
}
const shared = globalThis as typeof globalThis & {devlogCore?: ReturnType<typeof makeCoreServices>};

export function getCoreServices() {
  return shared.devlogCore ??= makeCoreServices();
}

function makeAiHandlers() {
  const {tasks,database} = getCoreServices();
  return createAiHandlers(createAiService({
    tasks,runs:createRunRepository(database),clock:systemClock,idGenerator:uuidGenerator,
    llmFactory:() => createOpenAiAdapter(getAiConfig()),
  }));
}

const sharedAi = globalThis as typeof globalThis & {devlogAi?: ReturnType<typeof makeAiHandlers>};
export function getAiHandlers() {
  return sharedAi.devlogAi ??= makeAiHandlers();
}
