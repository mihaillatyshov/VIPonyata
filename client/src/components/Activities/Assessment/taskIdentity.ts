import { uuid } from "libs/uuid";
import { TAssessmentItemBase } from "models/Activity/Items/TAssessmentItems";

export const withTaskIdentity = <T extends TAssessmentItemBase>(task: T): T => ({
    ...task,
    meta_task_id: task.meta_task_id ?? uuid(),
});

export const copyTaskWithNewIdentity = <T extends TAssessmentItemBase>(task: T): T => ({
    ...JSON.parse(JSON.stringify(task)),
    meta_task_id: uuid(),
});

export const updateTaskWithIdentity = <T extends TAssessmentItemBase>(previous: T, updated: T): T => ({
    ...updated,
    meta_task_id: previous.meta_task_id ?? updated.meta_task_id ?? uuid(),
});
