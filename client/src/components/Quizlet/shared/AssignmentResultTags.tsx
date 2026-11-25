import { formatDuration } from "components/Quizlet/quizletUtils";
import { formatDateTime } from "components/Tasks/Teacher/tasksUtils";

interface AssignmentResultTagsProps {
    mistakes: number | null;
    durationSeconds: number | null;
    completedAt: string | null;
}

const AssignmentResultTags = ({ mistakes, durationSeconds, completedAt }: AssignmentResultTagsProps) => (
    <div className="d-flex flex-wrap gap-1 mt-2">
        <span className="quizlet-assignment-pill">Ошибок: {mistakes ?? "—"}</span>
        <span className="quizlet-assignment-pill" title="Время выполнения">
            <i className="bi bi-clock me-1" aria-hidden="true" />
            <span className="visually-hidden">Время выполнения: </span>
            {durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds >= 0
                ? formatDuration(durationSeconds)
                : "—"}
        </span>
        <span className="quizlet-assignment-pill" title="Дата завершения">
            <i className="bi bi-calendar-event me-1" aria-hidden="true" />
            <span className="visually-hidden">Завершено: </span>
            {formatDateTime(completedAt)}
        </span>
    </div>
);

export default AssignmentResultTags;
