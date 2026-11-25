const AssignmentStatus = ({ stats }: { stats: { pending: number; cancelled: number } }) => {
    const isDone = stats.pending === 0 && stats.cancelled === 0;
    const isPending = stats.pending > 0 && stats.cancelled === 0;

    return (
        <div
            className={`quizlet-assignment-card__status ${isDone || isPending ? "quizlet-assignment-card__status--emoji" : ""}`}
            title={
                stats.pending === 0
                    ? stats.cancelled > 0
                        ? "Есть отмененные назначения"
                        : "Задание выполнено"
                    : "Задание не выполнено"
            }
        >
            {isDone ? (
                <span className="quizlet-assignment-card__status-emoji" role="img" aria-label="Задание выполнено">
                    🗾
                </span>
            ) : stats.cancelled > 0 ? (
                <i className="bi bi-dash-circle-fill fs-4 text-secondary" aria-hidden="true" />
            ) : (
                <span
                    className="quizlet-assignment-card__status-emoji quizlet-assignment-card__status-emoji--pending"
                    role="img"
                    aria-label="Задание не выполнено"
                >
                    🎐
                </span>
            )}
        </div>
    );
};

export default AssignmentStatus;
