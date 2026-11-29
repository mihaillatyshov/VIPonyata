import "./TrainingSessionHeader.css";

interface TrainingSessionHeaderProps {
    incorrectAnswers: number;
    elapsedSeconds: number;
    completedWords: number;
    totalWords: number;
    showWordCounter?: boolean;
    onFinishTraining: () => void;
}

const TrainingSessionHeader = ({
    completedWords,
    totalWords,
    showWordCounter = false,
    onFinishTraining,
}: TrainingSessionHeaderProps) => {
    const completed = Math.max(0, Math.min(totalWords, completedWords));
    const progressPercent = totalWords > 0 ? (completed / totalWords) * 100 : 0;
    const progressText = `Закрыто слов: ${completed} из ${totalWords}`;
    const currentWord = Math.min(completed + 1, totalWords);

    return (
        <div className="flashcard-card-header">
            <div
                className="training-word-progress"
                role="progressbar"
                aria-label="Прогресс упражнения"
                aria-valuemin={0}
                aria-valuemax={totalWords}
                aria-valuenow={completed}
                aria-valuetext={progressText}
                title={progressText}
            >
                <span className="training-word-progress-track" aria-hidden="true">
                    <span style={{ width: `${progressPercent}%` }} />
                </span>
                {showWordCounter ? (
                    <span className="training-word-counter" aria-label={`Карточка ${currentWord} из ${totalWords}`}>
                        {currentWord}/{totalWords}
                    </span>
                ) : null}
            </div>
            <div className="flashcard-header-side flashcard-header-right">
                <button
                    type="button"
                    className="training-finish-btn"
                    onClick={onFinishTraining}
                    title="Завершить упражнение"
                    aria-label="Завершить упражнение"
                >
                    <i className="bi bi-box-arrow-right" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};

export default TrainingSessionHeader;
