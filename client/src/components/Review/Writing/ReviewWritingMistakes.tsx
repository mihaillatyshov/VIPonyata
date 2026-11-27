import { useExpandableMistakes } from "components/Quizlet/shared/useExpandableMistakes";
import { getWritingComparison } from "components/Quizlet/writingComparison";

import styles from "../../Quizlet/shared/TrainingResults.module.css";
import type { ReviewWritingAnswer, ReviewWritingWord } from "./reviewWritingModel";

export default function ReviewWritingMistakes({
    words,
    answers,
}: {
    words: ReviewWritingWord[];
    answers: ReviewWritingAnswer[];
}) {
    const answered = new Map(answers.map((answer) => [answer.wordId, answer]));
    const { visibleItems, bodyId, moreButton } = useExpandableMistakes(words);
    return (
        <div className={styles.mistakes}>
            <h3 className={styles.mistakesTitle}>Твои ошибки ({words.length})</h3>
            <table aria-label="Ошибки и невыполненные задания">
                <thead>
                    <tr>
                        <th scope="col">Перевод</th>
                        <th scope="col">Твой ответ</th>
                        <th scope="col">Верно</th>
                    </tr>
                </thead>
                <tbody id={bodyId}>
                    {visibleItems.map((word) => {
                        const answer = answered.get(word.id);
                        const comparison = getWritingComparison(answer?.answer ?? "", word.word_jp, null);
                        return (
                            <tr key={word.id}>
                                <td>{word.ru}</td>
                                <td>
                                    {answer ? (
                                        comparison.entered.map((symbol, index) => (
                                            <span
                                                key={index}
                                                className={symbol.correct ? undefined : styles.errorSymbol}
                                            >
                                                {symbol.text}
                                            </span>
                                        ))
                                    ) : (
                                        <span className={styles.unanswered}>Не выполнено</span>
                                    )}
                                </td>
                                <td>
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
            {moreButton}
        </div>
    );
}
