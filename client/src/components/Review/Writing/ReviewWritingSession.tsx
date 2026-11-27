import { useCallback, useEffect, useState } from "react";

import HandwritingAnswer from "components/Handwriting/HandwritingAnswer";
import { getHandwritingLanguage, type HandwritingLanguage } from "components/Handwriting/languages";
import { useRecognition } from "components/Handwriting/useRecognition";
import { isWritingCorrectionCorrect } from "components/Quizlet/writingComparison";
import WritingExercise from "components/Quizlet/WritingExercise";

import ReviewWritingFeedback from "./ReviewWritingFeedback";
import {
    getReviewWritingAutoRecognizeSlots,
    getReviewWritingSlotCount,
    type ReviewWritingAnswer,
    type ReviewWritingWord,
} from "./reviewWritingModel";
import ReviewWritingResults from "./ReviewWritingResults";

interface Props {
    words: ReviewWritingWord[];
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingSession({ words, onRestart, onSetup }: Props) {
    const [index, setIndex] = useState(0);
    const [answers, setAnswers] = useState<ReviewWritingAnswer[]>([]);
    const [finished, setFinished] = useState(false);
    const [startedAt] = useState(Date.now);
    const [elapsed, setElapsed] = useState(0);
    const finish = useCallback(() => {
        setElapsed(Math.floor((Date.now() - startedAt) / 1000));
        setFinished(true);
    }, [startedAt]);

    useEffect(() => {
        if (finished) return;
        const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
        return () => window.clearInterval(timer);
    }, [startedAt, finished]);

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
    words,
    language,
    index,
    elapsed,
    incorrect,
    onFinish,
    onAdvance,
    onAnswer,
}: {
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
            {language.id === "ja" && (
                <p className="small text-muted">
                    <a
                        href="https://github.com/dariyooo/DaKanji-Single-Kanji-Recognition"
                        target="_blank"
                        rel="noreferrer"
                    >
                        Character recognition powered by machine learning from Dariyooo (DaAppLab)
                    </a>
                    {" · "}
                    <a href={`${import.meta.env.BASE_URL}models/japanese-handwriting/LICENSE`}>MIT</a>
                </p>
            )}
            <WritingExercise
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
                    <HandwritingAnswer
                        key={props.wordId}
                        {...props}
                        language={language}
                        engine={engine}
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
