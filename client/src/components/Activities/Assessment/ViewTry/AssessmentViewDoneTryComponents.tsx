interface AssessmentResultsSummaryProps {
    mistakesCount: number;
    viewMode: "errors" | "all" | null;
    onViewModeChange: (mode: "errors" | "all") => void;
    onRetry?: () => void;
    isRetrying?: boolean;
}

export const AssessmentResultsSummary = ({
    mistakesCount,
    viewMode,
    onViewModeChange,
    onRetry,
    isRetrying = false,
}: AssessmentResultsSummaryProps) => (
    <div className="student-assessment-results-summary">
        <div className="student-assessment-results-summary__count">
            Ошибок <strong>{mistakesCount}</strong>
        </div>
        <div className="student-assessment-results-mode" role="group" aria-label="Показать задания">
            <button
                type="button"
                aria-pressed={viewMode === "errors"}
                onClick={() => onViewModeChange("errors")}
            >
                Ошибки
            </button>
            <button
                type="button"
                aria-pressed={viewMode === "all"}
                onClick={() => onViewModeChange("all")}
            >
                Все задания
            </button>
        </div>
        {onRetry && (
            <button
                type="button"
                className="student-assessment-results-summary__retry"
                onClick={onRetry}
                disabled={isRetrying}
            >
                <i className="bi bi-arrow-clockwise" aria-hidden="true" />
                {isRetrying ? "Открываем…" : "Пройти ещё раз"}
            </button>
        )}
    </div>
);

interface TaskMistakesProps {
    cheked: boolean;
    mistakes_count: number;
}

export const TaskMistakes = ({ cheked, mistakes_count }: TaskMistakesProps) => {
    if (!cheked) {
        return <div className="student-assessment-task__title-not-checked fst-italic">Не проверено</div>;
    }

    if (mistakes_count > 0) {
        return <div className="fst-italic">Ошибок: {mistakes_count}</div>;
    }

    return <div className="fst-italic">Ошибок нет</div>;
};
