import { useState } from "react";
import { Link } from "react-router-dom";

import { assessmentAssignmentsQuery } from "api/assessmentAssignments";
import Loading from "components/Common/Loading";
import PageTitle from "components/Common/PageTitle";
import { formatDuration } from "components/Quizlet/quizletUtils";
import AssignmentStatus from "components/Quizlet/shared/AssignmentStatus";
import { formatDateTime } from "components/Tasks/Teacher/tasksUtils";

import { useQuery } from "@tanstack/react-query";

import "components/Quizlet/QuizletShared.css";

import styles from "./TeacherAssignedTestsPage.module.css";

const PAGE_SIZE = 15;

const TeacherAssignedTestsPage = () => {
    const query = useQuery(assessmentAssignmentsQuery());
    const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
    const cards = (query.data?.assignments ?? []).flatMap((item) => item.targets.map((target) => ({ item, target })));

    return (
        <div className="container pb-5">
            <div style={{ maxWidth: "760px", margin: "0 auto" }}>
                <PageTitle title="Назначенное: тесты" urlBack="/" />
                {query.isError ? (
                    <div className="text-danger" role="alert">
                        Не удалось загрузить назначенные тесты
                    </div>
                ) : query.isPending ? (
                    <Loading />
                ) : (
                    <div className="quizlet-main-container quizlet-main-container--plain">
                        {cards.length === 0 && <div className="text-muted">Пока нет назначенных тестов</div>}
                        <div className="quizlet-assignment-list quizlet-assignment-list--teacher">
                            {cards.slice(0, visibleCount).map(({ item, target }) => {
                                const attempt = target.latest_try;
                                const durationSeconds = attempt?.completed_at
                                    ? (new Date(attempt.completed_at).getTime() -
                                          new Date(attempt.started_at).getTime()) /
                                      1000
                                    : null;
                                const resultUrl =
                                    target.status === "completed" && attempt?.completed_at
                                        ? `/assessment/try/${attempt.id}`
                                        : null;

                                return (
                                    <div
                                        key={`${item.id}-${target.student.id}`}
                                        className={`card quizlet-assignment-card ${styles.card} ${resultUrl ? styles.completedCard : ""}`}
                                    >
                                        {resultUrl && (
                                            <Link
                                                to={resultUrl}
                                                className={styles.resultLink}
                                                aria-label={`Результат теста «${item.lesson.name}»: ${target.student.nickname} (${target.student.name})`}
                                            />
                                        )}
                                        <div className="card-body quizlet-assignment-card__body">
                                            <div className="quizlet-assignment-card__header">
                                                <div className="quizlet-assignment-card__main">
                                                    <div className="quizlet-assignment-card__heading">
                                                        <div className="quizlet-assignment-card__title fw-semibold">
                                                            Тест: {item.lesson.name}
                                                        </div>
                                                    </div>
                                                    <div className="quizlet-assignment-card__meta small text-muted mt-1">
                                                        Назначено:{" "}
                                                        {target.assigned_at
                                                            ? formatDateTime(target.assigned_at)
                                                            : "дата неизвестна"}
                                                    </div>
                                                    <div className="d-flex flex-wrap gap-1 mt-2 small">
                                                        <Link
                                                            to={`/lessons/${item.lesson.id}`}
                                                            className={`quizlet-assignment-pill quizlet-assignment-dictionary-link ${styles.lessonLink}`}
                                                        >
                                                            Урок {item.lesson.number}
                                                        </Link>
                                                    </div>
                                                </div>
                                                <AssignmentStatus
                                                    stats={{
                                                        pending: target.status === "completed" ? 0 : 1,
                                                        cancelled: 0,
                                                    }}
                                                />
                                            </div>
                                            <div className="quizlet-assignment-targets small">
                                                <div className="quizlet-assignment-target-row">
                                                    <div className="quizlet-assignment-target-row__main">
                                                        <div className="quizlet-assignment-target-row__student">
                                                            <span className="quizlet-assignment-target-row__nickname">
                                                                {target.student.nickname}
                                                            </span>
                                                            <span className="text-muted">({target.student.name})</span>
                                                        </div>
                                                        {attempt && (
                                                            <div className="text-muted mt-1">
                                                                Попытка №{attempt.try_number} · Начало:{" "}
                                                                {formatDateTime(attempt.started_at)}
                                                                {attempt.completed_at && (
                                                                    <>
                                                                        <br />
                                                                        Завершено:{" "}
                                                                        {formatDateTime(attempt.completed_at)}
                                                                        <div className="d-flex flex-wrap gap-1 mt-2">
                                                                            <span className="quizlet-assignment-pill">
                                                                                Ошибок:{" "}
                                                                                {attempt.is_checked
                                                                                    ? attempt.mistakes_count
                                                                                    : "—"}
                                                                            </span>
                                                                            <span className="quizlet-assignment-pill">
                                                                                Время выполнения:{" "}
                                                                                {durationSeconds !== null &&
                                                                                Number.isFinite(durationSeconds) &&
                                                                                durationSeconds >= 0
                                                                                    ? formatDuration(
                                                                                          Math.floor(durationSeconds),
                                                                                      )
                                                                                    : "—"}
                                                                            </span>
                                                                        </div>
                                                                    </>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        {visibleCount < cards.length && (
                            <div className="d-flex justify-content-center mt-3">
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary"
                                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                                >
                                    Еще
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default TeacherAssignedTestsPage;
