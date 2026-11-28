import { useCallback, useState, type ComponentProps } from "react";

import WritingExercise, { type WritingExerciseSnapshot } from "components/Quizlet/WritingExercise";
import ReviewWritingFeedback from "components/Review/Writing/ReviewWritingFeedback";
import {
    getReviewWritingAutoRecognizeSlots,
    getReviewWritingPrefilledSlots,
    getReviewWritingSlotCount,
} from "components/Review/Writing/reviewWritingModel";
import type { ReviewWritingProgress } from "components/Review/Writing/reviewWritingStorage";

import HandwritingAnswer, { type HandwritingDraft } from "./HandwritingAnswer";
import { type HandwritingLanguage } from "./languages";
import { useRecognition } from "./useRecognition";

import "components/Review/Writing/ReviewWriting.css";

type Props = Omit<ComponentProps<typeof WritingExercise>, "language" | "renderInput" | "renderFeedback"> & {
    language: HandwritingLanguage;
    targets: Record<number, string>;
    initialDraft?: ReviewWritingProgress["draft"];
    onDraft?: (snapshot: NonNullable<ReviewWritingProgress["draft"]>) => void;
};

export default function HandwritingExercise({
    initialSnapshot: initialExercise,
    onSnapshot: onExercise,
    initialDraft,
    onDraft,
    targets,
    language,
    ...props
}: Props) {
    const engine = useRecognition(language.id);
    const [feedbackWordId, setFeedbackWordId] = useState(initialExercise?.feedback?.word.id);
    const saveExercise = useCallback(
        (snapshot: WritingExerciseSnapshot) => {
            setFeedbackWordId(snapshot.feedback?.word.id);
            onExercise?.(snapshot);
        },
        [onExercise],
    );
    const currentWord = props.words.find((word) => word.id === (feedbackWordId ?? props.queue[0]));
    const feedbackBesideCanvas = getReviewWritingSlotCount(targets[currentWord?.id ?? -1] ?? "", language.id) <= 3;
    return (
        <div className="quizlet-session-shell review-handwriting">
            <WritingExercise
                {...props}
                initialSnapshot={initialExercise}
                onSnapshot={saveExercise}
                language={language.id}
                validateInput={() => null}
                correctionPrompt="Напиши правильно"
                feedbackInInput={feedbackBesideCanvas}
                renderFeedback={(comparison) => (
                    <ReviewWritingFeedback {...comparison} language={language.id} stacked={feedbackBesideCanvas} />
                )}
                renderInput={(props) => (
                    <PersistedHandwritingAnswer
                        key={`${props.wordId}:${props.correctionSlots ? "correction" : "answer"}`}
                        {...props}
                        language={language}
                        engine={engine}
                        initialDraft={initialDraft}
                        onSaveDraft={onDraft}
                        autoRecognizeSlots={
                            props.autoRecognizeSlots ??
                            getReviewWritingAutoRecognizeSlots(targets[props.wordId] ?? "", language.id)
                        }
                        slotCount={getReviewWritingSlotCount(targets[props.wordId] ?? "", language.id)}
                        prefilledSlots={getReviewWritingPrefilledSlots(
                            props.correctionTargets?.join("") ?? targets[props.wordId] ?? "",
                            language.id,
                        )}
                    />
                )}
            />
            {engine.status !== "ready" && (
                <div className="writing-footer handwriting-model-status" role="status">
                    {engine.status === "loading" && "Загружаем модель распознавания…"}
                    {engine.status === "recognizing" && "Распознаём символ…"}
                    {engine.status === "error" && (
                        <>
                            <p className="text-danger">Не удалось запустить распознавание. Ваш рисунок сохранён.</p>
                            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={engine.retry}>
                                Повторить загрузку модели
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
}

function PersistedHandwritingAnswer({
    initialDraft,
    onSaveDraft,
    ...props
}: Omit<Parameters<typeof HandwritingAnswer>[0], "initialDraft" | "onDraft"> & {
    initialDraft?: ReviewWritingProgress["draft"];
    onSaveDraft?: (snapshot: NonNullable<ReviewWritingProgress["draft"]>) => void;
}) {
    const correction = props.correctionSlots !== null;
    const onDraft = useCallback(
        (drawing: HandwritingDraft) => {
            onSaveDraft?.({ wordId: props.wordId, correction, drawing });
        },
        [props.wordId, correction, onSaveDraft],
    );
    return (
        <HandwritingAnswer
            {...props}
            initialDraft={
                initialDraft?.wordId === props.wordId && initialDraft.correction === correction
                    ? initialDraft.drawing
                    : undefined
            }
            onDraft={onDraft}
        />
    );
}
