import { useEffect, useRef, useState, type ComponentProps } from "react";

import { readKoreanUnit } from "components/Handwriting/handwritingUnits";
import { getWritingVariants } from "components/Quizlet/writingComparison";
import WritingExercise, { type WritingInputProps } from "components/Quizlet/WritingExercise";

import type { ReviewListeningPrompt } from "../reviewSetupReducer";
import { speak, stopSpeaking } from "../reviewTraining";
import ReviewWritingFeedback from "../Writing/ReviewWritingFeedback";
import { getReviewWritingSlotCount } from "../Writing/reviewWritingModel";
import type { ReviewWritingProgress } from "../Writing/reviewWritingStorage";
import { composeKorean, decomposeKorean, keyboardJamo, KOREAN_ROWS, SHIFTED } from "./koreanKeyboard";

import "./ListeningExercise.css";

type KeyboardPersistence = {
    initialKeyboardDraft?: ReviewWritingProgress["keyboardDraft"];
    onKeyboardDraft?: (draft: NonNullable<ReviewWritingProgress["keyboardDraft"]>) => void;
};
type Props = Omit<ComponentProps<typeof WritingExercise>, "language" | "renderInput"> &
    KeyboardPersistence & { targets: Record<number, string>; listeningPrompt?: ReviewListeningPrompt };

function AudioPrompt({ text }: { text: string }) {
    const [unavailable, setUnavailable] = useState(false);
    const play = () => {
        if (!("speechSynthesis" in window)) {
            setUnavailable(true);
            return;
        }
        speak(text, "ko-KR");
    };
    useEffect(() => {
        if ("speechSynthesis" in window) speak(text, "ko-KR");
        return stopSpeaking;
    }, [text]);
    return (
        <div className="listening-prompt">
            <button type="button" className="listening-speaker" aria-label="Послушать ещё раз" onClick={play}>
                <i className="bi bi-volume-up-fill" aria-hidden="true" />
            </button>
            <div>Послушайте и соберите этот звук</div>
            {unavailable && (
                <p className="text-danger small" role="alert">
                    В этом браузере озвучка недоступна. Откройте тренировку в браузере с поддержкой синтеза речи.
                </p>
            )}
        </div>
    );
}

export default function ListeningExercise({
    targets,
    initialKeyboardDraft,
    onKeyboardDraft,
    listeningPrompt = "audio",
    ...props
}: Props) {
    return (
        <div className="quizlet-session-shell review-handwriting review-listening">
            <WritingExercise
                {...props}
                language="ko"
                instruction={null}
                validateInput={() => null}
                allowReveal
                correctionPrompt="Собери правильно"
                renderPrompt={
                    listeningPrompt === "translation"
                        ? undefined
                        : (id) => (
                              <AudioPrompt key={id} text={getWritingVariants(targets[id], null)[0] ?? targets[id]} />
                          )
                }
                renderFeedback={(comparison) => <ReviewWritingFeedback {...comparison} language="ko" />}
                renderInput={(input) => (
                    <KoreanAnswer
                        key={`${input.wordId}:${input.correctionSlots ? "correction" : "answer"}`}
                        {...input}
                        initialKeyboardDraft={initialKeyboardDraft}
                        onKeyboardDraft={onKeyboardDraft}
                        slotCount={getReviewWritingSlotCount(targets[input.wordId], "ko")}
                    />
                )}
            />
        </div>
    );
}

