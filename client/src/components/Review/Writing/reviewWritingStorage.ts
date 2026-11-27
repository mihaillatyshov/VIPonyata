import type { TReviewCatalog } from "api/review";
import type { HandwritingDraft } from "components/Handwriting/HandwritingAnswer";
import type { WritingExerciseSnapshot } from "components/Quizlet/WritingExercise";

import { getSelectedReviewWritingWords, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";

export const REVIEW_WRITING_STORAGE_KEY = "review_active_writing_v1";

export interface ReviewWritingProgress {
    words: ReviewWritingWord[];
    topicIds: number[];
    index: number;
    answers: ReviewWritingAnswer[];
    startedAt: number;
    elapsed: number;
    finished: boolean;
    exercise?: WritingExerciseSnapshot;
    draft?: { wordId: number; correction: boolean; drawing: HandwritingDraft };
}

export function sanitizeWritingProgress(value: unknown, catalog: TReviewCatalog): ReviewWritingProgress | null {
    if (!value || typeof value !== "object") throw new Error("Invalid writing session");
    const saved = value as ReviewWritingProgress;
    if (
        !Array.isArray(saved.words) ||
        !saved.words.every((word) => word && Number.isInteger(word.id)) ||
        !Number.isInteger(saved.index) ||
        saved.index < 0 ||
        saved.index >= saved.words.length ||
        !Number.isFinite(saved.startedAt) ||
        !Number.isFinite(saved.elapsed) ||
        saved.elapsed < 0 ||
        typeof saved.finished !== "boolean" ||
        !Array.isArray(saved.answers) ||
        !saved.answers.every(
            (answer) =>
                answer &&
                Number.isInteger(answer.wordId) &&
                typeof answer.answer === "string" &&
                typeof answer.isCorrect === "boolean",
        )
    ) {
        throw new Error("Invalid writing session");
    }
    if (saved.finished) return null;
    const available = new Map(
        getSelectedReviewWritingWords(
            catalog,
            catalog.topics.map((topic) => topic.id),
        ).map((word) => [word.id, word]),
    );
    const words = saved.words.flatMap((word) => (available.has(word.id) ? [available.get(word.id)!] : []));
    if (!words.length || new Set(words.map((word) => word.id)).size !== words.length) return null;
    const index = Math.min(
        saved.words.slice(0, saved.index).filter((word) => available.has(word.id)).length,
        words.length - 1,
    );
    const sameWord =
        words[index].id === saved.words[saved.index].id && words[index].word_jp === saved.words[saved.index].word_jp;
    const ids = new Set(words.map((word) => word.id));
    const answers = saved.answers.filter((answer) => ids.has(answer.wordId));
    const topicIds = catalog.words.filter((word) => ids.has(word.id)).map((word) => word.topic_id);
    let exercise = sameWord ? saved.exercise : undefined;
    if (exercise) {
        const feedback = exercise.feedback;
        if (
            typeof exercise.answer !== "string" ||
            typeof exercise.correctionAccepted !== "boolean" ||
            (exercise.lastAnsweredId !== null && exercise.lastAnsweredId !== words[index].id) ||
            (feedback !== null &&
                (!feedback ||
                    feedback.word?.id !== words[index].id ||
                    typeof feedback.answer !== "string" ||
                    typeof feedback.word_jp !== "string" ||
                    (feedback.char_jp !== null && typeof feedback.char_jp !== "string") ||
                    typeof feedback.is_correct !== "boolean" ||
                    typeof feedback.isLastWord !== "boolean"))
        ) {
            exercise = undefined;
        } else if (feedback) {
            exercise = { ...exercise, feedback: { ...feedback, isLastWord: index === words.length - 1 } };
        }
    }
    if (!exercise?.feedback) {
        const answer = answers.find((answer) => answer.wordId === words[index].id);
        if (answer)
            exercise = {
                answer: "",
                lastAnsweredId: words[index].id,
                correctionAccepted: false,
                feedback: {
                    word: { id: words[index].id, ru: words[index].ru, is_correct: answer.isCorrect },
                    answer: answer.answer,
                    word_jp: words[index].word_jp,
                    char_jp: null,
                    is_correct: answer.isCorrect,
                    isLastWord: index === words.length - 1,
                },
            };
    }
    let draft = sameWord ? saved.draft : undefined;
    if (draft) {
        const drawing = draft.drawing;
        if (
            draft.wordId !== words[index].id ||
            typeof draft.correction !== "boolean" ||
            !drawing ||
            !Array.isArray(drawing.slots) ||
            !drawing.slots.length ||
            drawing.slots.length > 500 ||
            !Number.isInteger(drawing.active) ||
            drawing.active < 0 ||
            drawing.active >= drawing.slots.length ||
            !drawing.slots.every(
                (slot) =>
                    slot &&
                    typeof slot.text === "string" &&
                    typeof slot.locked === "boolean" &&
                    Number.isFinite(slot.revision) &&
                    Array.isArray(slot.strokes) &&
                    slot.strokes.every(
                        (stroke) =>
                            Array.isArray(stroke) &&
                            stroke.length > 0 &&
                            stroke.every(
                                (point) =>
                                    point &&
                                    Number.isFinite(point.x) &&
                                    Number.isFinite(point.y) &&
                                    point.x >= 0 &&
                                    point.x <= 300 &&
                                    point.y >= 0 &&
                                    point.y <= 300,
                            ),
                    ),
            )
        ) {
            draft = undefined;
        }
    }
    return { ...saved, words, index, answers, topicIds: [...new Set(topicIds)], exercise, draft };
}
