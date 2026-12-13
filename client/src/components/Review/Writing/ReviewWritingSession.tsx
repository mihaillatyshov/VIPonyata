import { useCallback, useEffect, useState } from "react";

import HandwritingExercise from "components/Handwriting/HandwritingExercise";
import { getHandwritingLanguage } from "components/Handwriting/languages";
import { isWritingCorrectionCorrect } from "components/Quizlet/writingComparison";
import { type WritingExerciseSnapshot } from "components/Quizlet/WritingExercise";
import type { TReviewWordStatus } from "models/TReview";

import ListeningExercise from "../Listening/ListeningExercise";
import ReviewBlockResults from "../ReviewBlockResults";
import {
    answerReviewBlock,
    createReviewBlock,
    hasNextReviewBlock,
    nextReviewBlock,
    REVIEW_DRAWING_BLOCK_SIZE,
} from "../reviewBlocks";
import ReviewTypingExercise from "./ReviewTypingExercise";
import ReviewWritingMistakes from "./ReviewWritingMistakes";
import { type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";
import ReviewWritingResults from "./ReviewWritingResults";
import type { ReviewWritingProgress } from "./reviewWritingStorage";

interface Props {
    initialProgress: ReviewWritingProgress;
    onProgress: (progress: ReviewWritingProgress) => void;
    onFirstAnswer: (answer: ReviewWritingAnswer) => Promise<TReviewWordStatus>;
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingSession({
    initialProgress,
    onProgress,
    onFirstAnswer,
    onRestart,
    onSetup,
}: Props) {
    const [words] = useState(initialProgress.words);
    const [index, setIndex] = useState(initialProgress.index);
    const [answers, setAnswers] = useState<ReviewWritingAnswer[]>(initialProgress.answers);
    const [finished, setFinished] = useState(initialProgress.finished);
    const [resumedAt] = useState(Date.now);
    const [elapsed, setElapsed] = useState(initialProgress.elapsed);
    const [exercise, setExercise] = useState(initialProgress.exercise);
    const [draft, setDraft] = useState(initialProgress.draft);
    const [keyboardDraft, setKeyboardDraft] = useState(initialProgress.keyboardDraft);
    const [block, setBlock] = useState(
        () =>
            initialProgress.block ??
            createReviewBlock(
                words.map((word) => word.id),
                REVIEW_DRAWING_BLOCK_SIZE,
            ),
    );
    const [blockComplete, setBlockComplete] = useState(initialProgress.blockComplete ?? false);
    const blockWords = block.wordIds.map((id) => words.find((word) => word.id === id)!);
    const currentWord = blockWords[index];
    const saveExercise = useCallback((snapshot: WritingExerciseSnapshot) => setExercise(snapshot), []);
    const saveDraft = useCallback((snapshot: NonNullable<ReviewWritingProgress["draft"]>) => setDraft(snapshot), []);
    const saveKeyboardDraft = useCallback(
        (snapshot: NonNullable<ReviewWritingProgress["keyboardDraft"]>) => setKeyboardDraft(snapshot),
        [],
    );
    const currentElapsed = useCallback(
        () => initialProgress.elapsed + Math.floor((Date.now() - resumedAt) / 1000),
        [initialProgress.elapsed, resumedAt],
    );
    const finish = useCallback(() => {
        setElapsed(currentElapsed());
        setFinished(true);
    }, [currentElapsed]);
    const completeBlock = () => {
        setElapsed(currentElapsed());
        setBlockComplete(true);
        if (!hasNextReviewBlock(block)) setFinished(true);
    };
    const continueBlock = () => {
        const next = nextReviewBlock(block, REVIEW_DRAWING_BLOCK_SIZE, currentElapsed());
        setBlock(next);
        setIndex(0);
        setBlockComplete(false);
        setExercise(undefined);
        setDraft(undefined);
        setKeyboardDraft(undefined);
    };

    useEffect(() => {
        if (finished || blockComplete) return;
        const timer = window.setInterval(() => setElapsed(currentElapsed()), 1000);
        return () => window.clearInterval(timer);
    }, [currentElapsed, finished, blockComplete]);

    useEffect(() => {
        onProgress({
            ...initialProgress,
            index,
            answers,
            elapsed,
            finished,
            block,
            blockComplete,
            exercise:
                exercise?.lastAnsweredId == null || exercise.lastAnsweredId === currentWord.id ? exercise : undefined,
            draft: draft?.wordId === currentWord.id ? draft : undefined,
            keyboardDraft: keyboardDraft?.wordId === currentWord.id ? keyboardDraft : undefined,
        });
    }, [
        index,
        answers,
        elapsed,
        finished,
        exercise,
        draft,
        keyboardDraft,
        block,
        blockComplete,
        currentWord.id,
        initialProgress,
        onProgress,
    ]);

    if (finished) {
        return (
            <ReviewWritingResults
                mode={initialProgress.mode}
                words={words}
                answers={answers}
                elapsed={elapsed}
                onRestart={onRestart}
                onSetup={onSetup}
            />
        );
    }

    if (blockComplete) {
        const blockAnswers = block.answers.map((answer) => ({
            wordId: answer.wordId,
            answer: answer.answer ?? "",
            isCorrect: answer.result === "remember",
        }));
        const mistakes = blockWords.filter((word) => block.retryWordIds.includes(word.id));
        return (
            <ReviewBlockResults
                block={block}
                drawing
                elapsed={Math.max(0, elapsed - block.startedElapsed)}
                details={mistakes.length > 0 && <ReviewWritingMistakes words={mistakes} answers={blockAnswers} />}
                onContinue={continueBlock}
                onFinish={finish}
            />
        );
    }

    const language = getHandwritingLanguage(currentWord.language)!;
    const Exercise =
        initialProgress.mode === "typing"
            ? ReviewTypingExercise
            : initialProgress.mode === "listening"
              ? ListeningExercise
              : HandwritingExercise;
    const isInitialWord = block.number === (initialProgress.block?.number ?? 1) && index === initialProgress.index;
    return (
        <Exercise
            key={`${block.number}:${language.id}`}
            initialSnapshot={isInitialWord ? initialProgress.exercise : undefined}
            initialDraft={isInitialWord ? initialProgress.draft : undefined}
            onSnapshot={saveExercise}
            onDraft={saveDraft}
            initialKeyboardDraft={isInitialWord ? initialProgress.keyboardDraft : undefined}
            onKeyboardDraft={saveKeyboardDraft}
            instruction={null}
            listeningPrompt={initialProgress.listeningPrompt}
            promptLanguage="ru"
            words={blockWords.map((word) => ({ id: word.id, ru: word.ru, is_correct: false }))}
            queue={blockWords.slice(index).map((word) => word.id)}
            totalWords={blockWords.length}
            showWordCounter
            unresolvedCount={blockWords.length - index}
            targets={Object.fromEntries(words.map((word) => [word.id, word.word_jp]))}
            language={language}
            elapsedSeconds={elapsed}
            incorrectAnswers={block.retryWordIds.length}
            onComplete={completeBlock}
            onFinishTraining={finish}
            onAdvance={() => setIndex((value) => value + 1)}
            onAnswer={async (id, answer) => {
                const word = currentWord;
                if (!word || word.id !== id) return null;
                const target = word.word_jp;
                const correct = isWritingCorrectionCorrect(answer, target, null);
                let destinationStatus: TReviewWordStatus | undefined;
                if (!answers.some((item) => item.wordId === id)) {
                    destinationStatus = await onFirstAnswer({ wordId: id, answer, isCorrect: correct });
                }
                setBlock((current) => answerReviewBlock(current, id, correct ? "remember" : "forgot", answer));
                setAnswers((current) =>
                    current.some((item) => item.wordId === id)
                        ? current
                        : [...current, { wordId: id, answer, isCorrect: correct, destinationStatus }],
                );
                return {
                    is_correct: correct,
                    word_jp: target,
                    char_jp: null,
                    isLastWord: index === blockWords.length - 1,
                };
            }}
        />
    );
}
