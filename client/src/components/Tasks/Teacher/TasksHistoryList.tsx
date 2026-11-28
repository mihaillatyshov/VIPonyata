import { useState } from "react";
import { Link } from "react-router-dom";

import { cancelHomeworkAssignmentTarget, tasksKeys, THomeworkAssignmentListItem, TTasksLessonOption } from "api/tasks";
import AssignmentCardBadge from "components/Quizlet/shared/AssignmentCardBadge";
import AssignmentResultTags from "components/Quizlet/shared/AssignmentResultTags";
import AssignmentStatus from "components/Quizlet/shared/AssignmentStatus";

import { useQueryClient } from "@tanstack/react-query";

import styles from "./TasksHistoryList.module.css";
import {
    formatDateTime,
    getHomeworkAssignmentLessonLabels,
    getHomeworkAssignmentTypeLabels,
    getHomeworkTargetStatusLabel,
} from "./tasksUtils";

import assignedStyles from "components/Quizlet/shared/AssignedWork.module.css";

const HISTORY_PAGE_SIZE = 15;

interface TasksHistoryListProps {
    assignments: THomeworkAssignmentListItem[];
    lessons: TTasksLessonOption[];
    onError: (message: string | null) => void;
}

/** Назначенные таски с учениками, результатами и отменой. Показывается по 15, как квизлеты. */
const TasksHistoryList = ({ assignments, lessons, onError }: TasksHistoryListProps) => {
    const queryClient = useQueryClient();
    const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
    const [cancellingTargetIds, setCancellingTargetIds] = useState<number[]>([]);

    const cards = assignments.flatMap((item) => item.targets.map((target) => ({ item, target })));
    const visibleCards = cards.slice(0, visibleCount);

    const cancelTarget = async (targetId: number) => {
        onError(null);
        setCancellingTargetIds((prev) => [...prev, targetId]);
        try {
            await cancelHomeworkAssignmentTarget(targetId);
            await queryClient.invalidateQueries({ queryKey: tasksKeys.assignments() });
        } catch {
            onError("Не удалось отменить назначенное задание");
        } finally {
            setCancellingTargetIds((prev) => prev.filter((id) => id !== targetId));
        }
    };

    return (
        <div className="d-flex flex-column gap-3">
            {cards.length === 0 ? <div className="text-muted">Пока нет назначенных заданий</div> : null}
            <div
                className={`quizlet-assignment-list quizlet-assignment-list--teacher ${assignedStyles.list} ${assignedStyles.tasks}`}
            >
                {visibleCards.map(({ item, target }) => {
                    const taskTypeLabels = getHomeworkAssignmentTypeLabels(item.tasks);
                    const lessonLabels = getHomeworkAssignmentLessonLabels(item.tasks, lessons);
                    const statusLabel = getHomeworkTargetStatusLabel(target.status);
                    const resultId = target.result?.id;
                    const result = target.result;
                    const completedAt = target.completed_at ?? result?.end_datetime ?? null;
                    const durationSeconds = result
                        ? (result.elapsed_seconds ??
                          (completedAt
                              ? (new Date(completedAt).getTime() - new Date(result.start_datetime).getTime()) / 1000
                              : null))
                        : null;
                    const mistakes = result
                        ? (result.mistakes_count ??
                          result.checked_tasks.reduce((total, task) => total + (Number(task?.mistakes_count) || 0), 0))
                        : null;

                    return (
                        <div key={`${item.assignment.id}-${target.id}`} className="card quizlet-assignment-card">
                            {resultId !== undefined && (
                                <Link
                                    to={`/tasks/tries/${resultId}`}
                                    className={styles.resultLink}
                                    aria-label={`Результат задания «${item.assignment.title}»: ${target.student?.nickname ?? "ученик"} (${target.student?.name ?? "unknown"})`}
                                />
                            )}
                            <div className="card-body quizlet-assignment-card__body">
                                <div className="quizlet-assignment-card__header">
                                    <div className="quizlet-assignment-card__main">
                                        <AssignmentCardBadge kind="tasks" />
                                        <div className="quizlet-assignment-card__title fw-semibold">
                                            {item.assignment.title}
                                        </div>
                                        <div className="quizlet-assignment-card__meta small text-muted">
                                            <span>Назначено: {formatDateTime(item.assignment.created_at)}</span>
                                        </div>
                                    </div>
                                    <AssignmentStatus
                                        stats={{
                                            pending: target.status === "pending" ? 1 : 0,
                                            cancelled: target.status === "cancelled" ? 1 : 0,
                                        }}
                                    />
                                </div>

                                <div className="tasks-history-card__chips-wrap">
                                    {taskTypeLabels.length > 0 ? (
                                        <div className="tasks-history-card__chips">
                                            {taskTypeLabels.map((label) => (
                                                <span key={`type-${label}`} className="quizlet-assignment-pill">
                                                    {label}
                                                </span>
                                            ))}
                                        </div>
                                    ) : null}
                                    {lessonLabels.length > 0 ? (
                                        <div className="tasks-history-card__chips tasks-history-card__chips--lessons">
                                            {lessonLabels.map((label) => (
                                                <span
                                                    key={`lesson-${label}`}
                                                    className="quizlet-assignment-pill tasks-history-card__lesson-pill"
                                                >
                                                    {label}
                                                </span>
                                            ))}
                                        </div>
                                    ) : null}
                                </div>

                                <div className="quizlet-assignment-targets small">
                                    <div className="quizlet-assignment-target-row">
                                        <div className="quizlet-assignment-target-row__main">
                                            <div className="quizlet-assignment-target-row__student">
                                                <span className="quizlet-assignment-target-row__nickname">
                                                    {target.student?.nickname ?? "unknown"}
                                                </span>
                                                <span className="text-muted">
                                                    {`(${target.student?.name ?? "unknown"})`}
                                                </span>
                                                {target.status !== "completed" && (
                                                    <span
                                                        className={`quizlet-assignment-target-row__status ${statusLabel.className}`}
                                                    >
                                                        {statusLabel.text}
                                                    </span>
                                                )}
                                            </div>
                                            {target.status === "completed" && (
                                                <AssignmentResultTags
                                                    mistakes={mistakes}
                                                    durationSeconds={durationSeconds}
                                                    completedAt={completedAt}
                                                />
                                            )}
                                        </div>
                                        <div className="d-flex gap-2 flex-wrap">
                                            {target.status === "pending" ? (
                                                <button
                                                    type="button"
                                                    className={`btn btn-sm quizlet-assignment-cancel-btn quizlet-assignment-cancel-btn--icon ${styles.cancelButton}`}
                                                    onClick={() => cancelTarget(target.id)}
                                                    disabled={cancellingTargetIds.includes(target.id)}
                                                    aria-label={`Отменить задание для ${target.student?.nickname ?? "ученика"}`}
                                                    title={
                                                        cancellingTargetIds.includes(target.id)
                                                            ? "Отмена..."
                                                            : "Отменить задание"
                                                    }
                                                    aria-busy={cancellingTargetIds.includes(target.id)}
                                                >
                                                    {cancellingTargetIds.includes(target.id) ? (
                                                        <span
                                                            className="spinner-border spinner-border-sm"
                                                            aria-hidden="true"
                                                        />
                                                    ) : (
                                                        <i className="bi bi-x-lg" aria-hidden="true" />
                                                    )}
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
            {visibleCards.length < cards.length ? (
                <div className="d-flex justify-content-center">
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setVisibleCount((prev) => prev + HISTORY_PAGE_SIZE)}
                    >
                        Еще
                    </button>
                </div>
            ) : null}
        </div>
    );
};

export default TasksHistoryList;
