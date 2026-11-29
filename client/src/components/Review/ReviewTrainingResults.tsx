import ReviewResults, { type ReviewResultStat } from "./ReviewResults";
import { getTrainingResultSummary, TrainingSession } from "./reviewTraining";

import styles from "components/Quizlet/shared/TrainingResults.module.css";

interface ReviewTrainingResultsProps {
    session: TrainingSession;
    memoryStateError: string | null;
    onRepeatForgotten: () => void;
    onRepeatAll: () => void;
    onReset: () => void;
}

const ReviewTrainingResults = ({
    session,
    memoryStateError,
    onRepeatForgotten,
    onRepeatAll,
    onReset,
}: ReviewTrainingResultsProps) => {
    const summary = getTrainingResultSummary(session);
    const stats: ReviewResultStat[] = [
        { label: "Забыла", count: summary.forgot, tone: "incorrect" },
        { label: "Частично", count: summary.partial, tone: "partial" },
        { label: "Помню сразу", count: summary.easy, tone: "correct" },
        { label: "Не повторено", count: summary.notReviewed, tone: "remaining" },
    ];

    return (
        <ReviewResults
            titleId="review-results-title"
            title={
                <>
                    Результаты <span aria-hidden="true">🎉</span>
                </>
            }
            stats={stats}
            elapsed={session.elapsedSeconds}
            timeLabel="Время тренировки"
        >
            <div className={styles.actions}>
                <button
                    type="button"
                    className={styles.primary}
                    disabled={summary.forgottenIdsCount === 0}
                    onClick={onRepeatForgotten}
                >
                    Повторить забытое
                </button>
                <div className={styles.bottomActions}>
                    <button type="button" className={styles.outline} onClick={onRepeatAll}>
                        Повторить всё
                    </button>
                    <button type="button" className={styles.outline} onClick={onReset}>
                        К выбору топиков
                    </button>
                </div>
            </div>
            {memoryStateError && <div className="alert alert-warning mt-3 mb-0">{memoryStateError}</div>}
        </ReviewResults>
    );
};

export default ReviewTrainingResults;
