import type { TQuizletQuizType, TQuizletSessionWord } from "models/TQuizlet";

import QuizletWritingMistakes from "./QuizletWritingMistakes";
import { getQuizletResultsStats } from "./sessionResultsModel";
import TrainingResults from "./shared/TrainingResults";
import styles from "./shared/TrainingResults.module.css";

interface Props {
    quizType: TQuizletQuizType;
    words: TQuizletSessionWord[];
    elapsedSeconds: number;
    onRetryAll: () => void;
    onRetryIncorrect: () => void;
    onRetryRemaining: () => void;
    onFinish: () => void;
}

const QuizletSessionResults = ({
    quizType,
    words,
    elapsedSeconds,
    onRetryAll,
    onRetryIncorrect,
    onRetryRemaining,
    onFinish,
}: Props) => {
    const stats = getQuizletResultsStats(words);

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
                (quizType === "writing" ? (
                    <QuizletWritingMistakes words={stats.retry} />
                ) : (
                    <div className={styles.mistakes}>
                        <table aria-label="Ошибки и невыполненные задания">
                            <thead>
                                <tr>
                                    <th scope="col">Перевод</th>
                                    <th scope="col">Верно</th>
                                    <th scope="col">Результат</th>
                                </tr>
                            </thead>
                            <tbody>
                                {stats.retry.map((word) => (
                                    <tr key={word.id}>
                                        <td>{word.ru}</td>
                                        <td lang="ja">
                                            {word.char_jp || word.word_jp}
                                            {word.char_jp && word.word_jp && word.char_jp !== word.word_jp && (
                                                <div>{word.word_jp}</div>
                                            )}
                                        </td>
                                        <td>
                                            {word.incorrect_attempts > 0 ? (
                                                <span className={styles.errorSymbol}>Ошибка</span>
                                            ) : (
                                                <span className={styles.unanswered}>Не выполнено</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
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
