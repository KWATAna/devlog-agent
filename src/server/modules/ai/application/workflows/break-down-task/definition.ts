import { z } from 'zod';
import { CONTEXT_LIMIT, snapshot, summary, taskPolicy, tool, type TaskContext } from '../shared/task-tools';

export const decomposeInstructions = `${taskPolicy}
Call getTask and getSubtasks with the selected task ID before every result, including after the user answers. If essential details are missing, ask one to three specific questions. Otherwise propose three to seven distinct, actionable subtasks with title, description and priority. Avoid duplicates of existing subtasks. Use the user's answers to resolve ambiguities. Do not claim any task has been created.`;

const clarification = z.strictObject({
  type:z.literal('needs_clarification'),
  questions:z.array(z.strictObject({text:z.string().trim().min(1).max(500)})).min(1).max(3),
});
const proposal = z.strictObject({
  type:z.literal('proposal'),
  subtasks:z.array(z.strictObject({
    title:z.string().trim().min(1).max(160),
    description:z.string().trim().max(10000),
    priority:z.enum(['low','medium','high']),
  })).min(3).max(7),
});
export const decompositionOutput = z.strictObject({result:z.union([clarification,proposal])});

const taskIdArgs = z.strictObject({taskId:z.uuid()});

export function decompositionTools(tasks: Pick<TaskContext,'find'|'listChildrenForAgent'>, parentId: string) {
  return [
    tool('getTask','Read the selected task and its full description.',taskIdArgs,async ({taskId}) =>
      taskId === parentId ? snapshot(await tasks.find(taskId),true) : {error:'OUTSIDE_TASK_SCOPE'}),
    tool('getSubtasks','Read existing child summaries for the selected task.',taskIdArgs,async ({taskId}) => {
      if (taskId !== parentId) return {error:'OUTSIDE_TASK_SCOPE'};
      const {tasks:rows,total} = await tasks.listChildrenForAgent(taskId,CONTEXT_LIMIT);
      return summary(rows.map(task => snapshot(task)),total);
    }),
  ];
}
