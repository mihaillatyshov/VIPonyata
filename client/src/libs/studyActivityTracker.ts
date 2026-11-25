const SAVE_INTERVAL_MS = 10_000;
const SAMPLE_INTERVAL_MS = 1_000;

export type StudyActivityKind = "assessment" | "homework" | "quizlet";

/** Batches real interactions; reading and background requests never extend activity. */
export const createStudyActivityTracker = (kind: StudyActivityKind, attemptId?: number) => {
    let pending: number[] = [];
    let inFlight: Promise<void> | null = null;
    let lastSample = 0;
    const url = `/api/study-activity/${kind}/${attemptId}`;
    const flush = (): Promise<void> => {
        if (attemptId === undefined) return Promise.resolve();
        if (inFlight !== null) return inFlight.then(flush);
        if (pending.length === 0) return Promise.resolve();
        const batch = pending.slice(0, 1000);
        inFlight = fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ timestamps: batch, sent_at: Date.now() / 1000 }),
            keepalive: true,
        })
            .then((response) => {
                if (!response.ok) throw new Error("Could not save study activity");
                pending = pending.slice(batch.length);
            })
            .finally(() => {
                inFlight = null;
            });
        return inFlight.then(flush);
    };
    return {
        flush,
        flushOnLeave: () => {
            // A pending request must not delay the last snapshot until after page teardown.
            if (attemptId === undefined || pending.length === 0) return;
            void fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ timestamps: pending.slice(0, 1000), sent_at: Date.now() / 1000 }),
                keepalive: true,
            }).catch(() => undefined);
        },
        record: () => {
            if (attemptId === undefined) return;
            const now = Date.now();
            if (now - lastSample < SAMPLE_INTERVAL_MS) return;
            const wasIdle = now - lastSample > SAVE_INTERVAL_MS;
            lastSample = now;
            pending.push(now / 1000);
            if (wasIdle) void flush().catch(() => undefined);
        },
    };
};
