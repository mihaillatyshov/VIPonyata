import { useEffect, useRef, useState } from "react";

import type { WritingInputProps } from "components/Quizlet/WritingExercise";

import CanvasGuides from "./CanvasGuides";
import type { HandwritingLanguage } from "./languages";
import { useDrawingCanvas } from "./useDrawingCanvas";
import { useRecognition } from "./useRecognition";

interface Props extends WritingInputProps {
    language: HandwritingLanguage;
    engine: ReturnType<typeof useRecognition>;
}

export default function HandwritingAnswer({ value, onChange, readOnly, onReadyChange, language, engine }: Props) {
    const [warning, setWarning] = useState("");
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const mounted = useRef(true);
    const drawing = useDrawingCanvas(() => setWarning(""));
    const blocked = readOnly || busy || drawing.drawing;

    useEffect(() => {
        onReadyChange(!busy && !drawing.drawing && drawing.count === 0);
    }, [busy, drawing.drawing, drawing.count, onReadyChange]);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            onReadyChange(true);
        };
    }, [onReadyChange]);

    const appendSymbol = async () => {
        if (blocked || pending.current || engine.status !== "ready") return;
        const canvas = drawing.canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;
        const image = language.prepareImage(
            context.getImageData(0, 0, canvas.width, canvas.height).data,
            canvas.width,
            canvas.height,
        );
        if (!image) {
            setWarning("Сначала напишите символ на холсте.");
            return;
        }
        pending.current = true;
        setBusy(true);
        setWarning("");
        try {
            const result = await engine.recognize(image);
            if (!mounted.current) return;
            const unit = language.readUnit(result.text);
            if (unit === null) {
                setWarning(`Не удалось распознать один ${language.unitLabel}. Перепишите символ и попробуйте снова.`);
                return;
            }
            onChange(value + unit);
            drawing.clear();
        } catch {
            if (mounted.current) setWarning("Не удалось распознать символ. Рисунок сохранён — попробуйте ещё раз.");
        } finally {
            pending.current = false;
            if (mounted.current) setBusy(false);
        }
    };

    const removeLast = () => {
        const units = Array.from(
            new Intl.Segmenter(language.id, { granularity: "grapheme" }).segment(value),
            ({ segment }) => segment,
        );
        onChange(units.slice(0, -1).join(""));
    };

    return (
        <div className="handwriting-answer">
            <output
                id="writing-answer"
                className="handwriting-answer-line"
                lang={language.id}
                aria-label="Сформированный ответ"
                aria-live="polite"
            >
                {value || <span className="handwriting-answer-placeholder">Здесь появится ваш ответ</span>}
            </output>
            {!readOnly && (
                <>
                    <div className="handwriting-answer-actions">
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={removeLast}
                            disabled={blocked || !value}
                        >
                            {language.deleteUnitLabel}
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => {
                                onChange("");
                                drawing.clear();
                            }}
                            disabled={blocked || (!value && !drawing.count)}
                        >
                            Очистить ответ
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => onChange(value + " ")}
                            disabled={blocked || !value || value.endsWith(" ")}
                        >
                            Пробел
                        </button>
                    </div>
                    <p className="handwriting-hint">
                        Один {language.unitLabel} на холсте. Добавьте его в ответ кнопкой «Следующий символ».
                    </p>
                    <div className="handwriting-canvas-surface">
                        <canvas
                            ref={drawing.canvasRef}
                            width={300}
                            height={300}
                            className="handwriting-canvas"
                            aria-label="Холст для одного символа"
                            {...(blocked && !drawing.drawing ? {} : drawing.events)}
                            aria-disabled={readOnly || busy}
                        />
                        <CanvasGuides />
                    </div>
                    <div className="handwriting-answer-actions">
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={drawing.clear}
                            disabled={blocked || !drawing.count}
                        >
                            Очистить холст
                        </button>
                        <button
                            type="button"
                            className="btn btn-outline-secondary"
                            onClick={drawing.undo}
                            disabled={blocked || !drawing.count}
                        >
                            Отменить черту
                        </button>
                        <button
                            type="button"
                            className="btn btn-violet"
                            onClick={appendSymbol}
                            disabled={blocked || !drawing.count || engine.status !== "ready"}
                        >
                            {busy ? "Распознаём…" : "Следующий символ"}
                        </button>
                    </div>
                    {drawing.count > 0 && !busy && (
                        <p className="handwriting-hint">
                            Добавьте нарисованный символ в ответ или очистите холст перед проверкой.
                        </p>
                    )}
                    {warning && (
                        <p className="text-danger" role="alert">
                            {warning}
                        </p>
                    )}
                </>
            )}
        </div>
    );
}
