import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";

import { TQuizletWritingAnswerResult } from "api/quizlet";
import { TQuizletSessionWord } from "models/TQuizlet";

import TrainingSessionHeader from "./TrainingSessionHeader";
import { getWritingComparison, isWritingCorrectionCorrect, type WritingSymbol } from "./writingComparison";

import "./FlashcardExercise.css";
import "./WritingExercise.css";

const KANJI_RE = /[㐀-䶿一-鿿豈-﫿々]/;
const LATIN_RE = /[a-zA-Zа-яА-ЯёЁ]/;

type WritingWord = Pick<TQuizletSessionWord, "id" | "ru" | "is_correct">;

export interface WritingInputProps {
    value: string;
    onChange: (value: string) => void;
    readOnly: boolean;
    onReadyChange: (ready: boolean) => void;
    wordId: number;
    correction: boolean;
}

type WritingFeedback = TQuizletWritingAnswerResult & {
    word: WritingWord;
    answer: string;
    isLastWord: boolean;
};

/** Подсказка, почему ответ не отправлен (не засчитывается как ошибка). */
const getInputWarning = (answer: string): string | null => {
    if (KANJI_RE.test(answer)) {
        return "Пиши хираганой или катаканой — без иероглифов";
    }
    if (LATIN_RE.test(answer)) {
        return "Включи японскую раскладку и напиши слово хираганой или катаканой";
    }
    return null;
};

interface Props {
    instruction?: string;
    words: WritingWord[];
    queue: number[];
    totalWords: number;
    unresolvedCount: number;
    incorrectAnswers: number;
    elapsedSeconds: number;
    onFinishTraining: () => void;
    onAnswer: (
        wordId: number,
        answer: string,
    ) => Promise<(TQuizletWritingAnswerResult & { isLastWord: boolean }) | null>;
    onComplete: () => void;
    onAdvance?: () => void;
    renderInput?: (props: WritingInputProps) => ReactNode;
    validateInput?: (answer: string) => string | null;
    language?: string;
}

const HighlightedAnswer = ({ symbols, language }: { symbols: WritingSymbol[]; language: string }) => (
    <span className="writing-highlighted" lang={language}>
        {symbols.map((symbol, index) => (
            <span
                key={index}
                className={symbol.correct ? "writing-symbol-correct" : "writing-symbol-incorrect"}
                aria-label={`${symbol.text}: ${symbol.correct ? "верно" : "ошибка"}`}
            >
                {symbol.text}
            </span>
        ))}
    </span>
);

