import { useState } from "react";
import { Link } from "react-router-dom";

import { cancelQuizletAssignmentTarget, quizletKeys, quizletQueries } from "api/quizlet";
import Loading from "components/Common/Loading";
import QuizletMistakesModal from "components/Quizlet/QuizletMistakesModal";
import AssignmentResultTags from "components/Quizlet/shared/AssignmentResultTags";
import AssignmentStatus from "components/Quizlet/shared/AssignmentStatus";
import { formatDateTime } from "components/Tasks/Teacher/tasksUtils";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { getAssignmentModeLabel, getAssignmentTargetStatusLabel } from "./teacherQuizletUtils";
import { teacherQuizletPaths } from "./useTeacherQuizletView";

const ASSIGNMENTS_PAGE_SIZE = 15;

const TeacherAssignmentsListPage = () => {
    const queryClient = useQueryClient();
    const assignmentsQuery = useQuery(quizletQueries.assignments());
    const [visibleCount, setVisibleCount] = useState(ASSIGNMENTS_PAGE_SIZE);
    const [mistakesSessionId, setMistakesSessionId] = useState<number | null>(null);
    const [listError, setListError] = useState<string | null>(null);
    const [cancellingTargetIds, setCancellingTargetIds] = useState<number[]>([]);

    const handleCancelTarget = async (targetId: number) => {
        setListError(null);
        setCancellingTargetIds((prev) => [...prev, targetId]);

        try {
            await cancelQuizletAssignmentTarget(targetId);
            await queryClient.invalidateQueries({ queryKey: quizletKeys.assignments() });
        } catch {
            setListError("Не удалось отменить задание");
        } finally {
            setCancellingTargetIds((prev) => prev.filter((item) => item !== targetId));
        }
    };

    if (assignmentsQuery.isPending) {
        return <Loading />;
    }

    if (assignmentsQuery.isError) {
        return <div className="text-danger">Не удалось загрузить назначенные задания</div>;
    }

    const assignments = assignmentsQuery.data.assignments;
    const visibleAssignments = assignments.slice(0, visibleCount);

    return (
        <div className="quizlet-main-container quizlet-main-container--plain">
            <QuizletMistakesModal sessionId={mistakesSessionId} onHide={() => setMistakesSessionId(null)} />
            {listError && <div className="text-danger small mb-2">{listError}</div>}
            {assignments.length === 0 && <div className="text-muted">Пока нет назначенных заданий</div>}
            <div className="quizlet-assignment-list quizlet-assignment-list--teacher">
                {visibleAssignments.map((item) => (
                    <div key={item.assignment.id} className="card quizlet-assignment-card">
                        <div className="card-body quizlet-assignment-card__body">
                            <div className="quizlet-assignment-card__header">
                                <div className="quizlet-assignment-card__main">
                                    <div className="quizlet-assignment-card__heading">
                                        <div className="quizlet-assignment-card__title fw-semibold">
                                            {item.assignment.title}
                                        </div>
                                        <span
                                            className="quizlet-assignment-pill small"
                                            title="Общее количество слов в задании"
                                        >
                                            Слов: {item.assignment.max_words}
                                        </span>
                                        <span className="quizlet-assignment-pill small">
                                            {getAssignmentModeLabel(item.assignment)}
                                        </span>
                                    </div>
                                    <div className="quizlet-assignment-card__meta small text-muted mt-1">
                                        Назначено: {formatDateTime(item.assignment.created_at)}
                                    </div>
                                </div>
                                <div className="quizlet-assignment-card__actions">
                                    <AssignmentStatus stats={item.stats} />
                                    {item.targets
                                        .filter((target) => target.status === "pending")
                                        .map((target) => (
                                            <div key={target.id}>
                                                {target.status === "pending" && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm quizlet-assignment-cancel-btn quizlet-assignment-cancel-btn--icon"
                                                        onClick={() => handleCancelTarget(target.id)}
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
                                                )}
                                            </div>
                                        ))}
                                </div>
                            </div>
                            {item.targets.length > 0 && (
                                <div className="quizlet-assignment-targets small">
                                    {item.targets.map((target) => {
                                        const statusLabel = getAssignmentTargetStatusLabel(target.status);
                                        const mistakesSessionId =
                                            target.status === "completed" &&
                                            target.result &&
                                            target.result.incorrect_answers > 0
                                                ? target.result.session_id
                                                : null;

                                        return (
                                            <div
                                                key={target.id}
                                                className={`quizlet-assignment-target-row${mistakesSessionId !== null ? " quizlet-assignment-target-row--clickable" : ""}`}
                                                role={mistakesSessionId !== null ? "button" : undefined}
                                                tabIndex={mistakesSessionId !== null ? 0 : undefined}
                                                aria-label={
                                                    mistakesSessionId !== null
                                                        ? `Ошибки ${target.student?.nickname ?? "ученика"}`
                                                        : undefined
                                                }
                                                onClick={
                                                    mistakesSessionId !== null
                                                        ? (event) => {
                                                              if (!(event.target as HTMLElement).closest("a")) {
                                                                  setMistakesSessionId(mistakesSessionId);
                                                              }
                                                          }
                                                        : undefined
                                                }
                                                onKeyDown={
                                                    mistakesSessionId !== null
                                                        ? (event) => {
                                                              if (
                                                                  event.target === event.currentTarget &&
                                                                  (event.key === "Enter" || event.key === " ")
                                                              ) {
                                                                  event.preventDefault();
                                                                  setMistakesSessionId(mistakesSessionId);
                                                              }
                                                          }
                                                        : undefined
                                                }
                                            >
                                                <div className="quizlet-assignment-target-row__main">
                                                    <div className="quizlet-assignment-target-row__student">
                                                        <span className="quizlet-assignment-target-row__nickname">
                                                            {target.student?.nickname ?? "unknown"}
                                                        </span>
                                                        <span className="text-muted">
                                                            {` (${target.student?.name ?? "unknown"})`}
                                                        </span>
                                                        <span
                                                            className={`quizlet-assignment-target-row__status ${statusLabel.className}`}
                                                        >
                                                            {statusLabel.text}
                                                        </span>
                                                    </div>
                                                    {(item.subgroups.length > 0 ||
                                                        target.personal_subgroups.length > 0) && (
                                                        <div className="quizlet-assignment-target-row__dictionaries">
                                                            {item.subgroups.map((subgroup) => (
                                                                <Link
                                                                    key={`shared-${subgroup.id}`}
                                                                    className="quizlet-assignment-pill quizlet-assignment-dictionary-link"
                                                                    to={teacherQuizletPaths.topic(subgroup.id)}
                                                                >
                                                                    {subgroup.title}
                                                                </Link>
                                                            ))}
                                                            {target.personal_subgroups.map((subgroup) =>
                                                                target.student ? (
                                                                    <Link
                                                                        key={`personal-${subgroup.id}`}
                                                                        className="quizlet-assignment-pill quizlet-assignment-dictionary-link"
                                                                        to={teacherQuizletPaths.studentTopic(
                                                                            target.student.id,
                                                                            subgroup.id,
                                                                        )}
                                                                        title="Личный словарь ученика"
                                                                    >
                                                                        {subgroup.title}
                                                                    </Link>
                                                                ) : (
                                                                    <span
                                                                        key={`personal-${subgroup.id}`}
                                                                        className="quizlet-assignment-pill"
                                                                    >
                                                                        {subgroup.title}
                                                                    </span>
                                                                ),
                                                            )}
                                                        </div>
                                                    )}
                                                    {target.status === "completed" && target.result && (
                                                        <AssignmentResultTags
                                                            mistakes={target.result.incorrect_answers}
                                                            durationSeconds={target.result.elapsed_seconds}
                                                            completedAt={
                                                                target.completed_at ?? target.result.completed_at
                                                            }
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            {item.assignment.quiz_type === "writing" && (
                                <div
                                    className="mt-2 small text-muted"
                                    style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                                >
                                    Инструкция: {item.assignment.instruction || "переведи"}
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            {visibleAssignments.length < assignments.length && (
                <div className="d-flex justify-content-center mt-3">
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setVisibleCount((prev) => prev + ASSIGNMENTS_PAGE_SIZE)}
                    >
                        Еще
                    </button>
                </div>
            )}
        </div>
    );
};

export default TeacherAssignmentsListPage;