function KoreanAnswer({
    value,
    onChange,
    readOnly,
    onReadyChange,
    wordId,
    correctionSlots,
    correctionAccepted,
    action,
    slotCount,
    prepareSubmitRef,
    initialKeyboardDraft,
    onKeyboardDraft,
}: WritingInputProps & KeyboardPersistence & { slotCount: number }) {
    const saved =
        initialKeyboardDraft?.wordId === wordId && initialKeyboardDraft.correction === (correctionSlots !== null)
            ? initialKeyboardDraft
            : undefined;
    const [slots, setSlots] = useState<string[]>(
        () =>
            saved?.slots ??
            correctionSlots?.map((slot) => slot ?? "") ??
            Array.from({ length: slotCount }, (_, i) => Array.from(value)[i] ?? ""),
    );
    const [active, setActive] = useState(
        () => saved?.active ?? Math.max(0, correctionSlots?.findIndex((slot) => slot === null) ?? 0),
    );
    const [shift, setShift] = useState(false);
    const [composing, setComposing] = useState(false);
    const [ime, setIme] = useState("");
    const input = useRef<HTMLInputElement>(null);
    const locked = (index: number) => correctionSlots?.[index] != null;
    const answer = slots.map(composeKorean).join("");
    const correction = correctionSlots !== null;
    const ready = !composing && slots.every((slot) => readKoreanUnit(composeKorean(slot)) !== null);
    useEffect(() => {
        onKeyboardDraft?.({ wordId, correction, slots, active });
    }, [wordId, correction, slots, active, onKeyboardDraft]);
    useEffect(() => {
        onReadyChange(ready);
    }, [ready, onReadyChange]);
    useEffect(() => {
        prepareSubmitRef.current = async () => (ready ? answer : null);
        return () => {
            prepareSubmitRef.current = null;
        };
    }, [answer, ready, prepareSubmitRef]);
    useEffect(() => {
        input.current?.focus();
    }, [active]);
    const update = (raw: string) => {
        if (readOnly || locked(active)) return;
        const next = [...slots];
        const units = Array.from(composeKorean(raw));
        let index = active;
        for (const [offset, unit] of (units.length ? units : [""]).entries()) {
            if (offset > 0)
                do {
                    index++;
                } while (index < next.length && locked(index));
            if (index >= 500) break;
            next[index] = decomposeKorean(unit);
        }
        while (next.length > slotCount && next[next.length - 1] === "" && !locked(next.length - 1)) next.pop();
        setSlots(next);
        setActive(Math.min(index, next.length - 1));
        onChange(next.map(composeKorean).join(""));
    };
    const insert = (letter: string) => {
        update(slots[active] + letter);
        input.current?.focus();
    };
    const backspace = () => {
        if (readOnly) return;
        if (!slots[active]) {
            const previous = slots.findLastIndex((_, index) => index < active && !locked(index));
            if (previous >= 0) setActive(previous);
        } else update(decomposeKorean(slots[active]).slice(0, -1));
        input.current?.focus();
    };
    return (
        <div className="handwriting-answer">
            <div className="handwriting-slots" aria-label="Слоги ответа" lang="ko">
                {slots.map((slot, index) => (
                    <button
                        key={index}
                        type="button"
                        className={`handwriting-slot${index === active ? " is-active" : ""}${locked(index) ? " is-locked" : ""}`}
                        disabled={readOnly || locked(index)}
                        aria-label={`Слог ${index + 1}: ${composeKorean(slot) || "пусто"}`}
                        aria-pressed={index === active}
                        onClick={() => setActive(index)}
                    >
                        {composeKorean(slot) || "·"}
                    </button>
                ))}
            </div>
            <input
                id="writing-answer"
                ref={input}
                className="listening-syllable"
                lang="ko"
                inputMode="none"
                aria-label={`Ввод слога ${active + 1}`}
                autoComplete="off"
                spellCheck={false}
                value={composing ? ime : composeKorean(slots[active])}
                readOnly={readOnly || locked(active)}
                onCompositionStart={(event) => {
                    setIme(event.currentTarget.value);
                    setComposing(true);
                }}
                onCompositionEnd={(event) => {
                    setComposing(false);
                    update(event.currentTarget.value);
                }}
                onChange={(event) => {
                    if (composing) setIme(event.target.value);
                    else update(event.target.value);
                }}
                onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || event.keyCode === 229 || composing) {
                        if (event.key === "Enter") event.preventDefault();
                        return;
                    }
                    if (event.ctrlKey || event.metaKey || event.altKey) return;
                    if (event.key === "Backspace") {
                        event.preventDefault();
                        backspace();
                    } else if (event.key === "Enter" && composing) event.preventDefault();
                    else {
                        const letter = keyboardJamo(
                            /^Key[A-Z]$/.test(event.code) ? event.code.slice(3) : event.key,
                            event.shiftKey,
                        );
                        if (letter) {
                            event.preventDefault();
                            insert(letter);
                        }
                    }
                }}
            />
            {!readOnly && !correctionAccepted && (
                <div className="korean-keyboard" role="group" aria-label="Корейская клавиатура" lang="ko">
                    {KOREAN_ROWS.map((row, index) => (
                        <div className="korean-keyboard-row" key={index}>
                            {index === 2 && (
                                <button
                                    type="button"
                                    className="korean-keyboard-modifier"
                                    aria-label="Shift"
                                    aria-pressed={shift}
                                    onClick={() => {
                                        setShift(!shift);
                                        input.current?.focus();
                                    }}
                                >
                                    <i className={`bi bi-shift${shift ? "-fill" : ""}`} />
                                </button>
                            )}
                            {row.map((letter) => (
                                <button
                                    type="button"
                                    key={letter}
                                    onClick={() => {
                                        insert(shift ? (SHIFTED[letter] ?? letter) : letter);
                                        setShift(false);
                                    }}
                                >
                                    {shift ? (SHIFTED[letter] ?? letter) : letter}
                                </button>
                            ))}
                            {index === 2 && (
                                <button
                                    type="button"
                                    className="korean-keyboard-modifier"
                                    aria-label="Удалить символ"
                                    onClick={backspace}
                                >
                                    <i className="bi bi-backspace" />
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}
            {action}
        </div>
    );
}
