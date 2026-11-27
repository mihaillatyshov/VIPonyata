import type { TQuizletDrawingMode, TQuizletQuizType, TQuizletSessionWord } from "models/TQuizlet";

import { getDrawingFields } from "./drawingModel";
import QuizletWritingMistakes from "./QuizletWritingMistakes";
import { getQuizletResultsStats } from "./sessionResultsModel";
import TrainingResults from "./shared/TrainingResults";
import styles from "./shared/TrainingResults.module.css";
import { useExpandableMistakes } from "./shared/useExpandableMistakes";

interface Props {
    quizType: TQuizletQuizType;
    drawingMode?: TQuizletDrawingMode;
    words: TQuizletSessionWord[];
    elapsedSeconds: number;
    onRetryAll: () => void;
    onRetryIncorrect: () => void;
    onRetryRemaining: () => void;
    onFinish: () => void;
}

const QuizletSessionResults = ({
    quizType,
    drawingMode = "kanji_kana",
    words,
    elapsedSeconds,
    onRetryAll,
    onRetryIncorrect,
    onRetryRemaining,
    onFinish,
}: Props) => {
    const stats = getQuizletResultsStats(words);
    const { visibleItems, bodyId, moreButton } = useExpandableMistakes(stats.retry);

    return (
        <TrainingResults
            title="Результаты"
            correct={stats.correct}
            incorrect={stats.incorrect}
            skipped={stats.skipped}
            total={words.length}
            elapsed={elapsedSeconds}
            retryCount={stats.retry.length}
            details={
                stats.retry.length > 0 &&
                (quizType === "writing" || quizType === "drawing" ? (
                    <QuizletWritingMistakes
                        words={
                            quizType === "drawing"
                                ? stats.retry.map((word) => ({
                                      ...word,
                                      word_jp: getDrawingFields(word, drawingMode).target,
                                  }))
                                : stats.retry
                        }
                        drawing={quizType === "drawing"}
                    />
                ) : (
                    <div className={styles.mistakes}>
                        <h3 className={styles.mistakesTitle}>Твои ошибки ({stats.retry.length})</h3>
                        <table className={styles.dictionaryMistakes} aria-label="Ошибки и невыполненные задания">
                            <thead>
                                <tr>
                                    <th scope="col">Кандзи</th>
                                    <th scope="col">Кана</th>
                                    <th scope="col">Перевод</th>
                                    <th scope="col" className={styles.mistakeStatus}>
                                        <span className="visually-hidden">Ошибка</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody id={bodyId}>
                                {visibleItems.map((word) => (
                                    <tr key={word.id}>
                                        <td lang="ja">{word.char_jp || "—"}</td>
                                        <td lang="ja">{word.word_jp || "—"}</td>
                                        <td>{word.ru}</td>
                                        <td className={styles.mistakeStatus}>
                                            <span
                                                className={styles.mistakeCross}
                                                role="img"
                                                aria-label={word.incorrect_attempts > 0 ? "Ошибка" : "Не выполнено"}
                                            >
                                                <i className="bi bi-x-lg" aria-hidden="true" />
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {moreButton}
                    </div>
                ))
            }
            onRetryRemaining={onRetryRemaining}
            onRetryIncorrect={onRetryIncorrect}
            onRetryAll={onRetryAll}
            onFinish={onFinish}
            finishLabel="Выйти"
        />
    );
};

export default QuizletSessionResults;
