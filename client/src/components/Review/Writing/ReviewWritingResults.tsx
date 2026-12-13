import ReviewResults from "../ReviewResults";
import ReviewWritingMistakes from "./ReviewWritingMistakes";
import { getReviewWritingStats, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";

import styles from "components/Quizlet/shared/TrainingResults.module.css";

interface Props {
    mode?: "drawing" | "listening" | "typing";
    words: ReviewWritingWord[];
    answers: ReviewWritingAnswer[];
    elapsed: number;
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingResults({ mode, words, answers, elapsed, onRestart, onSetup }: Props) {
    const stats = getReviewWritingStats(words, answers);
    const answered = new Set(answers.map((answer) => answer.wordId));
    const remaining = words.filter((word) => !answered.has(word.id));

    return (
        <ReviewResults
            titleId="review-writing-results-title"
            title={
                <>
                    Результаты ·{" "}
                    {mode === "typing" ? "вспомни и напечатай" : mode === "listening" ? "послушать" : "нарисуй"}{" "}
                    <span aria-hidden="true">🎉</span>
                </>
            }
            stats={[
                { label: "Ошибки", count: stats.incorrect, tone: "incorrect" },
                { label: "Верно", count: stats.correct, tone: "correct" },
                { label: "Не повторено", count: stats.skipped, tone: "remaining" },
            ]}
            elapsed={elapsed}
            timeLabel="Время тренировки"
        >
            {stats.retry.length > 0 && <ReviewWritingMistakes words={stats.retry} answers={answers} />}
            <div className={styles.actions}>
                {stats.skipped > 0 && (
                    <button type="button" className={styles.secondary} onClick={() => onRestart(remaining)}>
                        Повторить оставшееся ({stats.skipped})
                    </button>
                )}
                {stats.retry.length > 0 && (
                    <button type="button" className={styles.primary} onClick={() => onRestart(stats.retry)}>
                        Повторить ошибки ({stats.retry.length})
                    </button>
                )}
                <div className={styles.bottomActions}>
                    <button type="button" className={styles.outline} onClick={() => onRestart(words)}>
                        Повторить всё
                    </button>
                    <button type="button" className={styles.outline} onClick={onSetup}>
                        К выбору словарей
                    </button>
                </div>
            </div>
        </ReviewResults>
    );
}
