import { TAssessmentDictation, TAssessmentItemBase, TAssessmentTaskName } from "models/Activity/Items/TAssessmentItems";

export function isDictationAnswerInProgress(task: TAssessmentItemBase): boolean {
    if (task.name !== TAssessmentTaskName.DICTATION) return false;
    const { segments, drafts, results } = task as TAssessmentDictation;
    const segment = segments.find((item) => !results?.[item.id]);
    return Boolean(segment && drafts?.[segment.id]?.trim());
}
