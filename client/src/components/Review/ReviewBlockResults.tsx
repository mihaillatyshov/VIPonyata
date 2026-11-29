import type { ReactNode } from "react";

import type { ReviewBlock } from "./reviewBlocks";
import ReviewResults, { type ReviewResultStat } from "./ReviewResults";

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
    const stats: ReviewResultStat[] = [
        {
            label: drawing ? "Ошибки" : "Забыла",
            count: block.answers.filter((a) => a.result === "forgot").length,
            tone: "incorrect",
        },
        ...(!drawing
            ? [
                  {
                      label: "Частично",
                      count: block.answers.filter((a) => a.result === "partial").length,
                      tone: "partial" as const,
                  },
              ]
            : []),
        {
            label: drawing ? "Верно" : "Помню сразу",
            count: block.answers.filter((a) => a.result === "remember").length,
            tone: "correct",
        },
    ];
    return (
        <ReviewResults
            titleId="review-block-results-title"
            title={`Результаты · блок ${block.number}${drawing ? " · нарисуй" : ""}`}
            stats={stats}
            elapsed={elapsed}
            timeLabel="Время блока"
        >
            {details}
            <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={onContinue}>
                    Следующий блок
                </button>
                <button type="button" className={styles.outline} onClick={onFinish}>
                    Завершить тренировку
                </button>
            </div>
        </ReviewResults>
    );
}
