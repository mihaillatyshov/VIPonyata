import { formatDuration } from "components/Quizlet/quizletUtils";
import { formatDateTime } from "components/Tasks/Teacher/tasksUtils";

interface AssignmentResultTagsProps {
    mistakes: number | null;
    durationSeconds: number | null;
    completedAt: string | null;
}

const AssignmentResultTags = ({ mistakes, durationSeconds, completedAt }: AssignmentResultTagsProps) => (
    <div className="assignment-results">
        <span className="assignment-result">
            <i className="bi bi-exclamation-circle" aria-hidden="true" />
            <span>
                <span className="assignment-result-label">Ошибок</span>
                {mistakes ?? "—"}
            </span>
        </span>
        <span className="assignment-result" title="Время выполнения">
            <i className="bi bi-clock" aria-hidden="true" />
            <span>
                <span className="assignment-result-label">Время выполнения</span>
                {durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds >= 0
                    ? formatDuration(durationSeconds)
                    : "—"}
            </span>
        </span>
        <span className="assignment-result" title="Дата завершения">
            <i className="bi bi-calendar-event" aria-hidden="true" />
            <span>
                <span className="assignment-result-label">Завершено</span>
                {formatDateTime(completedAt)}
            </span>
        </span>
    </div>
);

export default AssignmentResultTags;
