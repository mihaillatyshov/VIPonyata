import type { TQuizletSessionWord } from "models/TQuizlet";

import styles from "./shared/TrainingResults.module.css";
import { useExpandableMistakes } from "./shared/useExpandableMistakes";
import { getWritingComparison } from "./writingComparison";

export default function QuizletWritingMistakes({
    words,
    drawing = false,
}: {
    words: TQuizletSessionWord[];
    drawing?: boolean;
}) {
    const { visibleItems, bodyId, moreButton } = useExpandableMistakes(words);
    return (
        <div className={styles.mistakes}>
            <h3 className={styles.mistakesTitle}>Твои ошибки ({words.length})</h3>
            <table className={styles.dictionaryMistakes} aria-label="Ошибки и невыполненные задания">
                <thead>
                    <tr>
                        <th scope="col">{drawing ? "Правильный ответ" : "Кана"}</th>
                        <th scope="col">Твой ответ</th>
                        <th scope="col">Перевод</th>
                        <th scope="col">Кандзи</th>
                    </tr>
                </thead>
                <tbody id={bodyId}>
                    {visibleItems.map((word) => {
                        const hasAnswer = word.writing_answer != null;
                        const comparison = getWritingComparison(word.writing_answer ?? "", word.word_jp, null);
                        return (
                            <tr key={word.id}>
                                <td lang="ja">
                                    {comparison.target.length
                                        ? comparison.target.map((symbol, index) => (
                                              <span
                                                  key={index}
                                                  className={symbol.correct ? undefined : styles.correctSymbol}
                                              >
                                                  {symbol.text}
                                              </span>
                                          ))
                                        : "—"}
                                </td>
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
                                <td>{word.ru}</td>
                                <td lang="ja">{word.char_jp || "—"}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {moreButton}
        </div>
    );
}
