import HandwritingSuccessCheck from "components/Handwriting/HandwritingSuccessCheck";
import type { WritingSymbol } from "components/Quizlet/writingComparison";

import styles from "./ReviewWritingFeedback.module.css";

interface Props {
    entered: WritingSymbol[];
    target: WritingSymbol[];
    language: string;
    distance: number;
    stacked?: boolean;
}

export default function ReviewWritingFeedback({ entered, target, language, distance, stacked = false }: Props) {
    if (distance === 0) {
        return (
            <div className={styles.success}>
                <div className={styles.label}>Твой ответ</div>
                <div className="handwriting-slots-result is-accepted">
                    <div className={`${styles.symbols} writing-answer-entered`} lang={language} aria-label="Твой ответ">
                        {entered.map((symbol, index) => (
                            <span key={index} className={`${styles.cell} ${styles.correct} handwriting-success-cell`}>
                                {symbol.text}
                            </span>
                        ))}
                    </div>
                    <HandwritingSuccessCheck label="Ответ верный" />
                </div>
            </div>
        );
    }
    return (
        <div className={`${styles.comparison} ${stacked ? styles.stacked : ""}`}>
            <div className={styles.group}>
                <div className={styles.label}>Твой ответ</div>
                <div className={`${styles.symbols} writing-answer-entered`} lang={language} aria-label="Твой ответ">
                    {entered.map((symbol, index) => (
                        <span
                            key={index}
                            className={`${styles.cell} ${symbol.correct ? styles.correct : styles.incorrect} ${symbol.correct ? "writing-symbol-correct" : "writing-symbol-incorrect"}`}
                            aria-label={`${symbol.text}: ${symbol.correct ? "верно" : "ошибка"}`}
                        >
                            {symbol.text}
                        </span>
                    ))}
                </div>
            </div>
            <span className={styles.arrow} aria-hidden="true">
                →
            </span>
            <div className={styles.group}>
                <div className={styles.label}>Верно</div>
                <div className={styles.symbols} lang={language} aria-label="Верный ответ">
                    {target.map((symbol, index) => (
                        <span key={index} className={`${styles.cell} ${styles.correct}`}>
                            {symbol.text}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
