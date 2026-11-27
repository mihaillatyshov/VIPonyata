import { useCallback, useEffect, useState } from "react";

import type { TQuizletSessionWithQueue } from "api/quizlet";
import HandwritingExercise from "components/Handwriting/HandwritingExercise";
import { getHandwritingLanguage } from "components/Handwriting/languages";
import type { ReviewWritingProgress } from "components/Review/Writing/reviewWritingStorage";

import { getDrawingFields } from "../drawingModel";
import type { WritingExerciseSnapshot } from "../WritingExercise";
import type { QuizletSessionState } from "./useQuizletSession";

interface Snapshot {
    exercise?: WritingExerciseSnapshot;
    draft?: ReviewWritingProgress["draft"];
}

// Store the canvas and correction screen locally; answers and results live on the server.
export default function QuizletDrawingExercise({
    session,
    state,
}: {
    session: TQuizletSessionWithQueue;
    state: QuizletSessionState;
}) {
    const storageKey = `quizlet-drawing:${session.user_id}:${session.id}`;
    const [initial] = useState<Snapshot>(() => {
        try {
            const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
            if (!parsed || typeof parsed !== "object") return {};
            const ids = new Set(state.orderedSessionWords.map((word) => word.id));
            if (parsed.exercise?.feedback && !ids.has(parsed.exercise.feedback.word?.id)) return {};
            return parsed;
        } catch {
            return {};
        }
    });
    const [snapshot, setSnapshot] = useState(initial);
    const persist = useCallback((update: Partial<Snapshot>) => {
        setSnapshot((current) => ({ ...current, ...update }));
    }, []);
    useEffect(() => {
        try {
            localStorage.setItem(storageKey, JSON.stringify(snapshot));
        } catch {
            /* Canvas stays in memory. */
        }
    }, [snapshot, storageKey]);
    const saveExercise = useCallback((exercise: WritingExerciseSnapshot) => persist({ exercise }), [persist]);
    const saveDraft = useCallback((draft: NonNullable<Snapshot["draft"]>) => persist({ draft }), [persist]);
    const words = state.orderedSessionWords.map((word) => ({
        ...word,
        ru: getDrawingFields(word, session.drawing_mode).prompt,
    }));
    return (
        <HandwritingExercise
            initialSnapshot={initial.exercise}
            initialDraft={snapshot.draft}
            onSnapshot={saveExercise}
            onDraft={saveDraft}
            targets={Object.fromEntries(
                state.orderedSessionWords.map((word) => [word.id, getDrawingFields(word, session.drawing_mode).target]),
            )}
            language={getHandwritingLanguage("ja")!}
            instruction="нарисуй"
            words={words}
            queue={state.queue}
            totalWords={session.total_words}
            unresolvedCount={state.unresolvedCount}
            incorrectAnswers={session.incorrect_answers}
            elapsedSeconds={state.liveElapsedSeconds}
            onFinishTraining={state.endNow}
            onAnswer={state.submitWritingAnswer}
            onComplete={() => {
                try {
                    localStorage.removeItem(storageKey);
                } catch {
                    /* Optional local draft. */
                }
                void state.finishWriting();
            }}
        />
    );
}
