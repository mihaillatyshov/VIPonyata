import type { CSSProperties, ReactNode } from "react";

import styles from "./ReviewResults.module.css";

export interface ReviewResultStat {
    label: string;
    count: number;
    tone: "correct" | "partial" | "incorrect" | "remaining";
}

interface Props {
    titleId: string;
    title: ReactNode;
    stats: ReviewResultStat[];
    elapsed: number;
    timeLabel: string;
    children: ReactNode;
}

const FILL_MS = 350;
const POP_MS = 400;
const SEGMENT_MS = FILL_MS + POP_MS;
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

export default function ReviewResults({ titleId, title, stats, elapsed, timeLabel, children }: Props) {
    const visibleStats = stats.filter((stat) => stat.count > 0);

    return (
        <section className={styles.card} aria-labelledby={titleId}>
            <h2 id={titleId} className={styles.title}>
                {title}
            </h2>
            <div className={styles.summary}>
                <div className={`review-status-card-bar ${styles.bar}`} aria-hidden="true">
                    <div className={styles.fill}>
                        {visibleStats.map((stat, index) => (
                            <span
                                key={stat.tone}
                                className={`review-status-card-bar-segment ${styles.segment} ${styles[stat.tone]}`}
                                style={
                                    {
                                        flexGrow: stat.count,
                                        "--fill-delay": `${index * SEGMENT_MS}ms`,
                                        "--pop-delay": `${index * SEGMENT_MS + FILL_MS}ms`,
                                    } as CSSProperties
                                }
                            >
                                <span className={styles.paint}>
                                    <span className={styles.surface} />
                                </span>
                                <span className={styles.numberAnchor}>
                                    {PARTICLES.map(([x, y], particleIndex) => (
                                        <span
                                            key={particleIndex}
                                            className={styles.particle}
                                            style={
                                                { "--particle-x": `${x}px`, "--particle-y": `${y}px` } as CSSProperties
                                            }
                                        />
                                    ))}
                                    <span className={styles.count}>{stat.count}</span>
                                </span>
                            </span>
                        ))}
                    </div>
                    {visibleStats.length > 0 && (
                        <div
                            className={styles.shimmer}
                            style={{ "--shimmer-delay": `${visibleStats.length * SEGMENT_MS}ms` } as CSSProperties}
                        />
                    )}
                    {stats.every((stat) => stat.count === 0) && (
                        <span className={`${styles.count} ${styles.empty}`}>0</span>
                    )}
                </div>
                <dl className={styles.stats}>
                    {stats.map((stat) => (
                        <div key={stat.tone} className={styles[stat.tone]}>
                            <dt>
                                <span className={styles.dot} aria-hidden="true" />
                                {stat.label}
                            </dt>
                            <dd className="visually-hidden">{stat.count}</dd>
                        </div>
                    ))}
                </dl>
            </div>
            <div className={styles.time} aria-label={timeLabel}>
                <i className="bi bi-clock" aria-hidden="true" />
                <span>
                    {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                </span>
            </div>
            {children}
        </section>
    );
}
