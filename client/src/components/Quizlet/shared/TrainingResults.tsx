import type { ReactNode } from "react";

import styles from "./TrainingResults.module.css";

interface Props {
    title: string;
    correct: number;
    incorrect: number;
    skipped: number;
    total: number;
    elapsed: number;
    retryCount: number;
    details: ReactNode;
    onRetryRemaining?: () => void;
    onRetryIncorrect?: () => void;
    onRetryAll?: () => void;
    onFinish?: () => void;
    finishLabel: string;
}

export default function TrainingResults({
    title,
    correct,
    incorrect,
    skipped,
    total,
    elapsed,
    retryCount,
    details,
    onRetryRemaining,
    onRetryIncorrect,
    onRetryAll,
    onFinish,
    finishLabel,
}: Props) {
    const percent = total ? Math.round((correct / total) * 100) : 0;
    const segments = [
        { count: correct, color: "#b9cd9b", offset: 0 },
        { count: incorrect, color: "#d597a7", offset: correct },
        { count: skipped, color: "#ead98e", offset: correct + incorrect },
    ];

    return (
        <section className={styles.card} aria-labelledby="training-results-title">
            <h2 id="training-results-title" className={styles.title}>
                {title} <span aria-hidden="true">🎉</span>
            </h2>
            <div className={`${styles.summary} ${retryCount === 0 ? styles.onlyChart : ""}`}>
                <div className={styles.circle} role="group" aria-label="Результат тренировки">
                    <svg className={styles.chart} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
                        <circle cx="100" cy="100" r="92" fill="none" stroke="#eeedf2" strokeWidth="12" />
                        {segments
                            .filter((segment) => segment.count > 0)
                            .map((segment) => (
                                <circle
                                    key={segment.color}
                                    cx="100"
                                    cy="100"
                                    r="92"
                                    fill="none"
                                    stroke={segment.color}
                                    strokeWidth="12"
                                    pathLength="100"
                                    strokeDasharray={`${(segment.count / total) * 100} ${100 - (segment.count / total) * 100}`}
                                    strokeDashoffset={-(segment.offset / total) * 100}
                                    transform="rotate(-90 100 100)"
                                />
                            ))}
                    </svg>
                    <div className={styles.circleContent}>
                        <div className={styles.score}>
                            <strong className={styles.percentage}>{percent}%</strong>
                            <span>Верно с первого раза</span>
                        </div>
                        <dl className={styles.stats}>
                            <div className={styles.correct}>
                                <dt>Верно</dt>
                                <dd>{correct}</dd>
                            </div>
                            <div className={styles.incorrect}>
                                <dt>Ошибки</dt>
                                <dd>{incorrect}</dd>
                            </div>
                            <div className={styles.skipped}>
                                <dt>Осталось</dt>
                                <dd>{skipped}</dd>
                            </div>
                        </dl>
                        <div className={styles.time} aria-label="Время тренировки">
                            <i className="bi bi-clock" aria-hidden="true" />
                            <span>
                                {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                            </span>
                        </div>
                    </div>
                </div>
                {details}
            </div>
            {(onRetryRemaining || onRetryIncorrect || onRetryAll || onFinish) && (
                <div className={styles.actions}>
                    {skipped > 0 && onRetryRemaining && (
                        <button type="button" className={styles.secondary} onClick={onRetryRemaining}>
                            Повторить оставшееся ({skipped})
                        </button>
                    )}
                    {retryCount > 0 && onRetryIncorrect && (
                        <button type="button" className={styles.primary} onClick={onRetryIncorrect}>
                            Повторить ошибки ({retryCount})
                        </button>
                    )}
                    <div className={styles.bottomActions}>
                        {onRetryAll && (
                            <button type="button" className={styles.outline} onClick={onRetryAll}>
                                Повторить все
                            </button>
                        )}
                        {onFinish && (
                            <button type="button" className={styles.outline} onClick={onFinish}>
                                {finishLabel}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
