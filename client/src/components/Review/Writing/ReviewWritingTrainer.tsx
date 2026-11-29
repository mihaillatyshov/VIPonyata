import { useState } from "react";

import type { TReviewWordStatus } from "models/TReview";

import { createReviewBlock, REVIEW_DRAWING_BLOCK_SIZE } from "../reviewBlocks";
import { shuffleArray } from "../reviewTraining";
import type { ReviewWritingAnswer, ReviewWritingWord } from "./reviewWritingModel";
import ReviewWritingSession from "./ReviewWritingSession";
import type { ReviewWritingProgress } from "./reviewWritingStorage";

import "components/Quizlet/WritingExercise.css";
import "./ReviewWriting.css";

export default function ReviewWritingTrainer({
    initialProgress,
    onProgress,
    onFirstAnswer,
    onBack,
}: {
    initialProgress: ReviewWritingProgress;
    onProgress: (progress: ReviewWritingProgress) => void;
    onFirstAnswer: (answer: ReviewWritingAnswer) => Promise<TReviewWordStatus>;
    onBack: () => void;
}) {
    const [progress, setProgress] = useState(initialProgress);
    const [run, setRun] = useState(0);
    const start = (items: ReviewWritingWord[]) => {
        const words = shuffleArray(items);
        const next = {
            ...initialProgress,
            words,
            block: createReviewBlock(
                words.map((word) => word.id),
                REVIEW_DRAWING_BLOCK_SIZE,
            ),
            blockComplete: false,
            index: 0,
            answers: [],
            startedAt: Date.now(),
            elapsed: 0,
            finished: false,
            exercise: undefined,
            draft: undefined,
            keyboardDraft: undefined,
        };
        onProgress(next);
        setProgress(next);
        setRun((value) => value + 1);
    };

    return (
        <ReviewWritingSession
            key={run}
            initialProgress={progress}
            onProgress={onProgress}
            onFirstAnswer={onFirstAnswer}
            onRestart={start}
            onSetup={onBack}
        />
    );
}
