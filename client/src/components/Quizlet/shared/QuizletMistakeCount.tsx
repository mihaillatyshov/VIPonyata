import type { CSSProperties } from "react";

import styles from "./TrainingResults.module.css";

export default function QuizletMistakeCount({ count }: { count: number }) {
    return (
        <td className={styles.mistakeStatus}>
            {count === 0 ? (
                <span className={styles.mistakePending} role="img" aria-label="Не выполнено" title="Не выполнено">
                    <i className="bi bi-dash-circle" aria-hidden="true" />
                </span>
            ) : (
                <span
                    className={styles.mistakeCross}
                    style={{ "--mistake-count": Math.max(1, count) } as CSSProperties}
                    role="img"
                    aria-label={`Ошибок: ${count}`}
                >
                    {Array.from({ length: count }, (_, index) => (
                        <i key={index} className="bi bi-x-lg" aria-hidden="true" />
                    ))}
                </span>
            )}
        </td>
    );
}
