import type { TReviewCatalog } from "api/review";
import type { HandwritingDraft } from "components/Handwriting/HandwritingAnswer";
import type { WritingExerciseSnapshot } from "components/Quizlet/WritingExercise";

import {
    answerReviewBlock,
    createReviewBlock,
    nextReviewBlock,
    REVIEW_DRAWING_BLOCK_SIZE,
    sanitizeReviewBlock,
    type ReviewBlock,
} from "../reviewBlocks";
import type { ReviewListeningPrompt } from "../reviewSetupReducer";
import { getSelectedReviewWritingWords, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";

export const REVIEW_WRITING_STORAGE_KEY = "review_active_writing_v1";

export interface ReviewWritingProgress {
    mode?: "drawing" | "listening" | "typing";
    listeningPrompt?: ReviewListeningPrompt;
    words: ReviewWritingWord[];
    topicIds: number[];
    index: number;
    answers: ReviewWritingAnswer[];
    startedAt: number;
    elapsed: number;
    finished: boolean;
    block?: ReviewBlock;
    blockComplete?: boolean;
    exercise?: WritingExerciseSnapshot;
    draft?: { wordId: number; correction: boolean; drawing: HandwritingDraft };
    keyboardDraft?: { wordId: number; correction: boolean; slots: string[]; active: number };
}

export function sanitizeWritingProgress(value: unknown, catalog: TReviewCatalog): ReviewWritingProgress | null {
    if (!value || typeof value !== "object") throw new Error("Invalid writing session");
    const saved = value as ReviewWritingProgress;
    if (
        (saved.mode !== undefined &&
            saved.mode !== "drawing" &&
            saved.mode !== "listening" &&
            saved.mode !== "typing") ||
        (saved.listeningPrompt !== undefined &&
            saved.listeningPrompt !== "audio" &&
            saved.listeningPrompt !== "translation") ||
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
                typeof answer.isCorrect === "boolean" &&
                (answer.destinationStatus === undefined ||
                    ["shaky", "passive", "active"].includes(answer.destinationStatus)),
        )
    ) {
        throw new Error("Invalid writing session");
    }
    if (saved.finished) return null;
    const available = new Map(
        getSelectedReviewWritingWords(
            catalog,
            catalog.topics.map((topic) => topic.id),
        )
            .filter((word) => saved.mode !== "listening" || word.language === "ko")
            .map((word) => [word.id, word]),
    );
    const words = saved.words.flatMap((word) => (available.has(word.id) ? [available.get(word.id)!] : []));
    if (!words.length || new Set(words.map((word) => word.id)).size !== words.length) return null;
    let index = Math.min(
        saved.words.slice(0, saved.index).filter((word) => available.has(word.id)).length,
        words.length - 1,
    );
    const ids = new Set(words.map((word) => word.id));
    const answers = saved.answers.filter((answer) => ids.has(answer.wordId));
    let block: ReviewBlock;
    if (saved.block) {
        block = sanitizeReviewBlock(saved.block, ids, REVIEW_DRAWING_BLOCK_SIZE);
        if (
            saved.index >= saved.block.wordIds.length ||
            (saved.blockComplete !== undefined && typeof saved.blockComplete !== "boolean") ||
            (saved.blockComplete && block.answers.length !== block.wordIds.length)
        )
            throw new Error("Invalid writing block");
        index = Math.min(
            saved.block.wordIds.slice(0, saved.index).filter((id) => ids.has(id)).length,
            Math.max(0, block.wordIds.length - 1),
        );
        if (!block.wordIds.length) {
            block = nextReviewBlock(block, REVIEW_DRAWING_BLOCK_SIZE, saved.elapsed);
            index = 0;
            if (!block.wordIds.length) return null;
        }
    } else {
        block = createReviewBlock(
            words.slice(index).map((word) => word.id),
            REVIEW_DRAWING_BLOCK_SIZE,
            1,
            saved.elapsed,
        );
        // Old sessions may have errors in words already passed. Carry them into later blocks.
        const earlierErrors = answers.filter((answer) => !answer.isCorrect && !block.wordIds.includes(answer.wordId));
        block.remainingWordIds = [
            ...new Set([...earlierErrors.map((answer) => answer.wordId), ...block.remainingWordIds]),
        ];
        const currentAnswer = answers.find((answer) => answer.wordId === block.wordIds[0]);
        if (currentAnswer)
            block = answerReviewBlock(
                block,
                currentAnswer.wordId,
                currentAnswer.isCorrect ? "remember" : "forgot",
                currentAnswer.answer,
            );
        index = 0;
    }
    const currentWord = words.find((word) => word.id === block.wordIds[index])!;
    const oldCurrentId = saved.block ? saved.block.wordIds[saved.index] : saved.words[saved.index].id;
    const sameWord =
        currentWord.id === oldCurrentId &&
        currentWord.word_jp === saved.words.find((word) => word.id === oldCurrentId)?.word_jp;
    const topicIds = catalog.words.filter((word) => ids.has(word.id)).map((word) => word.topic_id);
    let exercise = sameWord ? saved.exercise : undefined;
    if (exercise) {
        const feedback = exercise.feedback;
        if (
            typeof exercise.answer !== "string" ||
            typeof exercise.correctionAccepted !== "boolean" ||
            (exercise.lastAnsweredId !== null && exercise.lastAnsweredId !== currentWord.id) ||
            (feedback !== null &&
                (!feedback ||
                    feedback.word?.id !== currentWord.id ||
                    typeof feedback.answer !== "string" ||
                    typeof feedback.word_jp !== "string" ||
                    (feedback.char_jp !== null && typeof feedback.char_jp !== "string") ||
                    typeof feedback.is_correct !== "boolean" ||
                    typeof feedback.isLastWord !== "boolean"))
        ) {
            exercise = undefined;
        } else if (feedback) {
            exercise = { ...exercise, feedback: { ...feedback, isLastWord: index === block.wordIds.length - 1 } };
        }
    }
    if (!exercise?.feedback) {
        const blockAnswer = block.answers.find((answer) => answer.wordId === currentWord.id);
        const answer = blockAnswer
            ? {
                  answer:
                      blockAnswer.answer ?? answers.find((answer) => answer.wordId === currentWord.id)?.answer ?? "",
                  isCorrect: blockAnswer.result === "remember",
              }
            : undefined;
        if (answer)
            exercise = {
                answer: "",
                lastAnsweredId: currentWord.id,
                correctionAccepted: false,
                feedback: {
                    word: { id: currentWord.id, ru: currentWord.ru, is_correct: answer.isCorrect },
                    answer: answer.answer,
                    word_jp: currentWord.word_jp,
                    char_jp: null,
                    is_correct: answer.isCorrect,
                    isLastWord: index === block.wordIds.length - 1,
                },
            };
    }
    let draft = sameWord ? saved.draft : undefined;
    if (draft) {
        const drawing = draft.drawing;
        if (
            draft.wordId !== currentWord.id ||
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
    return {
        ...saved,
        keyboardDraft:
            sameWord &&
            saved.keyboardDraft?.wordId === currentWord.id &&
            typeof saved.keyboardDraft.correction === "boolean" &&
            Array.isArray(saved.keyboardDraft.slots) &&
            saved.keyboardDraft.slots.length > 0 &&
            saved.keyboardDraft.slots.length <= 500 &&
            saved.keyboardDraft.slots.every((slot) => typeof slot === "string") &&
            Number.isInteger(saved.keyboardDraft.active) &&
            saved.keyboardDraft.active >= 0 &&
            saved.keyboardDraft.active < saved.keyboardDraft.slots.length
                ? saved.keyboardDraft
                : undefined,
        words,
        index,
        answers,
        block,
        blockComplete: saved.blockComplete && block.number === saved.block?.number,
        topicIds: [...new Set(topicIds)],
        exercise,
        draft,
    };
}