const WritingExercise = ({
    instruction = "переведи",
    words,
    queue,
    totalWords,
    unresolvedCount,
    incorrectAnswers,
    elapsedSeconds,
    onFinishTraining,
    onAnswer,
    onComplete,
    onAdvance,
    renderInput,
    validateInput = getInputWarning,
    language = "ja",
}: Props) => {
    const [answer, setAnswer] = useState("");
    const [feedback, setFeedback] = useState<WritingFeedback | null>(null);
    const [warning, setWarning] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);
    const [inputReady, setInputReady] = useState(true);
    const [correctionAccepted, setCorrectionAccepted] = useState(false);
    const [retryFailed, setRetryFailed] = useState(false);
    const [shake, setShake] = useState(0);
    // Слово, на которое только что ответили: пока сессия перезапрашивается, оно ещё может стоять первым в очереди.
    const [lastAnsweredId, setLastAnsweredId] = useState<number | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const nextButtonRef = useRef<HTMLButtonElement | null>(null);

    const queueWordId = queue.find((wordId) => wordId !== lastAnsweredId) ?? queue[0];
    const queueWord =
        (queueWordId !== undefined ? words.find((word) => word.id === queueWordId) : undefined) ??
        words.find((word) => !word.is_correct && word.id !== lastAnsweredId) ??
        null;
    const currentWord = feedback?.word ?? queueWord;
    const needsCorrection = feedback !== null && !feedback.is_correct && !correctionAccepted;
    const comparison = useMemo(
        () => (feedback === null ? null : getWritingComparison(feedback.answer, feedback.word_jp, feedback.char_jp)),
        [feedback],
    );

    useEffect(() => {
        if (feedback !== null && !needsCorrection) {
            nextButtonRef.current?.focus();
        } else {
            inputRef.current?.focus();
        }
    }, [currentWord?.id, feedback, needsCorrection]);

    // Все слова отвечены, а сессия не завершена (например, вкладку закрыли на последнем ответе).
    useEffect(() => {
        if (currentWord === null) {
            onComplete();
        }
    }, [currentWord, onComplete]);

    if (currentWord === null) {
        return null;
    }

    const submit = async () => {
        const trimmedAnswer = answer.trim();
        if (isSending || !inputReady || trimmedAnswer === "") {
            return;
        }

        const inputWarning = validateInput(trimmedAnswer);
        setWarning(inputWarning);
        if (inputWarning !== null) {
            if (needsCorrection) {
                setRetryFailed(true);
                setShake((value) => value + 1);
            }
            return;
        }

        if (feedback !== null) {
            if (isWritingCorrectionCorrect(trimmedAnswer, feedback.word_jp, feedback.char_jp)) {
                setCorrectionAccepted(true);
                setRetryFailed(false);
            } else {
                setRetryFailed(true);
                setShake((value) => value + 1);
            }
            return;
        }

        setIsSending(true);
        try {
            const result = await onAnswer(currentWord.id, trimmedAnswer);
            if (result !== null) {
                setLastAnsweredId(currentWord.id);
                setFeedback({ ...result, word: currentWord, answer: trimmedAnswer });
                setAnswer("");
                setRetryFailed(false);
            }
        } catch {
            setWarning("Не удалось отправить ответ, попробуй ещё раз");
        } finally {
            setIsSending(false);
        }
    };

    const next = () => {
        if (feedback === null || needsCorrection) {
            return;
        }

        if (feedback.isLastWord) {
            onComplete();
            return;
        }

        onAdvance?.();
        setFeedback(null);
        setAnswer("");
        setWarning(null);
        setCorrectionAccepted(false);
        setRetryFailed(false);
    };

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        if (feedback === null || needsCorrection) {
            void submit();
        } else {
            next();
        }
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        // Enter, подтверждающий ввод в японской раскладке (IME), не должен отправлять ответ.
        if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) {
            event.preventDefault();
        }
    };

    const currentPosition = unresolvedCount > 0 ? totalWords - unresolvedCount + 1 : totalWords;
    const stateClass = feedback === null ? "" : feedback.is_correct ? "is-correct" : "is-incorrect";
    const inputClass = retryFailed ? "is-incorrect" : correctionAccepted || feedback?.is_correct ? "is-correct" : "";

    const answerInput = (
        <div
            className={`writing-input-wrapper ${retryFailed ? `writing-shake-${shake % 2}` : ""}`}
            data-feedback={inputClass}
        >
            {renderInput ? (
                renderInput({
                    value: answer,
                    onChange: (value) => {
                        setAnswer(value);
                        setWarning(null);
                        setRetryFailed(false);
                    },
                    readOnly: isSending || (feedback !== null && !needsCorrection),
                    onReadyChange: setInputReady,
                    wordId: currentWord.id,
                    correction: needsCorrection,
                })
            ) : (
                <input
                    id="writing-answer"
                    ref={inputRef}
                    className={`form-control writing-input ${inputClass}`}
                    value={answer}
                    onChange={(event) => {
                        setAnswer(event.target.value);
                        setWarning(null);
                        setRetryFailed(false);
                    }}
                    onKeyDown={handleKeyDown}
                    readOnly={isSending || (feedback !== null && !needsCorrection)}
                    placeholder="ひらがな・カタカナで…"
                    lang="ja"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint={feedback === null || needsCorrection ? "done" : "next"}
                    aria-label="Ответ хираганой или катаканой"
                    aria-invalid={retryFailed}
                    aria-describedby={needsCorrection ? "writing-correction-prompt" : undefined}
                />
            )}
        </div>
    );
    const checkAction = (
        <div className="writing-action">
            <span className="writing-key-hint">Enter</span>
            <button
                type="submit"
                className="btn btn-violet writing-submit-btn"
                disabled={isSending || !inputReady || answer.trim() === ""}
            >
                Проверить
            </button>
        </div>
    );
    const nextAction = (
        <div className={`writing-action ${correctionAccepted ? "" : "writing-next-action"}`}>
            <span className="writing-key-hint">Enter</span>
            <button
                ref={nextButtonRef}
                type="button"
                className="btn btn-violet writing-submit-btn"
                onClick={next}
                disabled={isSending}
            >
                Дальше <i className="bi bi-arrow-right" />
            </button>
        </div>
    );

    return (
        <div className="flashcard-exercise writing-exercise">
            <div className="flashcard-card-shell">
                <TrainingSessionHeader
                    incorrectAnswers={incorrectAnswers}
                    elapsedSeconds={elapsedSeconds}
                    currentPosition={currentPosition}
                    totalWords={totalWords}
                    onFinishTraining={onFinishTraining}
                />

                <form key={currentWord.id} className={`writing-card ${stateClass}`} onSubmit={handleSubmit}>
                    <div className="writing-card-instruction">{instruction.trim() || "переведи"}</div>
                    <div className="writing-card-content">
                        <div className="writing-card-ru">{currentWord.ru}</div>

                        {feedback === null ? (
                            <div className="writing-entry-row">
                                <label className="writing-answer-label" htmlFor="writing-answer">
                                    <i className="bi bi-pencil" /> Твой ответ:
                                </label>
                                {answerInput}
                                {checkAction}
                            </div>
                        ) : (
                            <div className="writing-card-answer" aria-live="polite">
                                <div className="writing-comparison">
                                    <div className="writing-answer-label">
                                        <i className="bi bi-pencil" /> Твой ответ:
                                    </div>
                                    <div className={`writing-answer-box writing-answer-entered ${stateClass}`}>
                                        <HighlightedAnswer symbols={comparison!.entered} language={language} />
                                    </div>
                                    <div className="writing-answer-label">
                                        <i className="bi bi-check-lg" /> Верно:
                                    </div>
                                    <div className="writing-answer-box">
                                        <HighlightedAnswer symbols={comparison!.target} language={language} />
                                    </div>
                                </div>
                            </div>
                        )}

                        {(needsCorrection || correctionAccepted) && (
                            <div className="writing-entry-row writing-correction-row">
                                <label
                                    className="writing-correction-prompt"
                                    id="writing-correction-prompt"
                                    htmlFor="writing-answer"
                                >
                                    {correctionAccepted ? "Верно:" : "Введи верный ответ!"}
                                </label>
                                {answerInput}
                                {correctionAccepted ? nextAction : checkAction}
                            </div>
                        )}

                        {warning !== null && (
                            <div className="writing-footer text-danger" role="alert">
                                {warning}
                            </div>
                        )}

                        {feedback !== null && !needsCorrection && !correctionAccepted && nextAction}
                    </div>
                </form>
            </div>
        </div>
    );
};

export default WritingExercise;
