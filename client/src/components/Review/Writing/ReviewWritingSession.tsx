import { useCallback, useEffect, useState } from "react";

import HandwritingExercise from "components/Handwriting/HandwritingExercise";
import { getHandwritingLanguage } from "components/Handwriting/languages";
import { isWritingCorrectionCorrect } from "components/Quizlet/writingComparison";
import { type WritingExerciseSnapshot } from "components/Quizlet/WritingExercise";

import { type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";
import ReviewWritingResults from "./ReviewWritingResults";
import type { ReviewWritingProgress } from "./reviewWritingStorage";

interface Props {
    initialProgress: ReviewWritingProgress;
    onProgress: (progress: ReviewWritingProgress) => void;
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingSession({ initialProgress, onProgress, onRestart, onSetup }: Props) {
    const [words] = useState(initialProgress.words);
    const [index, setIndex] = useState(initialProgress.index);
    const [answers, setAnswers] = useState<ReviewWritingAnswer[]>(initialProgress.answers);
    const [finished, setFinished] = useState(initialProgress.finished);
    const [resumedAt] = useState(Date.now);
    const [elapsed, setElapsed] = useState(initialProgress.elapsed);
    const [exercise, setExercise] = useState(initialProgress.exercise);
    const [draft, setDraft] = useState(initialProgress.draft);
    const saveExercise = useCallback((snapshot: WritingExerciseSnapshot) => setExercise(snapshot), []);
    const saveDraft = useCallback((snapshot: NonNullable<ReviewWritingProgress["draft"]>) => setDraft(snapshot), []);
    const currentElapsed = useCallback(
        () => initialProgress.elapsed + Math.floor((Date.now() - resumedAt) / 1000),
        [initialProgress.elapsed, resumedAt],
    );
    const finish = useCallback(() => {
        setElapsed(currentElapsed());
        setFinished(true);
    }, [currentElapsed]);

    useEffect(() => {
        if (finished) return;
        const timer = window.setInterval(() => setElapsed(currentElapsed()), 1000);
        return () => window.clearInterval(timer);
    }, [currentElapsed, finished]);

    useEffect(() => {
        onProgress({
            ...initialProgress,
            index,
            answers,
            elapsed,
            finished,
            exercise:
                exercise?.lastAnsweredId == null || exercise.lastAnsweredId === words[index].id ? exercise : undefined,
            draft: draft?.wordId === words[index].id ? draft : undefined,
        });
    }, [index, answers, elapsed, finished, exercise, draft, words, initialProgress, onProgress]);

    if (finished) {
        return (
            <ReviewWritingResults
                words={words}
                answers={answers}
                elapsed={elapsed}
                onRestart={onRestart}
                onSetup={onSetup}
            />
        );
    }

    const language = getHandwritingLanguage(words[index].language)!;
    return (
        <HandwritingExercise
            key={language.id}
            initialSnapshot={index === initialProgress.index ? initialProgress.exercise : undefined}
            initialDraft={index === initialProgress.index ? initialProgress.draft : undefined}
            onSnapshot={saveExercise}
            onDraft={saveDraft}
            instruction={null}
            words={words.map((word) => ({ id: word.id, ru: word.ru, is_correct: false }))}
            queue={words.slice(index).map((word) => word.id)}
            totalWords={words.length}
            unresolvedCount={words.length - index}
            targets={Object.fromEntries(words.map((word) => [word.id, word.word_jp]))}
            language={language}
            elapsedSeconds={elapsed}
            incorrectAnswers={answers.filter((answer) => !answer.isCorrect).length}
            onComplete={finish}
            onFinishTraining={finish}
            onAdvance={() => setIndex((value) => value + 1)}
            onAnswer={async (id, answer) => {
                const word = words[index];
                if (!word || word.id !== id) return null;
                const correct = isWritingCorrectionCorrect(answer, word.word_jp, null);
                setAnswers((current) =>
                    current.some((item) => item.wordId === id)
                        ? current
                        : [...current, { wordId: id, answer, isCorrect: correct }],
                );
                return {
                    is_correct: correct,
                    word_jp: word.word_jp,
                    char_jp: null,
                    isLastWord: index === words.length - 1,
                };
            }}
        />
    );
}
