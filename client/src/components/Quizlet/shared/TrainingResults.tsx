import type { CSSProperties, ReactNode } from "react";

import styles from "./TrainingResults.module.css";
import motion from "./TrainingResultsAnimation.module.css";

const FILL_MS = 350;
const POP_MS = 400;
const STEP_MS = FILL_MS + POP_MS;
const PARTICLES = [
    [28, 0],
    [20, -22],
    [0, -30],
    [-22, -20],
    [-30, 0],
    [-20, 22],
    [0, 28],
    [22, 20],
];

function segmentTiming(index: number): CSSProperties {
    return {
        "--draw-delay": `${index * STEP_MS}ms`,
        "--pop-delay": `${index * STEP_MS + FILL_MS}ms`,
    } as CSSProperties;
}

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
        { count: correct, color: "#b9cd9b", offset: 0, tone: "correct", label: "Верно" },
        { count: incorrect, color: "#d597a7", offset: correct, tone: "incorrect", label: "Ошибки" },
        { count: skipped, color: "#ead98e", offset: correct + incorrect, tone: "skipped", label: "Осталось" },
    ];
    const visibleSegments = segments.filter((segment) => segment.count > 0 && total > 0);

    return (
        <section className={styles.card} aria-labelledby="training-results-title">
            <h2 id="training-results-title" className={styles.title}>
                {title} <span aria-hidden="true">🎉</span>
            </h2>
            <div className={`${styles.summary} ${retryCount === 0 ? styles.onlyChart : ""}`}>
                <div
                    className={styles.circle}
                    role="group"
                    aria-label="Результат тренировки"
                    style={{ "--finish-delay": `${visibleSegments.length * STEP_MS}ms` } as CSSProperties}
                >
                    <svg
                        className={`${styles.chart} ${motion.chart}`}
                        viewBox="0 0 200 200"
                        aria-hidden="true"
                        focusable="false"
                    >
                        <circle cx="100" cy="100" r="92" fill="none" stroke="#eeedf2" strokeWidth="12" />
                        <g transform="rotate(-90 100 100)">
                            {visibleSegments.map((segment, index) => (
                                <g key={segment.tone} className={motion.arcBounce} style={segmentTiming(index)}>
                                    <circle
                                        className={motion.arc}
                                        cx="100"
                                        cy="100"
                                        r="92"
                                        fill="none"
                                        stroke={segment.color}
                                        strokeWidth="12"
                                        pathLength="100"
                                        strokeDasharray={`${(segment.count / total) * 100} 100`}
                                        strokeDashoffset={-(segment.offset / total) * 100}
                                        style={{ "--arc-length": (segment.count / total) * 100 } as CSSProperties}
                                    />
                                </g>
                            ))}
                        </g>
                        {visibleSegments.length > 0 && (
                            <circle
                                className={motion.shimmer}
                                cx="100"
                                cy="100"
                                r="92"
                                fill="none"
                                stroke="#fff"
                                strokeOpacity="0.5"
                                strokeWidth="10"
                                strokeLinecap="round"
                                pathLength="100"
                                strokeDasharray="12 100"
                            />
                        )}
                    </svg>
                    <div className={styles.circleContent}>
                        <div className={styles.score}>
                            <strong
                                className={`${styles.percentage} ${visibleSegments.length ? motion.percentage : ""}`}
                            >
                                {percent}%
                            </strong>
                            <span>Верно с первого раза</span>
                        </div>
                        <dl className={styles.stats}>
                            {segments.map((segment) => {
                                const animationIndex = visibleSegments.findIndex(({ tone }) => tone === segment.tone);
                                return (
                                    <div
                                        key={segment.tone}
                                        className={styles[segment.tone]}
                                        style={animationIndex >= 0 ? segmentTiming(animationIndex) : undefined}
                                    >
                                        <dt>{segment.label}</dt>
                                        <dd className={motion.stat}>
                                            <span className={animationIndex >= 0 ? motion.count : undefined}>
                                                {segment.count}
                                            </span>
                                            {animationIndex >= 0 &&
                                                PARTICLES.map(([x, y], index) => (
                                                    <span
                                                        key={index}
                                                        aria-hidden="true"
                                                        className={motion.particle}
                                                        style={
                                                            {
                                                                "--particle-x": `${x}px`,
                                                                "--particle-y": `${y}px`,
                                                                background: segment.color,
                                                            } as CSSProperties
                                                        }
                                                    />
                                                ))}
                                        </dd>
                                    </div>
                                );
                            })}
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
