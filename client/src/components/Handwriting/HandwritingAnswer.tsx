import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { WritingInputProps } from "components/Quizlet/WritingExercise";

import CanvasGuides from "./CanvasGuides";
import HandwritingSuccessCheck from "./HandwritingSuccessCheck";
import { drawInkStroke, type InkPoint } from "./inkStroke";
import type { HandwritingLanguage } from "./languages";
import { useDrawingCanvas } from "./useDrawingCanvas";
import { useRecognition } from "./useRecognition";

interface Props extends WritingInputProps {
    language: HandwritingLanguage;
    engine: ReturnType<typeof useRecognition>;
    slotCount: number;
}

type Slot = { text: string; strokes: InkPoint[][]; locked: boolean };
const answerOf = (slots: Slot[]) => slots.map((slot) => slot.text).join("");

export default function HandwritingAnswer({
    onChange,
    readOnly,
    onReadyChange,
    language,
    engine,
    slotCount,
    action,
    prepareSubmitRef,
    correctionAccepted,
    correctionSlots,
}: Props) {
    const [slots, setSlots] = useState<Slot[]>(() =>
        correctionSlots
            ? correctionSlots.map((text) => ({ text: text ?? "", strokes: [], locked: text !== null }))
            : Array.from({ length: slotCount }, () => ({ text: "", strokes: [], locked: false })),
    );
    const [active, setActive] = useState(() =>
        Math.max(
            0,
            slots.findIndex((slot) => !slot.locked),
        ),
    );
    const [warning, setWarning] = useState("");
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const mounted = useRef(true);
    const drawing = useDrawingCanvas(() => {
        setWarning("");
        // Changed ink must be recognized again; other syllables remain untouched.
        const updated = slots.map((slot, index) =>
            index === active ? { ...slot, text: "", strokes: drawing.getStrokes() } : slot,
        );
        setSlots(updated);
        onChange(answerOf(updated));
    });
    const blocked = readOnly || busy || drawing.drawing || slots[active].locked;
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
        slots.map((slot, index) => (index === active ? { ...slot, strokes: drawing.getStrokes() } : { ...slot }));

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
        return unit;
    };

    const recognize = async (all: boolean): Promise<string | null> => {
        if (pending.current || drawing.drawing || engine.status !== "ready") return null;
        pending.current = true;
        setBusy(true);
        setWarning("");
        const updated = snapshot();
        try {
            for (let index = 0; index < updated.length; index++) {
                const slot = updated[index];
                if ((!all && index !== active) || slot.text || !slot.strokes.length) continue;
                try {
                    slot.text = (await recognizeSlot(slot)) ?? "";
                    if (!slot.text) throw new Error("empty");
                } catch (error) {
                    if (mounted.current) {
                        setActive(index);
                        drawing.restoreStrokes(slot.strokes);
                    }
                    throw error;
                }
                if (!mounted.current) return null;
            }
            if (!mounted.current) return null;
            setSlots(updated);
            const answer = answerOf(updated);
            onChange(answer);
            if (!all) {
                const next = updated.findIndex((slot, index) => index > active && !slot.locked);
                const nextIndex = next < 0 ? updated.findIndex((slot) => !slot.locked) : next;
                setActive(nextIndex);
                drawing.restoreStrokes(updated[nextIndex].strokes);
            }
            return answer;
        } catch {
            if (mounted.current) {
                setSlots(updated);
                onChange(answerOf(updated));
                setWarning(`Не удалось распознать один ${language.unitLabel}. Исправьте рисунок и попробуйте снова.`);
            }
            return null;
        } finally {
            pending.current = false;
            if (mounted.current) setBusy(false);
        }
    };

    useLayoutEffect(() => {
        const prepare = () => recognize(true);
        prepareSubmitRef.current = prepare;
        return () => {
            if (prepareSubmitRef.current === prepare) prepareSubmitRef.current = null;
        };
    });

    const selectSlot = (index: number) => {
        if (blocked || slots[index].locked || index === active) return;
        setSlots(snapshot());
        setActive(index);
        drawing.restoreStrokes(slots[index].strokes);
        setWarning("");
    };

    return (
        <div className="handwriting-answer">
            <div className={`handwriting-slots-result ${correctionAccepted ? "is-accepted" : ""}`}>
                <div
                    id="writing-answer"
                    className="handwriting-slots"
                    role="group"
                    aria-label="Слоги ответа"
                    lang={language.id}
                >
                    {slots.map((slot, index) => (
                        <button
                            key={index}
                            type="button"
                            className={`handwriting-slot ${index === active ? "is-active" : ""} ${slot.locked ? "is-locked" : ""}`}
                            aria-label={`Слог ${index + 1}${slot.text ? `: ${slot.text}` : ""}`}
                            aria-pressed={index === active}
                            disabled={blocked || slot.locked}
                            onClick={() => selectSlot(index)}
                        >
                            {slot.text || <span className="handwriting-slot-placeholder">—</span>}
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
            <div className="handwriting-workspace">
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
                </div>
                <div className="handwriting-controls">
                    <button
                        type="button"
                        className="btn btn-outline-secondary handwriting-clear"
                        onClick={drawing.clear}
                        disabled={blocked || !drawing.count}
                    >
                        <i className="bi bi-eraser" aria-hidden="true" /> Очистить
                    </button>
                    <button
                        type="button"
                        className="btn btn-outline-secondary handwriting-undo"
                        onClick={drawing.undo}
                        disabled={blocked || !drawing.count}
                    >
                        <i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> Отменить
                    </button>
                    {slots.filter((slot) => !slot.locked).length > 1 && (
                        <button
                            type="button"
                            className="btn handwriting-next"
                            onClick={() => void recognize(false)}
                            disabled={blocked || !drawing.count || engine.status !== "ready"}
                        >
                            {busy ? "Распознаём…" : "Следующий"}
                        </button>
                    )}
                    {(complete || correctionAccepted) && action}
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
