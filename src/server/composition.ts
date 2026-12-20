import 'server-only';
import { createNotesWorkflow } from './modules/ai/application/workflows/notes/workflow';
import { createNotesRepository } from './modules/ai/infrastructure/drizzle-notes.repository';
import { importGoogleDoc } from './modules/ai/infrastructure/google-doc-notes';
import { getAiConfig, getSlackConfig, getSlackScheduleTime } from './config/env';
import { createSlackDelivery } from './modules/ai/application/workflows/status-update/slack-delivery';
import { createSlackWebhook } from './modules/ai/infrastructure/slack-webhook';
import { createSlackDeliveryRepository } from './modules/ai/infrastructure/drizzle-slack-delivery.repository';
import { createSlackHandlers } from './http/slack.handlers';
import { createAiHandlers } from './http/ai.handlers';
import { writeAgentTrace } from './modules/ai/application/agent-trace';
import { createAiService } from './modules/ai/application/ai.service';
import { createRunRepository } from './modules/ai/infrastructure/drizzle-run.repository';
import { createOpenAiAdapter } from './modules/ai/infrastructure/openai.adapter';
import { systemClock, uuidGenerator } from './core/runtime';
import { openDatabase } from './database/connection';
import { resolveDatabasePath } from './database/database-path';
import { createTasksService } from './modules/tasks/application/tasks.service';
import { createTaskRepository } from './modules/tasks/infrastructure/drizzle-task.repository';
import { createTasksHandlers } from './http/tasks.handlers';

// Keep the connection across dev reloads. Rebuild services when their modules change.
const shared = globalThis as typeof globalThis & {devlogCore?: {database:ReturnType<typeof openDatabase>}};

function makeCoreServices() {
  const database = shared.devlogCore?.database ?? openDatabase(resolveDatabasePath());
  shared.devlogCore = {database};
  const tasks = createTasksService({repository:createTaskRepository(database),clock:systemClock,idGenerator:uuidGenerator});
  return {database,tasks,taskHandlers:createTasksHandlers(tasks)};
}
let coreServices: ReturnType<typeof makeCoreServices> | undefined;

export function getCoreServices() {
  return coreServices ??= makeCoreServices();
}

const makeLlm = () => createOpenAiAdapter(getAiConfig());

function makeAiService() {
  const {tasks,database} = getCoreServices();
  return createAiService({
    tasks,runs:createRunRepository(database),clock:systemClock,idGenerator:uuidGenerator,
    llmFactory:makeLlm,writeTrace:writeAgentTrace,
  });
}

const makeAiHandlers = () => createAiHandlers(makeAiService());

let aiHandlers: ReturnType<typeof makeAiHandlers> | undefined;
export function getAiHandlers() {
  return aiHandlers ??= makeAiHandlers();
}


export function getSlackHandlers() {
  const config = getSlackConfig();
  if (!config) return createSlackHandlers(null);
  const service = createSlackDelivery({
    ai:makeAiService(),deliveries:createSlackDeliveryRepository(getCoreServices().database),
    clock:systemClock,idGenerator:uuidGenerator,send:createSlackWebhook(config),channelLabel:config.channelLabel,scheduleTime:getSlackScheduleTime(),
  });
  return createSlackHandlers({service,channelLabel:config.channelLabel,publicOrigin:new URL(config.publicUrl).origin});
}

export function getNotesService() {
  const {database,tasks} = getCoreServices();
  return createNotesWorkflow({
    tasks,repository:createNotesRepository(database),llmFactory:makeLlm,writeTrace:writeAgentTrace,importSource:importGoogleDoc,
  });
}
