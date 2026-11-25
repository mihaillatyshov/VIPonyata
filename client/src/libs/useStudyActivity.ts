import { useCallback, useEffect, useMemo, type SyntheticEvent } from "react";

import { createStudyActivityTracker, type StudyActivityKind } from "./studyActivityTracker";

const SAVE_INTERVAL_MS = 10_000;

/** Report actual exercise interactions, never focus, mouse movement or autosaves. */
export const useStudyActivity = (kind: StudyActivityKind, attemptId?: number) => {
    const tracker = useMemo(() => createStudyActivityTracker(kind, attemptId), [kind, attemptId]);

    useEffect(() => {
        const persist = () => {
            void tracker.flush().catch(() => undefined);
        };
        const onVisibilityChange = () => {
            if (document.visibilityState === "hidden") tracker.flushOnLeave();
        };
        const interval = window.setInterval(persist, SAVE_INTERVAL_MS);
        window.addEventListener("pagehide", tracker.flushOnLeave);
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => {
            persist();
            window.clearInterval(interval);
            window.removeEventListener("pagehide", tracker.flushOnLeave);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }, [tracker]);

    const record = useCallback(
        (event: SyntheticEvent) => {
            if (event.nativeEvent.isTrusted) tracker.record();
        },
        [tracker],
    );
    return {
        interactionProps: {
            onClickCapture: record,
            onInputCapture: record,
            onKeyDownCapture: record,
            onDropCapture: record,
            onPointerUpCapture: record,
        },
        flush: tracker.flush,
    };
};
