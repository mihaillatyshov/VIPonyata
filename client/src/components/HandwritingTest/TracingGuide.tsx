import { useEffect, useRef } from "react";

import styles from "./HandwritingTest.module.css";

export default function TracingGuide({ text, width }: { text: string; width: number }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;
        let cancelled = false;
        const draw = () => {
            if (cancelled) return;
            context.clearRect(0, 0, width, 300);
            const font = (size: number) =>
                `${size}px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
            context.font = font(220);
            let metrics = context.measureText(text);
            const textWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
            const textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
            const scale = Math.min(1, (width - 60) / Math.max(1, textWidth), 220 / Math.max(1, textHeight));
            context.font = font(220 * scale);
            metrics = context.measureText(text);
            const x =
                (width - metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2 +
                metrics.actualBoundingBoxLeft;
            const y = (300 + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
            // Translucent black stays black over user ink and gray over white.
            // This display-only canvas is never read by the recognition pipeline.
            context.fillStyle = "rgba(0, 0, 0, 0.16)";
            context.fillText(text, x, y);
        };
        draw();
        void document.fonts.ready.then(draw);
        return () => {
            cancelled = true;
        };
    }, [text, width]);

    return <canvas ref={canvasRef} width={width} height={300} className={styles.tracingGuide} aria-hidden="true" />;
}
