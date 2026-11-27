import { useState } from "react";

import { shuffleArray } from "../reviewTraining";
import type { ReviewWritingWord } from "./reviewWritingModel";
import ReviewWritingSession from "./ReviewWritingSession";
import type { ReviewWritingProgress } from "./reviewWritingStorage";

import "components/Quizlet/WritingExercise.css";
import "./ReviewWriting.css";

export default function ReviewWritingTrainer({
    initialProgress,
    onProgress,
    onBack,
}: {
    initialProgress: ReviewWritingProgress;
    onProgress: (progress: ReviewWritingProgress) => void;
    onBack: () => void;
}) {
    const [progress, setProgress] = useState(initialProgress);
    const [run, setRun] = useState(0);
    const start = (items: ReviewWritingWord[]) => {
        const next = {
            ...initialProgress,
            words: shuffleArray(items),
            index: 0,
            answers: [],
            startedAt: Date.now(),
            elapsed: 0,
            finished: false,
            exercise: undefined,
            draft: undefined,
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
            onRestart={start}
            onSetup={onBack}
        />
    );
}
