import type { TQuizletSessionWord } from "models/TQuizlet";

import styles from "./shared/TrainingResults.module.css";
import { getWritingComparison } from "./writingComparison";

export default function QuizletWritingMistakes({ words }: { words: TQuizletSessionWord[] }) {
    return (
        <div className={styles.mistakes}>
            <table aria-label="Ошибки и невыполненные задания">
                <thead>
                    <tr>
                        <th scope="col">Перевод</th>
                        <th scope="col">Твой ответ</th>
                        <th scope="col">Верно</th>
                    </tr>
                </thead>
                <tbody>
                    {words.map((word) => {
                        const hasAnswer = word.writing_answer != null;
                        const comparison = getWritingComparison(word.writing_answer ?? "", word.word_jp, null);
                        return (
                            <tr key={word.id}>
                                <td>{word.ru}</td>
                                <td lang="ja">
                                    {hasAnswer ? (
                                        comparison.entered.length > 0 ? (
                                            comparison.entered.map((symbol, index) => (
                                                <span
                                                    key={index}
                                                    className={symbol.correct ? undefined : styles.errorSymbol}
                                                >
                                                    {symbol.text}
                                                </span>
                                            ))
                                        ) : (
                                            <span className={styles.unanswered}>Пустой ответ</span>
                                        )
                                    ) : (
                                        <span className={styles.unanswered}>
                                            {word.correct_attempts + word.incorrect_attempts > 0
                                                ? "Ответ не сохранён"
                                                : "Не выполнено"}
                                        </span>
                                    )}
                                </td>
                                <td lang="ja">
                                    {comparison.target.map((symbol, index) => (
                                        <span key={index} className={symbol.correct ? undefined : styles.correctSymbol}>
                                            {symbol.text}
                                        </span>
                                    ))}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
