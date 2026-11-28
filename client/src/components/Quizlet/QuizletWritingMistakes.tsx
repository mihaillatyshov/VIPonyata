import type { TQuizletDrawingMode, TQuizletSessionWord } from "models/TQuizlet";

import { getDrawingFields } from "./drawingModel";
import QuizletMistakeCount from "./shared/QuizletMistakeCount";
import styles from "./shared/TrainingResults.module.css";
import { useExpandableMistakes } from "./shared/useExpandableMistakes";
import { getWritingComparison } from "./writingComparison";

export default function QuizletWritingMistakes({
    words,
    drawing = false,
    drawingMode = "kanji_kana",
}: {
    words: TQuizletSessionWord[];
    drawing?: boolean;
    drawingMode?: TQuizletDrawingMode;
}) {
    const { visibleItems, bodyId, moreButton } = useExpandableMistakes(words);
    const showKana = drawing && (drawingMode === "kanji_kana" || drawingMode === "kanji_translation");
    return (
        <div className={styles.mistakes}>
            <h3 className={styles.mistakesTitle}>Твои ошибки ({words.length})</h3>
            <table className={styles.dictionaryMistakes} aria-label="Ошибки и невыполненные задания">
                <thead>
                    <tr>
                        <th scope="col" className={styles.mistakeStatus}>
                            <span className="visually-hidden">Количество ошибок</span>
                        </th>
                        <th scope="col">{drawing ? "Правильный ответ" : "Кана"}</th>
                        <th scope="col">Твой ответ</th>
                        <th scope="col">Перевод</th>
                        <th scope="col">{showKana ? "Кана" : "Кандзи"}</th>
                    </tr>
                </thead>
                <tbody id={bodyId}>
                    {visibleItems.map((word) => {
                        const hasAnswer = word.writing_answer != null;
                        const target = drawing ? getDrawingFields(word, drawingMode).target : word.word_jp;
                        const comparison = getWritingComparison(word.writing_answer ?? "", target, null);
                        return (
                            <tr key={word.id}>
                                <QuizletMistakeCount count={word.incorrect_attempts} />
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
                                    ) : word.correct_attempts + word.incorrect_attempts > 0 ? (
                                        <span className={styles.unanswered}>Ответ не сохранён</span>
                                    ) : null}
                                </td>
                                <td>{word.ru}</td>
                                <td lang="ja">{(showKana ? word.word_jp : word.char_jp) || "—"}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {moreButton}
        </div>
    );
}
