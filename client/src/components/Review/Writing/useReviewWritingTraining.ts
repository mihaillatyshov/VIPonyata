import { useCallback, useRef, useState } from "react";

import { reviewKeys, saveReviewTrainingResults, type TReviewCatalog } from "api/review";

import { useQueryClient } from "@tanstack/react-query";

import { createReviewBlock, REVIEW_DRAWING_BLOCK_SIZE } from "../reviewBlocks";
import { mergeUpdatedWords, shuffleArray } from "../reviewTraining";
import type { ReviewTrainingHistoryEntry } from "../ReviewTrainingHistory";
import { getReviewWritingHistoryEntry, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";
import {
    REVIEW_WRITING_STORAGE_KEY,
    sanitizeWritingProgress,
    type ReviewWritingProgress,
} from "./reviewWritingStorage";

export function useReviewWritingTraining(
    catalog: TReviewCatalog,
    persistHistory: (entry: ReviewTrainingHistoryEntry) => void,
    mode: "drawing" | "listening" | "typing" = "drawing",
) {
    const storageKey = mode === "drawing" ? REVIEW_WRITING_STORAGE_KEY : `review_active_${mode}_v1`;
    const queryClient = useQueryClient();
    const recordedSessions = useRef(new Set<number>());
    const [memoryStateError, setMemoryStateError] = useState<string | null>(null);
    const [stored] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const session = raw ? sanitizeWritingProgress(JSON.parse(raw), catalog) : null;
            if (raw && !session) localStorage.removeItem(storageKey);
            return { session, error: false };
        } catch {
            return { session: null, error: true };
        }
    });
    const [savedSession, setSavedSession] = useState(stored.session);
    const [session, setSession] = useState<ReviewWritingProgress | null>(null);
    const [hasError, setHasError] = useState(stored.error);
    const persist = useCallback(
        (progress: ReviewWritingProgress) => {
            if (progress.finished && !recordedSessions.current.has(progress.startedAt)) {
                recordedSessions.current.add(progress.startedAt);
                persistHistory(getReviewWritingHistoryEntry(progress, catalog.topics));
            }
            try {
                if (progress.finished) localStorage.removeItem(storageKey);
                else localStorage.setItem(storageKey, JSON.stringify(progress));
                setHasError(false);
            } catch {
                setHasError(true);
            }
            setSavedSession(progress.finished ? null : progress);
            // Keep browser Back/Forward and revisiting the writing route on the latest snapshot.
            setSession((active) => (active === null ? null : progress));
        },
        [catalog.topics, persistHistory, storageKey],
    );
    const submitFirstAnswer = useCallback(
        async (answer: ReviewWritingAnswer) => {
            try {
                const json = await saveReviewTrainingResults(
                    [{ word_id: answer.wordId, result: answer.isCorrect ? "remember" : "forgot" }],
                    mode,
                );
                const updatedWord = json.words.find((word) => word.id === answer.wordId);
                if (!updatedWord) throw new Error("Missing updated review word");
                queryClient.setQueryData<TReviewCatalog>(reviewKeys.catalog(), (previous) =>
                    previous ? { ...previous, words: mergeUpdatedWords(previous.words, json.words) } : previous,
                );
                setMemoryStateError(null);
                return updatedWord.status;
            } catch (error) {
                setMemoryStateError("Не удалось обновить статус слова. Отправьте ответ ещё раз.");
                throw error;
            }
        },
        [queryClient, mode],
    );
    const start = (
        words: ReviewWritingWord[],
        topicIds: number[],
        listeningPrompt: ReviewWritingProgress["listeningPrompt"] = "audio",
    ) => {
        if (!words.length) return;
        setMemoryStateError(null);
        const shuffledWords = shuffleArray(words);
        const progress: ReviewWritingProgress = {
            mode,
            listeningPrompt: mode === "listening" ? listeningPrompt : undefined,
            words: shuffledWords,
            block: createReviewBlock(
                shuffledWords.map((word) => word.id),
                REVIEW_DRAWING_BLOCK_SIZE,
            ),
            blockComplete: false,
            topicIds,
            index: 0,
            answers: [],
            startedAt: Date.now(),
            elapsed: 0,
            finished: false,
        };
        persist(progress);
        setSession(progress);
    };
    const resume = (finish = false) => {
        if (!savedSession) return;
        const progress = { ...savedSession, finished: finish };
        if (finish) persist(progress);
        setSession(progress);
    };
    return {
        session,
        savedSession,
        hasError,
        memoryStateError,
        submitFirstAnswer,
        start,
        resume,
        persist,
        close: () => setSession(null),
    };
}
