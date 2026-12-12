import { TTeacherAssessmentDictation } from "models/Activity/Items/TAssessmentItems";

export function editDictationTimeline(
    data: TTeacherAssessmentDictation,
    startMs: number,
    endMs: number,
    keep: boolean,
): Pick<TTeacherAssessmentDictation, "segments" | "meta_scripts"> {
    const mapTime = keep
        ? (time: number) => Math.max(0, Math.min(endMs, time) - startMs)
        : (time: number) => time - Math.max(0, Math.min(endMs, time) - startMs);
    const segments = data.segments
        .map((segment) => ({
            ...segment,
            startMs: mapTime(segment.startMs),
            endMs: mapTime(segment.endMs),
        }))
        .filter((segment) => segment.endMs > segment.startMs);
    return {
        segments,
        meta_scripts: Object.fromEntries(segments.map(({ id }) => [id, data.meta_scripts[id] ?? ""])),
    };
}
