import { useCallback, useEffect, useState } from "react";

import HandwritingAnswer, { type HandwritingDraft } from "components/Handwriting/HandwritingAnswer";
import { getHandwritingLanguage, type HandwritingLanguage } from "components/Handwriting/languages";
import { useRecognition } from "components/Handwriting/useRecognition";
import { isWritingCorrectionCorrect } from "components/Quizlet/writingComparison";
import WritingExercise, { type WritingExerciseSnapshot } from "components/Quizlet/WritingExercise";

import ReviewWritingFeedback from "./ReviewWritingFeedback";
import {
    getReviewWritingAutoRecognizeSlots,
    getReviewWritingSlotCount,
    type ReviewWritingAnswer,
    type ReviewWritingWord,
} from "./reviewWritingModel";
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
        <ActiveWritingSession
            key={language.id}
            initialExercise={index === initialProgress.index ? initialProgress.exercise : undefined}
            initialDraft={index === initialProgress.index ? initialProgress.draft : undefined}
            onExercise={saveExercise}
            onDraft={saveDraft}
            words={words}
            language={language}
            index={index}
            elapsed={elapsed}
            incorrect={answers.filter((answer) => !answer.isCorrect).length}
            onFinish={finish}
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

function ActiveWritingSession({
    initialExercise,
    initialDraft,
    onExercise,
    onDraft,
    words,
    language,
    index,
    elapsed,
    incorrect,
    onFinish,
    onAdvance,
    onAnswer,
}: {
    initialExercise?: WritingExerciseSnapshot;
    initialDraft?: ReviewWritingProgress["draft"];
    onExercise: (snapshot: WritingExerciseSnapshot) => void;
    onDraft: (snapshot: NonNullable<ReviewWritingProgress["draft"]>) => void;
    words: ReviewWritingWord[];
    language: HandwritingLanguage;
    index: number;
    elapsed: number;
    incorrect: number;
    onFinish: () => void;
    onAdvance: () => void;
    onAnswer: Parameters<typeof WritingExercise>[0]["onAnswer"];
}) {
    const engine = useRecognition(language.id);
    const feedbackBesideCanvas = getReviewWritingSlotCount(words[index].word_jp, language.id) <= 3;
    return (
        <div className="quizlet-session-shell review-handwriting">
            <WritingExercise
                initialSnapshot={initialExercise}
                onSnapshot={onExercise}
                instruction={null}
                words={words.map((word) => ({ id: word.id, ru: word.ru, is_correct: false }))}
                queue={words.slice(index).map((word) => word.id)}
                totalWords={words.length}
                unresolvedCount={words.length - index}
                elapsedSeconds={elapsed}
                incorrectAnswers={incorrect}
                onAnswer={onAnswer}
                onAdvance={onAdvance}
                onComplete={onFinish}
                onFinishTraining={onFinish}
                language={language.id}
                validateInput={() => null}
                correctionPrompt="Напиши правильно"
                feedbackInInput={feedbackBesideCanvas}
                renderFeedback={(comparison) => (
                    <ReviewWritingFeedback {...comparison} language={language.id} stacked={feedbackBesideCanvas} />
                )}
                renderInput={(props) => (
                    <PersistedHandwritingAnswer
                        key={`${props.wordId}:${props.correctionSlots ? "correction" : "answer"}`}
                        {...props}
                        language={language}
                        engine={engine}
                        initialDraft={initialDraft}
                        onSaveDraft={onDraft}
                        autoRecognizeSlots={
                            props.autoRecognizeSlots ??
                            getReviewWritingAutoRecognizeSlots(
                                words.find((word) => word.id === props.wordId)?.word_jp ?? "",
                                language.id,
                            )
                        }
                        slotCount={getReviewWritingSlotCount(
                            words.find((word) => word.id === props.wordId)?.word_jp ?? "",
                            language.id,
                        )}
                    />
                )}
            />
            {engine.status !== "ready" && (
                <div className="writing-footer handwriting-model-status" role="status">
                    {engine.status === "loading" && "Загружаем модель распознавания…"}
                    {engine.status === "recognizing" && "Распознаём символ…"}
                    {engine.status === "error" && (
                        <>
                            <p className="text-danger">Не удалось запустить распознавание. Ваш рисунок сохранён.</p>
                            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={engine.retry}>
                                Повторить загрузку модели
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

function PersistedHandwritingAnswer({
    initialDraft,
    onSaveDraft,
    ...props
}: Omit<Parameters<typeof HandwritingAnswer>[0], "initialDraft" | "onDraft"> & {
    initialDraft?: ReviewWritingProgress["draft"];
    onSaveDraft: (snapshot: NonNullable<ReviewWritingProgress["draft"]>) => void;
}) {
    const correction = props.correctionSlots !== null;
    const onDraft = useCallback(
        (drawing: HandwritingDraft) => {
            onSaveDraft({ wordId: props.wordId, correction, drawing });
        },
        [props.wordId, correction, onSaveDraft],
    );
    return (
        <HandwritingAnswer
            {...props}
            initialDraft={
                initialDraft?.wordId === props.wordId && initialDraft.correction === correction
                    ? initialDraft.drawing
                    : undefined
            }
            onDraft={onDraft}
        />
    );
}
