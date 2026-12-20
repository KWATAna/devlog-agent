import { randomUUID } from 'node:crypto';
import { openDatabase } from '@/server/database/connection';
import { createTaskRepository } from '@/server/modules/tasks/infrastructure/drizzle-task.repository';
import { REQUEST_ID, TASK_A, drafts, task } from './fixtures';

const database = openDatabase(process.argv[2]);
const repository = createTaskRepository(database);
process.once('message',async () => {
  process.send?.({event:'attempting'});
  try {
    const result = await repository.createSubtasksOnce({
      parentId:TASK_A.id,requestId:REQUEST_ID,payloadHash:'a',
      children:drafts.map(draft => task({...draft,id:randomUUID(),parentId:TASK_A.id,status:'todo'})),
    });
    process.send?.({event:'result',result});
  } catch (error) {
    process.send?.({event:'error',message:String(error)});
  } finally {
    database.close();
    process.disconnect?.();
  }
});
process.send?.({event:'ready'});
