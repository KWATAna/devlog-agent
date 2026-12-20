import { z } from 'zod';
import { snapshot, taskPolicy, tool, type TaskContext } from '../shared/task-tools';

export const statusInstructions = `${taskPolicy}
Call readStatusContext before selecting tasks for a team status update.
Select up to three distinct task IDs per section. Prefer recent and meaningful changes. Use at least one ID if the section has data. Match the source section exactly.
Done is a current status, not a completion timestamp. Return only the selected IDs. The application will use exact titles and append today's saved plan.`;

const statusTaskIds = z.array(z.uuid()).max(3);
export const statusOutput = z.strictObject({result:z.strictObject({
  done:statusTaskIds,inProgress:statusTaskIds,
})});

export function statusTools(tasks: Pick<TaskContext,'listRecentByStatus'>) {
  return [tool('readStatusContext','Read recently updated done and in-progress tasks.',
    z.strictObject({}),async () => {
      const [done,inProgress] = await Promise.all([
        tasks.listRecentByStatus('done',12),tasks.listRecentByStatus('in-progress',12),
      ]);
      return {done:done.map(task => snapshot(task)),inProgress:inProgress.map(task => snapshot(task))};
    })];
}
