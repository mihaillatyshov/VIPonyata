import { useEffect, useRef } from "react";

import styles from "./CanvasGuides.module.css";

export default function TracingGuide({ text, language }: { text: string; language: string }) {
    // Separate from the ink canvas: drawing, undo and recognition never read this layer.
    const canvasRef = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const context = canvasRef.current?.getContext("2d");
        if (!context) return;
        let cancelled = false;
        const family =
            language === "ko"
                ? '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'
                : '"Zen Maru Gothic", "Yu Gothic", "Hiragino Kaku Gothic ProN", sans-serif';
        const font = (size: number) => `${size}px ${family}`;
        const draw = () => {
            if (cancelled) return;
            context.clearRect(0, 0, 300, 300);
            context.font = font(220);
            const initial = context.measureText(text);
            const scale = Math.min(
                1,
                240 / Math.max(1, initial.actualBoundingBoxLeft + initial.actualBoundingBoxRight),
                220 / Math.max(1, initial.actualBoundingBoxAscent + initial.actualBoundingBoxDescent),
            );
            context.font = font(220 * scale);
            const metrics = context.measureText(text);
            // Center the visible ink bounds, not the font's em box or baseline.
            const x = (300 + metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2;
            const y = (300 + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
            context.fillStyle = "#000";
            context.fillText(text, x, y);
        };
        draw();
        void document.fonts
            .load(font(220), text)
            .then(draw)
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [text, language]);
    return (
        <canvas
            ref={canvasRef}
            className={`${styles.overlay} ${styles.tracing}`}
            width={300}
            height={300}
            aria-hidden="true"
            lang={language}
        />
    );
}
