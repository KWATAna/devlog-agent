import { z } from 'zod';
import { taskCode } from './task-code';
import { TaskIdSchema } from './tasks';

const taskReference = z.strictObject({id:TaskIdSchema,title:z.string().min(1)});
export const StatusSnapshotSchema = z.strictObject({
  done:z.array(taskReference).max(3),
  inProgress:z.array(taskReference).max(3),
});
export const StatusSectionsSchema = StatusSnapshotSchema.extend({next:z.array(taskReference).max(3)});

export type StatusTask = z.infer<typeof taskReference>;
export type StatusSnapshot = z.infer<typeof StatusSnapshotSchema>;
export type StatusSections = z.infer<typeof StatusSectionsSchema>;

export const statusLabels = [
  {key:'done',label:'Done',empty:'No completed tasks recorded.'},
  {key:'inProgress',label:'In Progress',empty:'No tasks in progress.'},
  {key:'next',label:'Next',empty:'No remaining next steps in today’s saved plan.'},
] as const;

export function statusTaskLabel({id,title}: StatusTask) {
  return taskCode(id)+' — '+title;
}

export function formatStatusUpdate(sections: StatusSections, taskUrl?: (id:string) => string) {
  return statusLabels.map(({key,label,empty}) => {
    const lines = sections[key].map(task => '• '+statusTaskLabel(task)+(taskUrl ? '\n  '+taskUrl(task.id) : ''));
    return label+'\n'+(lines.length ? lines.join('\n') : empty);
  }).join('\n\n');
}
