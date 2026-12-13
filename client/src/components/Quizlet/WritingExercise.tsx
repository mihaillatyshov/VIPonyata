import {
    useEffect,
    useMemo,
    useRef,
    useState,
    type FormEvent,
    type KeyboardEvent,
    type ReactNode,
    type RefObject,
} from "react";

import { TQuizletWritingAnswerResult } from "api/quizlet";
import { TQuizletSessionWord } from "models/TQuizlet";

import TrainingSessionHeader from "./TrainingSessionHeader";
import {
    getWritingComparison,
    isWritingCorrectionCorrect,
    shouldAutoRecognizeUnit,
    type WritingSymbol,
} from "./writingComparison";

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
    correctionAccepted: boolean;
    correctionSlots: (string | null)[] | null;
    correctionTargets?: string[] | null;
    autoRecognizeSlots?: boolean[];
    feedback?: ReactNode;
    action: ReactNode;
    prepareSubmitRef: RefObject<(() => Promise<string | null>) | null>;
}

type WritingFeedback = TQuizletWritingAnswerResult & {
    word: WritingWord;
    answer: string;
    isLastWord: boolean;
};

export interface WritingExerciseSnapshot {
    answer: string;
    feedback: WritingFeedback | null;
    correctionAccepted: boolean;
    lastAnsweredId: number | null;
}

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
    inputPlaceholder?: string;
    inputLabel?: string;
    initialSnapshot?: WritingExerciseSnapshot;
    onSnapshot?: (snapshot: WritingExerciseSnapshot) => void;
    instruction?: string | null;
    promptLanguage?: string;
    renderPrompt?: (wordId: number) => ReactNode;
    allowReveal?: boolean;
    words: WritingWord[];
    queue: number[];
    totalWords: number;
    showWordCounter?: boolean;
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
    renderFeedback?: (comparison: ReturnType<typeof getWritingComparison>) => ReactNode;
    feedbackInInput?: boolean;
    correctionPrompt?: string;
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
    inputPlaceholder = "ひらがな・カタカナで…",
    inputLabel = "Ответ хираганой или катаканой",
    initialSnapshot,
    onSnapshot,
    instruction = "переведи",
    promptLanguage,
    renderPrompt,
    allowReveal = false,
    words,
    queue,
    totalWords,
    showWordCounter,
    unresolvedCount,
    incorrectAnswers,
    elapsedSeconds,
    onFinishTraining,
    onAnswer,
    onComplete,
    onAdvance,
    renderInput,
    renderFeedback,
    feedbackInInput = false,
    correctionPrompt = "Введи верный ответ!",
    validateInput = getInputWarning,
    language = "ja",
}: Props) => {
    const [answer, setAnswer] = useState(initialSnapshot?.answer ?? "");
    const [feedback, setFeedback] = useState<WritingFeedback | null>(initialSnapshot?.feedback ?? null);
    const [warning, setWarning] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);
    const [inputReady, setInputReady] = useState(true);
    const [correctionAccepted, setCorrectionAccepted] = useState(initialSnapshot?.correctionAccepted ?? false);
    const [retryFailed, setRetryFailed] = useState(false);
    const [shake, setShake] = useState(0);
    // Слово, на которое только что ответили: пока сессия перезапрашивается, оно ещё может стоять первым в очереди.
    const [lastAnsweredId, setLastAnsweredId] = useState<number | null>(initialSnapshot?.lastAnsweredId ?? null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const nextButtonRef = useRef<HTMLButtonElement | null>(null);
    const prepareSubmitRef = useRef<(() => Promise<string | null>) | null>(null);
    const submitting = useRef(false);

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
        onSnapshot?.({ answer, feedback, correctionAccepted, lastAnsweredId });
    }, [answer, feedback, correctionAccepted, lastAnsweredId, onSnapshot]);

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

    const submit = async (reveal = false) => {
        if (submitting.current || isSending || (!inputReady && !reveal)) {
            return;
        }
        submitting.current = true;
        setIsSending(true);
        try {
            const prepared = reveal ? "" : prepareSubmitRef.current ? await prepareSubmitRef.current() : answer;
            if (prepared === null || (!reveal && prepared.trim() === "")) return;
            const trimmedAnswer = prepared.trim();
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
            submitting.current = false;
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
            void submit(allowReveal && feedback === null && answer.trim() === "");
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

    // The last failed word has no queued repeat; its local correction closes it for progress.
    const completedWords = totalWords - unresolvedCount + (feedback?.isLastWord && correctionAccepted ? 1 : 0);
    const stateClass = feedback === null ? "" : feedback.is_correct ? "is-correct" : "is-incorrect";
    const inputClass = retryFailed ? "is-incorrect" : correctionAccepted || feedback?.is_correct ? "is-correct" : "";

    const checkAction = (
        <div className="writing-action">
            <span className="writing-key-hint">{renderInput ? "Enter ↵" : "Enter"}</span>
            <button
                type="submit"
                className="btn btn-violet writing-submit-btn"
                disabled={
                    isSending ||
                    (!(allowReveal && feedback === null && answer.trim() === "") &&
                        (!inputReady || (!renderInput && answer.trim() === "")))
                }
            >
                {allowReveal && feedback === null && answer.trim() === "" ? "Показать ответ" : "Проверить"}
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
                    correctionAccepted,
                    // Display-only tracing hints; never seed the user's answer or model input.
                    correctionTargets: needsCorrection ? comparison!.target.map((symbol) => symbol.text) : null,
                    autoRecognizeSlots:
                        comparison && language === "ja"
                            ? comparison.target.map((symbol) => shouldAutoRecognizeUnit(symbol.text, language))
                            : undefined,
                    // Only already verified symbols seed correction; unknown symbols stay empty.
                    correctionSlots:
                        feedback && !feedback.is_correct
                            ? comparison!.target.map((symbol) => (symbol.correct ? symbol.text : null))
                            : null,
                    action: correctionAccepted ? nextAction : checkAction,
                    prepareSubmitRef,
                    feedback:
                        feedbackInInput && feedback && !feedback.is_correct ? renderFeedback?.(comparison!) : null,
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
                    placeholder={inputPlaceholder}
                    lang={language}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint={feedback === null || needsCorrection ? "done" : "next"}
                    aria-label={inputLabel}
                    aria-invalid={retryFailed}
                    aria-describedby={needsCorrection ? "writing-correction-prompt" : undefined}
                />
            )}
        </div>
    );

    return (
        <div className="flashcard-exercise writing-exercise">
            <div className={`flashcard-card-shell ${!renderInput ? "writing-typed-shell" : ""}`}>
                <TrainingSessionHeader
                    incorrectAnswers={incorrectAnswers}
                    elapsedSeconds={elapsedSeconds}
                    completedWords={completedWords}
                    totalWords={totalWords}
                    showWordCounter={showWordCounter}
                    onFinishTraining={onFinishTraining}
                />

                <form
                    key={currentWord.id}
                    className={`writing-card ${!renderInput ? "writing-card-typed" : ""} ${stateClass}`}
                    onSubmit={handleSubmit}
                >
                    {instruction !== null && (
                        <div className="writing-card-instruction">{instruction.trim() || "переведи"}</div>
                    )}
                    <div className="writing-card-content">
                        <div className="writing-card-ru" lang={promptLanguage}>
                            {renderPrompt ? renderPrompt(currentWord.id) : currentWord.ru}
                        </div>

                        {feedback === null ? (
                            <div className="writing-entry-row">
                                <label className="writing-answer-label" htmlFor="writing-answer">
                                    <i className="bi bi-pencil" /> Твой ответ:
                                </label>
                                {answerInput}
                                {!renderInput && checkAction}
                            </div>
                        ) : feedbackInInput && !feedback.is_correct ? null : (
                            <div className="writing-card-answer" aria-live="polite">
                                {renderFeedback ? (
                                    renderFeedback(comparison!)
                                ) : (
                                    <div className="writing-comparison">
                                        <div className="writing-answer-label">
                                            <i className="bi bi-pencil" /> Твой ответ:
                                        </div>
                                        <div className={`writing-answer-box writing-answer-entered ${stateClass}`}>
                                            <HighlightedAnswer symbols={comparison!.entered} language={language} />
                                        </div>
                                        {feedback.is_correct ? (
                                            <div className="writing-success" role="status">
                                                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                                    <path
                                                        d="m5 12 4 4 10-10"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        strokeWidth="2.5"
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        pathLength="1"
                                                    />
                                                </svg>
                                                Правильно
                                                {!renderInput && nextAction}
                                            </div>
                                        ) : (
                                            <>
                                                <div className="writing-answer-label">
                                                    <i className="bi bi-check-lg" /> Верно:
                                                </div>
                                                <div className="writing-answer-box">
                                                    <HighlightedAnswer
                                                        symbols={comparison!.target}
                                                        language={language}
                                                    />
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {(needsCorrection || correctionAccepted) && (
                            <div className="writing-entry-row writing-correction-row">
                                <label
                                    className="writing-correction-prompt"
                                    id="writing-correction-prompt"
                                    htmlFor="writing-answer"
                                >
                                    {correctionAccepted ? "Верно:" : correctionPrompt}
                                </label>
                                {answerInput}
                                {!renderInput && (correctionAccepted ? nextAction : checkAction)}
                            </div>
                        )}

                        {warning !== null && (
                            <div className="writing-footer text-danger" role="alert">
                                {warning}
                            </div>
                        )}

                        {!renderInput
                            ? !needsCorrection &&
                              !correctionAccepted && (
                                  <div className="writing-next-slot">
                                      {feedback !== null && !feedback.is_correct && nextAction}
                                  </div>
                              )
                            : feedback !== null && !needsCorrection && !correctionAccepted && nextAction}
                    </div>
                </form>
            </div>
        </div>
    );
};

export default WritingExercise;
