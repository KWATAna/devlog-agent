import 'server-only';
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
