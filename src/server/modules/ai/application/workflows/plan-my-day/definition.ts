import { z } from 'zod';
import { CONTEXT_LIMIT, snapshot, summary, taskPolicy, tool, type TaskContext } from '../shared/task-tools';

export const prioritizeInstructions = `${taskPolicy}
Call listTasks before recommending work. Recommend at most three distinct tasks from the returned list, ordered by what to do first. Consider priority, age and existing progress. Return an empty list if there is no useful work. Explain the recommendation briefly using available facts. Do not invent deadlines or recommend completed tasks.`;

const recommendation = z.strictObject({
  taskId:z.uuid(),reason:z.string().trim().min(1).max(1000),
});
export const prioritizationOutput = z.strictObject({result:z.array(recommendation).max(3)});

export function prioritizationTools(tasks: Pick<TaskContext,'listUnfinishedForAgent'>, now: Date) {
  return [tool('listTasks','List up to 100 unfinished root tasks in priority order.',z.strictObject({}),async () => {
    const {tasks:rows,total} = await tasks.listUnfinishedForAgent(CONTEXT_LIMIT);
    return summary(rows.map(task => ({
      ...snapshot(task),
      ageDays: Math.max(0,Math.floor((now.getTime()-task.createdAt.getTime()) / 86_400_000)),
    })),total);
  })];
}
