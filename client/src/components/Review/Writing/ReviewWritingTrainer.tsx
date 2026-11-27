import { useState } from "react";

import { shuffleArray } from "../reviewTraining";
import type { ReviewWritingWord } from "./reviewWritingModel";
import ReviewWritingSession from "./ReviewWritingSession";

import "components/Quizlet/WritingExercise.css";
import "./ReviewWriting.css";

export default function ReviewWritingTrainer({
    words: selectedWords,
    onBack,
}: {
    words: ReviewWritingWord[];
    onBack: () => void;
}) {
    const [words, setWords] = useState(() => shuffleArray(selectedWords));
    const [run, setRun] = useState(0);
    const start = (items: ReviewWritingWord[]) => {
        setWords(shuffleArray(items));
        setRun((value) => value + 1);
    };

    return <ReviewWritingSession key={run} words={words} onRestart={start} onSetup={onBack} />;
}
