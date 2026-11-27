import { getStroke } from "perfect-freehand";

export type InkPoint = { x: number; y: number };
export const INK_SIZE = 6;

export function drawInkStroke(context: CanvasRenderingContext2D, points: InkPoint[]) {
    if (!points.length) return;
    context.beginPath();
    if (points.length === 1) {
        context.arc(points[0].x, points[0].y, INK_SIZE / 2, 0, Math.PI * 2);
    } else {
        const outline = getStroke(points, {
            size: INK_SIZE,
            // Neither physical pressure nor velocity should change the line width.
            thinning: 0,
            simulatePressure: false,
            // Small corrections only: Hangul corners, hooks and gaps are meaningful.
            smoothing: 0.35,
            streamline: 0.2,
            start: { cap: true, taper: 0 },
            end: { cap: true, taper: 0 },
            // Anchor the live tip too; lifting a pen must not move the endpoint.
            last: true,
        });
        if (!outline.length) return;
        const first = outline[0];
        const last = outline[outline.length - 1];
        context.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2);
        for (let i = 0; i < outline.length; i++) {
            const point = outline[i];
            const next = outline[(i + 1) % outline.length];
            context.quadraticCurveTo(point[0], point[1], (point[0] + next[0]) / 2, (point[1] + next[1]) / 2);
        }
    }
    context.closePath();
    context.fill();
}
