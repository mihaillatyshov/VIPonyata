import { useCallback, useState } from "react";

import type { TReviewCatalog } from "api/review";

import { createReviewBlock, REVIEW_DRAWING_BLOCK_SIZE } from "../reviewBlocks";
import { shuffleArray } from "../reviewTraining";
import type { ReviewWritingWord } from "./reviewWritingModel";
import {
    REVIEW_WRITING_STORAGE_KEY,
    sanitizeWritingProgress,
    type ReviewWritingProgress,
} from "./reviewWritingStorage";

export function useReviewWritingTraining(catalog: TReviewCatalog) {
    const [stored] = useState(() => {
        try {
            const raw = localStorage.getItem(REVIEW_WRITING_STORAGE_KEY);
            const session = raw ? sanitizeWritingProgress(JSON.parse(raw), catalog) : null;
            if (raw && !session) localStorage.removeItem(REVIEW_WRITING_STORAGE_KEY);
            return { session, error: false };
        } catch {
            return { session: null, error: true };
        }
    });
    const [savedSession, setSavedSession] = useState(stored.session);
    const [session, setSession] = useState<ReviewWritingProgress | null>(null);
    const [hasError, setHasError] = useState(stored.error);
    const persist = useCallback((progress: ReviewWritingProgress) => {
        try {
            if (progress.finished) localStorage.removeItem(REVIEW_WRITING_STORAGE_KEY);
            else localStorage.setItem(REVIEW_WRITING_STORAGE_KEY, JSON.stringify(progress));
            setHasError(false);
        } catch {
            setHasError(true);
        }
        setSavedSession(progress.finished ? null : progress);
        // Keep browser Back/Forward and revisiting the writing route on the latest snapshot.
        setSession((active) => (active === null ? null : progress));
    }, []);
    const start = (words: ReviewWritingWord[], topicIds: number[]) => {
        if (!words.length) return;
        const shuffledWords = shuffleArray(words);
        const progress: ReviewWritingProgress = {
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
    return { session, savedSession, hasError, start, resume, persist, close: () => setSession(null) };
}
