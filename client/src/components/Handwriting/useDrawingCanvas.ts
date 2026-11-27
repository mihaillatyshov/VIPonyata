import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { drawInkStroke, type InkPoint } from "./inkStroke";

export function useDrawingCanvas(onChange: () => void) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const strokes = useRef<InkPoint[][]>([]);
    const activePointer = useRef<number | null>(null);
    const animationFrame = useRef<number | null>(null);
    const [count, setCount] = useState(0);
    const [drawing, setDrawing] = useState(false);

    const redraw = useCallback(() => {
        if (animationFrame.current !== null) {
            cancelAnimationFrame(animationFrame.current);
            animationFrame.current = null;
        }
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#000";
        for (const stroke of strokes.current) drawInkStroke(context, stroke);
    }, []);

    useEffect(() => {
        redraw();
        return () => {
            if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
        };
    }, [redraw]);

    const pointFromEvent = (event: PointerEvent): InkPoint => {
        const canvas = canvasRef.current!;
        const rect = canvas.getBoundingClientRect();
        return {
            x: Math.max(0, Math.min(canvas.width, ((event.clientX - rect.left) * canvas.width) / rect.width)),
            y: Math.max(0, Math.min(canvas.height, ((event.clientY - rect.top) * canvas.height) / rect.height)),
        };
    };

    const appendPoint = (event: PointerEvent) => {
        const stroke = strokes.current[strokes.current.length - 1];
        const point = pointFromEvent(event);
        const previous = stroke[stroke.length - 1];
        // Ignore stationary samples, keeping short strokes and real corners intact.
        if (point.x !== previous.x || point.y !== previous.y) stroke.push(point);
    };

    const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        if (!event.isPrimary || event.button !== 0 || activePointer.current !== null) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        activePointer.current = event.pointerId;
        strokes.current.push([pointFromEvent(event.nativeEvent)]);
        setCount(strokes.current.length);
        setDrawing(true);
        onChange();
        redraw();
    };

    const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        if (activePointer.current !== event.pointerId) return;
        event.preventDefault();
        const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length ? samples : [event.nativeEvent]) appendPoint(sample);
        if (animationFrame.current === null) animationFrame.current = requestAnimationFrame(redraw);
    };

    const finish = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        if (activePointer.current !== event.pointerId) return;
        if (event.type === "pointerup") {
            appendPoint(event.nativeEvent);
        }
        // Flush pending points on release/cancel before recognition or undo is enabled.
        redraw();
        activePointer.current = null;
        setDrawing(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    };

    const changeStrokes = (clear: boolean) => {
        if (activePointer.current !== null) return;
        if (clear) strokes.current = [];
        else strokes.current.pop();
        setCount(strokes.current.length);
        onChange();
        redraw();
    };

    return {
        canvasRef,
        count,
        drawing,
        getStrokes: () => strokes.current.map((stroke) => stroke.map((point) => ({ ...point }))),
        restoreStrokes: (value: InkPoint[][]) => {
            if (activePointer.current !== null) return;
            strokes.current = value.map((stroke) => stroke.map((point) => ({ ...point })));
            setCount(strokes.current.length);
            redraw();
        },
        clear: () => changeStrokes(true),
        undo: () => changeStrokes(false),
        events: {
            onPointerDown,
            onPointerMove,
            onPointerUp: finish,
            onPointerCancel: finish,
            onLostPointerCapture: finish,
        },
    };
}
