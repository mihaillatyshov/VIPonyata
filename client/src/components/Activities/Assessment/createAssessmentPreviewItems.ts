import {
    TAssessmentTaskName,
    TStudentAssessmentItems,
    TTeacherAssessmentItems,
} from "models/Activity/Items/TAssessmentItems";

const shuffled = <T>(values: T[]): T[] => {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
};

/** Prepare an isolated trial with the same initial answers and shuffling as a student attempt. */
export const createAssessmentPreviewItems = (tasks: TTeacherAssessmentItems): TStudentAssessmentItems =>
    structuredClone(tasks).map((task) => {
        switch (task.name) {
            case TAssessmentTaskName.TEST_SINGLE:
                return { ...task, options: shuffled(task.options), answer: null };
            case TAssessmentTaskName.TEST_MULTI:
                return { ...task, options: shuffled(task.options), answers: [] };
            case TAssessmentTaskName.FIND_PAIR:
                return {
                    ...task,
                    first: shuffled(task.meta_first),
                    second: shuffled(task.meta_second),
                    pars_created: 0,
                };
            case TAssessmentTaskName.CREATE_SENTENCE:
            case TAssessmentTaskName.SENTENCE_ORDER:
                return { ...task, parts: shuffled(task.meta_parts) };
            case TAssessmentTaskName.FILL_SPACES_EXISTS:
                return {
                    ...task,
                    answers: task.meta_answers.map(() => null),
                    inputs: shuffled([...task.meta_answers, ...(task.meta_extra_words ?? [])]),
                };
            case TAssessmentTaskName.FILL_SPACES_BY_HAND:
                return { ...task, answers: task.meta_answers.map(() => "") };
            case TAssessmentTaskName.CLASSIFICATION:
                return {
                    ...task,
                    inputs: shuffled(task.meta_answers.flat().filter((answer) => answer.trim() !== "")),
                    answers: task.titles.map(() => []),
                };
            case TAssessmentTaskName.DICTATION:
                return { ...task, drafts: {}, results: {} };
            case TAssessmentTaskName.OPEN_QUESTION:
                return { ...task, answer: "" };
            default:
                return task;
        }
    });
