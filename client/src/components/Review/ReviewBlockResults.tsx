import type { ReactNode } from "react";

import type { ReviewBlock } from "./reviewBlocks";

import styles from "components/Quizlet/shared/TrainingResults.module.css";

interface Props {
    block: ReviewBlock;
    elapsed: number;
    drawing?: boolean;
    details?: ReactNode;
    onContinue: () => void;
    onFinish: () => void;
}

export default function ReviewBlockResults({ block, elapsed, drawing = false, details, onContinue, onFinish }: Props) {
    const stats = [
        {
            label: drawing ? "Верно" : "Помню сразу",
            count: block.answers.filter((a) => a.result === "remember").length,
            className: styles.correct,
        },
        ...(!drawing
            ? [
                  {
                      label: "Частично",
                      count: block.answers.filter((a) => a.result === "partial").length,
                      className: styles.skipped,
                  },
              ]
            : []),
        {
            label: drawing ? "Ошибки" : "Забыла",
            count: block.answers.filter((a) => a.result === "forgot").length,
            className: styles.incorrect,
        },
    ];
    return (
        <section className={styles.card} aria-labelledby="review-block-results-title">
            <h2 id="review-block-results-title" className={styles.title}>
                Результаты · блок {block.number}
                {drawing ? " · нарисуй" : ""}
            </h2>
            <dl
                className={`${styles.stats} ${styles.reviewStats}`}
                style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
            >
                {stats.map((stat) => (
                    <div key={stat.label} className={stat.className}>
                        <dt>{stat.label}</dt>
                        <dd>{stat.count}</dd>
                    </div>
                ))}
            </dl>
            <div className={styles.time} aria-label="Время блока">
                <i className="bi bi-clock" aria-hidden="true" />
                <span>
                    {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
                </span>
            </div>
            {details}
            <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={onContinue}>
                    Следующий блок
                </button>
                <div className={styles.bottomActions}>
                    <button type="button" className={styles.outline} onClick={onFinish}>
                        Завершить тренировку
                    </button>
                </div>
            </div>
        </section>
    );
}
