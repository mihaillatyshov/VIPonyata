import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { WritingInputProps } from "components/Quizlet/WritingExercise";

import CanvasGuides from "./CanvasGuides";
import HandwritingSuccessCheck from "./HandwritingSuccessCheck";
import { setJapaneseKanaSize } from "./handwritingUnits";
import { drawInkStroke, type InkPoint } from "./inkStroke";
import type { HandwritingLanguage } from "./languages";
import TracingGuide from "./TracingGuide";
import { useDrawingCanvas } from "./useDrawingCanvas";
import { useInkUndo } from "./useInkUndo";
import { useRecognition } from "./useRecognition";

interface Props extends WritingInputProps {
    language: HandwritingLanguage;
    engine: ReturnType<typeof useRecognition>;
    slotCount: number;
    prefilledSlots?: (string | null)[];
    initialDraft?: HandwritingDraft;
    onDraft?: (draft: HandwritingDraft) => void;
}

type Slot = { text: string; strokes: InkPoint[][]; locked: boolean; revision: number; smallKana?: boolean };
export interface HandwritingDraft {
    slots: Slot[];
    active: number;
}
const answerOf = (slots: Slot[]) => slots.map((slot) => slot.text).join("");

export default function HandwritingAnswer({
    onChange,
    readOnly,
    onReadyChange,
    language,
    engine,
    slotCount,
    prefilledSlots,
    initialDraft,
    onDraft,
    autoRecognizeSlots,
    action,
    prepareSubmitRef,
    correctionAccepted,
    correctionSlots,
    correctionTargets,
    correction,
    feedback,
}: Props) {
    const [slots, setSlots] = useState<Slot[]>(() => {
        const initialSlots =
            initialDraft?.slots ??
            (correctionSlots
                ? correctionSlots.map((text) => ({ text: text ?? "", strokes: [], locked: text !== null, revision: 0 }))
                : Array.from({ length: slotCount }, () => ({ text: "", strokes: [], locked: false, revision: 0 })));
        return initialSlots.map((slot, index) => {
            const text = prefilledSlots?.[index];
            return text ? { ...slot, text, strokes: [], locked: true, smallKana: false } : slot;
        });
    });
    const [active, setActive] = useState(
        () =>
            (initialDraft && !slots[initialDraft.active]?.locked ? initialDraft.active : undefined) ??
            Math.max(
                0,
                slots.findIndex((slot) => !slot.locked),
            ),
    );
    const [warning, setWarning] = useState("");
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);
    const sequence = useRef(Math.max(0, ...slots.map((slot) => slot.revision)));
    const slotsRef = useRef(slots);
    const activeRef = useRef(active);
    const pending = useRef<Promise<string | null> | null>(null);
    const attempted = useRef(new Map<number, number>());
    const automatic = useRef<() => void>(() => {});
    const mounted = useRef(true);
    const updateSlots = (updated: Slot[]) => {
        slotsRef.current = updated;
        setSlots(updated);
        onChange(answerOf(updated));
    };
    const drawing = useDrawingCanvas(() => {
        setWarning("");
        // Changed ink must be recognized again; other syllables remain untouched.
        const nextRevision = ++sequence.current;
        const updated = slotsRef.current.map((slot, index) =>
            index === activeRef.current
                ? { ...slot, text: "", strokes: drawing.getStrokes(), revision: nextRevision }
                : slot,
        );
        updateSlots(updated);
        setRevision(nextRevision);
    });
    const drawingRef = useRef(drawing);
    const initialDraftRef = useRef(initialDraft);
    useLayoutEffect(() => {
        drawingRef.current = drawing;
    });
    useEffect(() => {
        const saved = initialDraftRef.current;
        if (saved) drawingRef.current.restoreStrokes(slotsRef.current[activeRef.current].strokes);
        // Restore once; subsequent updates are owned by the drawing canvas.
    }, []);
    useEffect(() => {
        if (!drawing.drawing) {
            onDraft?.({
                slots: slots.map((slot, index) =>
                    index === active ? { ...slot, strokes: drawingRef.current.getStrokes() } : slot,
                ),
                active,
            });
        }
    }, [slots, active, drawing.drawing, onDraft]);
    const blocked = readOnly || busy || drawing.drawing || slots[active].locked;
    const autoRecognizeSlot = (index: number) => autoRecognizeSlots?.[index] ?? language.autoRecognize;
    useInkUndo(drawing.undo, !blocked && drawing.count > 0);
    const complete = slots.every((slot, index) =>
        Boolean(slot.text || (index === active ? drawing.count > 0 : slot.strokes.length > 0)),
    );

    useEffect(() => {
        onReadyChange(!busy && !drawing.drawing && complete && engine.status === "ready");
    }, [busy, drawing.drawing, complete, engine.status, onReadyChange]);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            onReadyChange(true);
        };
    }, [onReadyChange]);

    const snapshot = () =>
        slotsRef.current.map((slot, index) =>
            index === activeRef.current ? { ...slot, strokes: drawing.getStrokes() } : { ...slot },
        );

    const recognizeSlot = async (slot: Slot) => {
        // Only actual strokes go into the model, with no target text or slot count.
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 300;
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, 300, 300);
        context.fillStyle = "#000";
        for (const stroke of slot.strokes) drawInkStroke(context, stroke);
        const image = language.prepareImage(context.getImageData(0, 0, 300, 300).data, 300, 300);
        if (!image) return null;
        const result = await engine.recognize(image);
        const unit = language.readUnit(result.text);
        if (unit === null) throw new Error("unit");
        return language.id === "ja" ? setJapaneseKanaSize(unit, slot.smallKana ?? false) : unit;
    };

    const recognizeIndex = async (index: number): Promise<string | null> => {
        if (pending.current) await pending.current;
        if (!mounted.current) return null;
        const slot = snapshot()[index];
        if (slot.text || slot.locked) return slot.text;
        if (!slot.strokes.length) return null;
        attempted.current.set(index, slot.revision);
        const request = (async () => {
            try {
                const text = await recognizeSlot(slot);
                if (!mounted.current || slotsRef.current[index].revision !== slot.revision) return null;
                updateSlots(
                    slotsRef.current.map((current, position) =>
                        position === index ? { ...current, text: text ?? "", strokes: slot.strokes } : current,
                    ),
                );
                if (!text && activeRef.current === index)
                    setWarning(
                        `Не удалось распознать один ${language.unitLabel}. Продолжите писать или исправьте рисунок.`,
                    );
                return text;
            } catch {
                if (
                    mounted.current &&
                    activeRef.current === index &&
                    slotsRef.current[index].revision === slot.revision
                ) {
                    setWarning(
                        `Не удалось распознать один ${language.unitLabel}. Продолжите писать или исправьте рисунок.`,
                    );
                }
                return null;
            }
        })();
        pending.current = request;
        try {
            return await request;
        } finally {
            if (pending.current === request) pending.current = null;
        }
    };

    const recognize = async (): Promise<string | null> => {
        if (busy || drawing.drawing) return null;
        setBusy(true);
        setWarning("");
        updateSlots(snapshot());
        try {
            if (pending.current) await pending.current;
            for (let index = 0; index < slotsRef.current.length; index++) {
                if (!mounted.current) return null;
                const slot = slotsRef.current[index];
                if (slot.locked || slot.text) continue;
                if (!(await recognizeIndex(index))) {
                    if (!mounted.current) return null;
                    activeRef.current = index;
                    setActive(index);
                    drawing.restoreStrokes(slotsRef.current[index].strokes);
                    return null;
                }
            }
            return mounted.current ? answerOf(slotsRef.current) : null;
        } finally {
            if (mounted.current) setBusy(false);
        }
    };

    useLayoutEffect(() => {
        const prepare = () => recognize();
        prepareSubmitRef.current = prepare;
        automatic.current = () => {
            if (readOnly || busy || drawing.drawing || pending.current || engine.status !== "ready") return;
            const candidates = snapshot();
            const dirty = (slot: Slot, index: number) =>
                autoRecognizeSlot(index) &&
                !slot.locked &&
                !slot.text &&
                slot.strokes.length > 0 &&
                attempted.current.get(index) !== slot.revision;
            const index = dirty(candidates[activeRef.current], activeRef.current)
                ? activeRef.current
                : candidates.findIndex(dirty);
            if (index >= 0) void recognizeIndex(index);
        };
        return () => {
            if (prepareSubmitRef.current === prepare) prepareSubmitRef.current = null;
        };
    });

    useEffect(() => {
        if (engine.status === "loading") attempted.current.clear();
        if (!language.autoRecognize && !autoRecognizeSlots?.some(Boolean)) return;
        if (readOnly || busy || drawing.drawing || engine.status !== "ready") return;
        const timer = window.setTimeout(() => automatic.current(), 500);
        return () => window.clearTimeout(timer);
    }, [revision, active, drawing.drawing, busy, readOnly, engine.status, language.autoRecognize, autoRecognizeSlots]);

    const selectSlot = (index: number) => {
        if (blocked || slots[index].locked || index === active) return;
        updateSlots(snapshot());
        activeRef.current = index;
        setActive(index);
        drawing.restoreStrokes(slotsRef.current[index].strokes);
        setWarning("");
    };

    const nextSlot = async () => {
        if (blocked) return;
        if (!language.autoRecognize) {
            if (engine.status !== "ready") return;
            setBusy(true);
            try {
                if (!(await recognizeIndex(activeRef.current)) || !mounted.current) return;
            } finally {
                if (mounted.current) setBusy(false);
            }
        }
        if (language.id === "ja") {
            updateSlots(snapshot().map((slot) => ({ ...slot, smallKana: false })));
        }
        const next = slotsRef.current.findIndex((slot, index) => index > active && !slot.locked);
        selectSlot(next < 0 ? slotsRef.current.findIndex((slot) => !slot.locked) : next);
    };

    const changeKanaSize = (smallKana: boolean) => {
        if (blocked) return;
        const revision = ++sequence.current;
        updateSlots(
            snapshot().map((slot, index) =>
                index === activeRef.current
                    ? { ...slot, smallKana, text: setJapaneseKanaSize(slot.text, smallKana), revision }
                    : slot,
            ),
        );
        setRevision(revision);
        setWarning("");
    };

    const insertSymbol = (text: string) => {
        if (blocked || engine.status !== "ready" || pending.current) return;
        drawing.clear();
        const revision = ++sequence.current;
        updateSlots(
            slotsRef.current.map((slot, index) =>
                index === activeRef.current ? { ...slot, text, strokes: [], revision, smallKana: false } : slot,
            ),
        );
        setWarning("");
        const next = slotsRef.current.findIndex(
            (slot, index) => index > activeRef.current && !slot.locked && !slot.text && !slot.strokes.length,
        );
        if (next >= 0) {
            activeRef.current = next;
            setActive(next);
            drawing.restoreStrokes(slotsRef.current[next].strokes);
        }
    };

    return (
        <div className="handwriting-answer">
            <div className={`handwriting-slots-result ${correctionAccepted ? "is-accepted" : ""}`}>
                <div
                    id="writing-answer"
                    className="handwriting-slots"
                    role="group"
                    aria-label={language.slotsLabel}
                    lang={language.id}
                >
                    {slots.map((slot, index) => (
                        <button
                            key={index}
                            type="button"
                            className={`handwriting-slot ${index === active ? "is-active" : ""} ${slot.locked ? "is-locked" : ""}`}
                            aria-label={`${language.slotLabel} ${index + 1}${slot.text ? `: ${slot.text}` : ""}`}
                            aria-pressed={index === active}
                            disabled={blocked || slot.locked}
                            onClick={() => selectSlot(index)}
                        >
                            {slot.text}
                            {!slot.text && (index === active ? drawing.count > 0 : slot.strokes.length > 0) && (
                                <span className="handwriting-slot-draft" aria-label="Есть рисунок" />
                            )}
                        </button>
                    ))}
                </div>
                {correctionAccepted && <HandwritingSuccessCheck label="Ответ исправлен верно" />}
            </div>
            <output className="visually-hidden" aria-label="Сформированный ответ" aria-live="polite">
                {answerOf(slots)}
            </output>
            <div className={`handwriting-workspace ${feedback ? "with-feedback" : ""}`}>
                {feedback && (
                    <div className="handwriting-comparison-panel" aria-live="polite">
                        {feedback}
                    </div>
                )}
                <div className="handwriting-canvas-surface">
                    <canvas
                        ref={drawing.canvasRef}
                        width={300}
                        height={300}
                        className="handwriting-canvas"
                        aria-label="Холст для одного символа"
                        {...(blocked && !drawing.drawing ? {} : drawing.events)}
                        aria-disabled={readOnly || busy || slots[active].locked}
                    />
                    <CanvasGuides />
                    {correction && !correctionAccepted && !slots[active].locked && correctionTargets?.[active] && (
                        <TracingGuide text={correctionTargets[active]} language={language.id} />
                    )}
                </div>
                <div className="handwriting-controls">
                    <div className="handwriting-toolbar" role="group" aria-label="Инструменты рисования">
                        <button
                            type="button"
                            className="handwriting-symbol-option handwriting-clear"
                            aria-label="Стереть"
                            title="Стереть"
                            onClick={drawing.clear}
                            disabled={blocked || (!drawing.count && !slots[active].text)}
                        >
                            <i className="bi bi-eraser" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            className="handwriting-symbol-option handwriting-undo"
                            aria-label="Отмена"
                            onClick={drawing.undo}
                            title="Отменить последнюю черту (Ctrl+Z / ⌘Z)"
                            disabled={blocked || !drawing.count}
                        >
                            <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
                        </button>
                        {language.id === "ja" && (
                            <div className="handwriting-symbol-controls">
                                <button
                                    type="button"
                                    className="handwriting-symbol-option handwriting-long-vowel"
                                    aria-label="Вставить знак долготы ー"
                                    title="Удлинение"
                                    disabled={blocked || engine.status !== "ready"}
                                    onClick={() => insertSymbol("ー")}
                                >
                                    <span>Удлинение</span>
                                    <span className="handwriting-long-vowel-symbol" aria-hidden="true">
                                        ー
                                    </span>
                                </button>
                                <label className="handwriting-symbol-option handwriting-small-kana" title="Маленькая буква">
                                    <input
                                        type="checkbox"
                                        className="visually-hidden"
                                        aria-label="Маленькая буква"
                                        checked={slots[active].smallKana ?? false}
                                        disabled={blocked || engine.status !== "ready"}
                                        onChange={(event) => changeKanaSize(event.target.checked)}
                                    />
                                    <span className="handwriting-small-kana-symbol" aria-hidden="true">ぁ</span>
                                </label>
                            </div>
                        )}
                    </div>
                    <div className="handwriting-navigation">
                        {slots.filter((slot) => !slot.locked).length > 1 && (
                            <button
                                type="button"
                                className="btn handwriting-next"
                                onClick={nextSlot}
                                disabled={
                                    blocked ||
                                    (!drawing.count && !slots[active].text) ||
                                    (!language.autoRecognize && engine.status !== "ready")
                                }
                            >
                                Дальше <i className="bi bi-arrow-right" aria-hidden="true" />
                            </button>
                        )}
                        {(complete || correctionAccepted) && action}
                    </div>
                </div>
            </div>
            {warning && (
                <p className="text-danger handwriting-warning" role="alert">
                    {warning}
                </p>
            )}
        </div>
    );
}
