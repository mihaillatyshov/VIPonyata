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
    const stats = [
        { label: "Помню сразу", value: summary.easy, className: styles.correct },
        { label: "Частично", value: summary.partial, className: styles.skipped },
        { label: "Забыла", value: summary.forgot, className: styles.incorrect },
        { label: "Не повторено", value: summary.notReviewed, className: styles.skipped },
    ];

    return (
        <section className={styles.card} aria-labelledby="review-results-title">
            <h2 id="review-results-title" className={styles.title}>
                Результаты <span aria-hidden="true">🎉</span>
            </h2>
            <dl className={`${styles.stats} ${styles.reviewStats}`}>
                {stats.map((stat) => (
                    <div key={stat.label} className={stat.className}>
                        <dt>{stat.label}</dt>
                        <dd>{stat.value}</dd>
                    </div>
                ))}
            </dl>
            <div className={styles.time} aria-label="Время тренировки">
                <i className="bi bi-clock" aria-hidden="true" />
                <span>
                    {Math.floor(session.elapsedSeconds / 60)}:{String(session.elapsedSeconds % 60).padStart(2, "0")}
                </span>
            </div>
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
        </section>
    );
};

export default ReviewTrainingResults;
