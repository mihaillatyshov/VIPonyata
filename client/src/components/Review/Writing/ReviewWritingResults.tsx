import TrainingResults from "components/Quizlet/shared/TrainingResults";

import ReviewWritingMistakes from "./ReviewWritingMistakes";
import { getReviewWritingStats, type ReviewWritingAnswer, type ReviewWritingWord } from "./reviewWritingModel";

interface Props {
    words: ReviewWritingWord[];
    answers: ReviewWritingAnswer[];
    elapsed: number;
    onRestart: (words: ReviewWritingWord[]) => void;
    onSetup: () => void;
}

export default function ReviewWritingResults({ words, answers, elapsed, onRestart, onSetup }: Props) {
    const stats = getReviewWritingStats(words, answers);
    const answered = new Set(answers.map((answer) => answer.wordId));
    const remaining = words.filter((word) => !answered.has(word.id));

    return (
        <TrainingResults
            title="Результаты · нарисуй"
            correct={stats.correct}
            incorrect={stats.incorrect}
            skipped={stats.skipped}
            total={words.length}
            elapsed={elapsed}
            retryCount={stats.retry.length}
            details={stats.retry.length > 0 && <ReviewWritingMistakes words={stats.retry} answers={answers} />}
            onRetryRemaining={() => onRestart(remaining)}
            onRetryIncorrect={() => onRestart(stats.retry)}
            onRetryAll={() => onRestart(words)}
            onFinish={onSetup}
            finishLabel="К выбору словарей"
        />
    );
}
