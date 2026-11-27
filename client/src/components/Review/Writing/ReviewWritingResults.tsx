import ReviewWritingMistakes from "./ReviewWritingMistakes";
import { getReviewWritingStats, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";
import styles from "./ReviewWritingResults.module.css";

interface Props {
    words: ReviewWritingWord[];
    answers: ReviewWritingAnswer[];
    elapsed: number;
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingResults({ words, answers, elapsed, onRestart, onSetup }: Props) {
    const stats = getReviewWritingStats(words, answers);
    const answered = new Set(answers.map((answer) => answer.wordId));
    const remaining = words.filter((word) => !answered.has(word.id));
    const total = words.length;
    const percent = total ? Math.round((stats.correct / total) * 100) : 0;
    const segments = [
        { count: stats.correct, color: "#b9cd9b", offset: 0 },
        { count: stats.incorrect, color: "#d597a7", offset: stats.correct },
        { count: stats.skipped, color: "#ead98e", offset: stats.correct + stats.incorrect },
    ];

    return (
        <section className={styles.card} aria-labelledby="writing-results-title">
            <h2 id="writing-results-title" className={styles.title}>
                Результаты · письмо <span aria-hidden="true">🎉</span>
            </h2>
            <div className={`${styles.summary} ${stats.retry.length === 0 ? styles.onlyChart : ""}`}>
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
                                <dd>{stats.correct}</dd>
                            </div>
                            <div className={styles.incorrect}>
                                <dt>Ошибки</dt>
                                <dd>{stats.incorrect}</dd>
                            </div>
                            <div className={styles.skipped}>
                                <dt>Осталось</dt>
                                <dd>{stats.skipped}</dd>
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
                {stats.retry.length > 0 && <ReviewWritingMistakes words={stats.retry} answers={answers} />}
            </div>
            <div className={styles.actions}>
                <button
                    type="button"
                    className={styles.secondary}
                    disabled={remaining.length === 0}
                    onClick={() => onRestart(remaining)}
                >
                    Повторить оставшееся ({remaining.length})
                </button>
                <button
                    type="button"
                    className={styles.primary}
                    disabled={stats.retry.length === 0}
                    onClick={() => onRestart(stats.retry)}
                >
                    Повторить ошибки ({stats.retry.length})
                </button>
                <div className={styles.bottomActions}>
                    <button type="button" className={styles.outline} onClick={() => onRestart(words)}>
                        Повторить все
                    </button>
                    <button type="button" className={styles.outline} onClick={onSetup}>
                        К выбору словарей
                    </button>
                </div>
            </div>
        </section>
    );
}
