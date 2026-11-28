import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { TStudentHub } from "api/notifications";
import { retryQuizletSession } from "api/quizlet";
import { useNotificationsHubSync } from "components/Notifications/useNotificationsHub";
import QuizletMistakesModal from "components/Quizlet/QuizletMistakesModal";
import { formatDuration } from "components/Quizlet/quizletUtils";
import { AjaxPost } from "libs/ServerAPI";
import { TUnfinishedLessonItem, TUnfinishedLessonsSummary } from "models/TLesson";

import { buildAssignmentsHubViewModel, THubAssignmentItem } from "./assignmentsHubModel";
import styles from "./StyleMainPage.module.css";

type TabKey = "pending" | "completed";

const EMPTY_HUB: TStudentHub = {
    notifications: [],
    quizletAssignments: [],
    homeworkAssignments: [],
    quizletSessions: [],
};

interface AssignmentsHubProps {
    unfinishedSummary?: TUnfinishedLessonsSummary;
    onUnfinishedChanged?: () => void;
}

const formatStartDateTime = (value: string | null): string => {
    if (!value) {
        return "-";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return new Intl.DateTimeFormat("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(date);
};

const formatStartDate = (value?: string | null): string => {
    if (!value) {
        return "-";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return new Intl.DateTimeFormat("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    }).format(date);
};

const formatAssignmentMode = (quizType?: THubAssignmentItem["quizType"]): string => {
    switch (quizType) {
        case "pair":
            return "Пары";
        case "writing":
            return "Вспомни и напечатай";
        case "flashcards":
            return "Карточки";
        default:
            return "-";
    }
};

const formatElapsedDuration = (startedAt: string, nowTimestamp: number) => {
    const startedTimestamp = new Date(startedAt).getTime();

    if (Number.isNaN(startedTimestamp)) {
        return "-";
    }

    const totalMinutes = Math.max(0, Math.round((nowTimestamp - startedTimestamp) / 60000));

    if (totalMinutes >= 60) {
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;

        if (minutes === 0) {
            return `${hours} ч`;
        }

        return `${hours} ч ${minutes} мин`;
    }

    return `${totalMinutes} мин`;
};

const getActivityPath = (activityType: string, activityId: number): string | null => {
    if (activityType === "drilling") {
        return `/drilling/${activityId}`;
    }
    if (activityType === "hieroglyph") {
        return `/hieroglyph/${activityId}`;
    }
    if (activityType === "assessment") {
        return `/assessment/${activityId}`;
    }
    return null;
};

const formatRoundedDuration = (seconds: number) => {
    const safeSeconds = Math.max(0, seconds);
    const roundedMinutes = Math.round(safeSeconds / 60);

    if (roundedMinutes >= 60) {
        const roundedHours = Math.round(roundedMinutes / 60);
        return `${roundedHours} ч`;
    }

    return `${roundedMinutes} мин`;
};

const COMPLETED_ITEMS_PREVIEW_COUNT = 10;

const getPendingAssignmentMeta = (item: THubAssignmentItem) => {
    const metaItems = [
        {
            key: "assignedAt",
            iconClassName: "bi bi-calendar3",
            value: formatStartDate(item.assignedAt ?? item.sortDate),
            isFullRow: false,
        },
    ];

    if (item.kind === "homework_assignment") {
        metaItems.push({
            key: "tasksCount",
            iconClassName: "bi bi-list-task",
            value: item.tasksCount !== null && item.tasksCount !== undefined ? `${item.tasksCount}` : "-",
            isFullRow: false,
        });
    }

    return metaItems;
};

const AssignmentsHub = ({ unfinishedSummary, onUnfinishedChanged }: AssignmentsHubProps) => {
    const navigate = useNavigate();
    const { hubQuery, refreshHub } = useNotificationsHubSync();
    const [activeTab, setActiveTab] = useState<TabKey>("pending");
    const [runningItemId, setRunningItemId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [isFinishingUnfinished, setIsFinishingUnfinished] = useState(false);
    const [nowTimestamp, setNowTimestamp] = useState(() => Date.now());
    const [showAllCompleted, setShowAllCompleted] = useState(false);
    const [mistakesSessionId, setMistakesSessionId] = useState<number | null>(null);

    const { pendingItems, completedItems, stats } = useMemo(
        () => buildAssignmentsHubViewModel(hubQuery.data ?? EMPTY_HUB),
        [hubQuery.data],
    );

    useEffect(() => {
        const timerId = window.setInterval(() => setNowTimestamp(Date.now()), 60_000);

        return () => window.clearInterval(timerId);
    }, []);

    const unfinishedItems: TUnfinishedLessonItem[] = useMemo(() => {
        if (unfinishedSummary === undefined || !unfinishedSummary.has_unfinished_lessons) {
            return [];
        }

        if (unfinishedSummary.items && unfinishedSummary.items.length > 0) {
            return unfinishedSummary.items;
        }

        if (
            unfinishedSummary.next_unfinished_activity_type !== null &&
            unfinishedSummary.next_unfinished_activity_id !== null &&
            unfinishedSummary.next_unfinished_activity_started_at !== null
        ) {
            return [
                {
                    course_name: unfinishedSummary.next_unfinished_course_name ?? "-",
                    lesson_id: unfinishedSummary.next_unfinished_lesson_id ?? 0,
                    lesson_name: unfinishedSummary.next_unfinished_lesson_name ?? "-",
                    activity_type: unfinishedSummary.next_unfinished_activity_type,
                    activity_id: unfinishedSummary.next_unfinished_activity_id,
                    activity_started_at: unfinishedSummary.next_unfinished_activity_started_at,
                },
            ];
        }

        return [];
    }, [unfinishedSummary]);

    const unfinishedLessonIds = new Set(unfinishedItems.map((item) => item.lesson_id));
    const filteredPendingItems = pendingItems.filter(
        (item) => !(item.kind === "lesson" && item.lessonId !== undefined && unfinishedLessonIds.has(item.lessonId)),
    );

    const visibleCompletedItems =
        showAllCompleted || completedItems.length <= COMPLETED_ITEMS_PREVIEW_COUNT
            ? completedItems
            : completedItems.slice(0, COMPLETED_ITEMS_PREVIEW_COUNT);

    const items = activeTab === "pending" ? filteredPendingItems : visibleCompletedItems;
    const isLoading = hubQuery.isFetching;
    const hasError = hubQuery.isError;

    useEffect(() => {
        if (activeTab !== "completed") {
            setShowAllCompleted(false);
        }
    }, [activeTab]);

    const openItem = (item: THubAssignmentItem) => {
        if (item.kind === "quizlet_assignment" && item.assignmentId !== undefined) {
            navigate(`/quizlet/assignments/${item.assignmentId}`);
            return;
        }

        if (item.kind === "homework_assignment" && item.assignmentId !== undefined) {
            if (item.status === "completed") {
                navigate(`/tasks/tries/${item.tryId}`);
                return;
            }

            navigate(`/tasks/assignments/${item.assignmentId}`);
            return;
        }

        if (item.lessonId !== undefined) {
            navigate(`/lessons/${item.lessonId}`);
        }
    };

    const handleAction = (item: THubAssignmentItem) => {
        if (runningItemId !== null) {
            return;
        }

        setActionError(null);

        if (
            item.kind === "quizlet_assignment" &&
            item.status === "completed" &&
            item.sessionId !== undefined &&
            item.assignmentId !== undefined
        ) {
            setRunningItemId(item.id);
            retryQuizletSession(item.sessionId, false)
                .then(() => {
                    navigate(`/quizlet/assignments/${item.assignmentId}`);
                    refreshHub();
                })
                .catch(() => {
                    setActionError("Не удалось запустить повторение слов");
                })
                .finally(() => {
                    setRunningItemId(null);
                });
            return;
        }

        if (item.kind !== "assessment_try" || item.activityBaseId === undefined) {
            openItem(item);
            return;
        }

        setRunningItemId(item.id);
        AjaxPost({ url: `/api/assessment/${item.activityBaseId}/newtry` })
            .then(() => {
                navigate(`/assessment/${item.activityBaseId}`);
                refreshHub();
            })
            .catch(() => {
                setActionError("Не удалось запустить тест повторно");
            })
            .finally(() => {
                setRunningItemId(null);
            });
    };

    const continueUnfinished = (item: TUnfinishedLessonItem) => {
        const path = getActivityPath(item.activity_type, item.activity_id);

        if (!path) {
            return;
        }

        AjaxPost({ url: `/api/${item.activity_type}/${item.activity_id}/continuetry` })
            .then(() => {
                navigate(path);
            })
            .catch(() => {
                setActionError("Не удалось продолжить тест");
            });
    };

    const finishUnfinished = (item: TUnfinishedLessonItem) => {
        if (isFinishingUnfinished) {
            return;
        }

        setActionError(null);
        setIsFinishingUnfinished(true);
        AjaxPost({
            url: "/api/activities/unfinished/end",
            body: {
                activity_type: item.activity_type,
                activity_id: item.activity_id,
            },
        })
            .then(() => {
                onUnfinishedChanged?.();
                refreshHub();
            })
            .catch(() => {
                setActionError("Не удалось завершить тест");
            })
            .finally(() => {
                setIsFinishingUnfinished(false);
            });
    };

    return (
        <section className={styles.assignmentsSection}>
            <QuizletMistakesModal sessionId={mistakesSessionId} onHide={() => setMistakesSessionId(null)} />
            <div className={styles.assignmentsShell}>
                <div className={styles.assignmentsMain}>
                    <div className={styles.assignmentsHeader}>
                        <h2 className={styles.sectionTitle}>Задания</h2>
                        <div className={styles.tabsRow}>
                            <button
                                type="button"
                                className={`${styles.tabButton} ${activeTab === "pending" ? styles.tabButtonActive : ""}`}
                                onClick={() => setActiveTab("pending")}
                                aria-pressed={activeTab === "pending"}
                            >
                                Не выполнено
                                <span className={styles.tabCounter}>{pendingItems.length}</span>
                            </button>
                            <button
                                type="button"
                                className={`${styles.tabButton} ${activeTab === "completed" ? styles.tabButtonActive : ""}`}
                                onClick={() => setActiveTab("completed")}
                                aria-pressed={activeTab === "completed"}
                            >
                                Выполнено
                                <span className={styles.tabCounter}>{completedItems.length}</span>
                            </button>
                        </div>
                    </div>

                    {actionError ? <div className="alert alert-warning mb-3">{actionError}</div> : null}

                    <div className={styles.assignmentsBody}>
                        <div className={styles.assignmentsList}>
                            {isLoading && items.length === 0 ? (
                                <div className={styles.emptyState}>Загрузка заданий...</div>
                            ) : null}
                            {hasError && items.length === 0 ? (
                                <div className={styles.emptyState}>Не удалось загрузить задания.</div>
                            ) : null}

                            {activeTab === "pending"
                                ? unfinishedItems.map((item) => (
                                      <article
                                          key={`unfinished_${item.activity_type}_${item.activity_id}`}
                                          className={`${styles.assignmentCard} ${styles.assignmentCardActive}`}
                                      >
                                          <div className={styles.assignmentInfo}>
                                              <div className={styles.assignmentHeading}>
                                                  <div className={styles.assignmentTitle}>{item.lesson_name}</div>
                                                  <span className={styles.assignmentType}>Тест</span>
                                              </div>
                                              <div className={styles.assignmentMeta}>
                                                  <span>Начало: {formatStartDateTime(item.activity_started_at)}</span>
                                                  <span>
                                                      В тесте:{" "}
                                                      {formatElapsedDuration(item.activity_started_at, nowTimestamp)}
                                                  </span>
                                              </div>
                                          </div>
                                          <div className={styles.assignmentActions}>
                                              <button
                                                  type="button"
                                                  className={`btn ${styles.assignmentButton} ${styles.assignmentButtonPrimary}`}
                                                  onClick={() => continueUnfinished(item)}
                                                  disabled={isFinishingUnfinished}
                                              >
                                                  Продолжить
                                              </button>
                                              <button
                                                  type="button"
                                                  className={`btn ${styles.assignmentButton} ${styles.assignmentButtonDanger}`}
                                                  onClick={() => finishUnfinished(item)}
                                                  disabled={isFinishingUnfinished}
                                              >
                                                  Завершить
                                              </button>
                                          </div>
                                      </article>
                                  ))
                                : null}

                            {items.map((item) => (
                                <article key={item.id} className={styles.assignmentCard}>
                                    <div className={styles.assignmentInfo}>
                                        <div className={styles.assignmentHeading}>
                                            <div className={styles.assignmentTitle}>{item.title}</div>
                                            <span
                                                className={`${styles.assignmentType} ${
                                                    item.kind === "homework_assignment"
                                                        ? styles.assignmentTypeTask
                                                        : item.kind === "quizlet_assignment"
                                                          ? styles.assignmentTypeQuizlet
                                                          : ""
                                                }`}
                                            >
                                                {item.typeLabel}
                                            </span>
                                            {item.kind === "quizlet_assignment" ? (
                                                <span className={styles.assignmentMode}>
                                                    {formatAssignmentMode(item.quizType)}
                                                </span>
                                            ) : null}
                                        </div>
                                        {activeTab === "pending" ? (
                                            <div className={styles.assignmentPendingMetaGrid}>
                                                {getPendingAssignmentMeta(item).map((metaItem) => (
                                                    <div
                                                        key={metaItem.key}
                                                        className={`${styles.assignmentPendingMetaItem} ${metaItem.isFullRow ? styles.assignmentPendingMetaItemFullRow : ""}`}
                                                    >
                                                        <i className={metaItem.iconClassName} aria-hidden="true" />
                                                        <span>{metaItem.value}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : null}
                                        {activeTab === "completed" ? (
                                            <div className={styles.assignmentResultGrid}>
                                                <div className={styles.assignmentResultItem}>
                                                    <i className="bi bi-calendar3" aria-hidden="true" />
                                                    <span>{formatStartDate(item.startedAt)}</span>
                                                </div>
                                                <div className={styles.assignmentResultItem}>
                                                    <i className="bi bi-clock" aria-hidden="true" />
                                                    <span>
                                                        {item.elapsedSeconds !== null &&
                                                        item.elapsedSeconds !== undefined
                                                            ? formatDuration(item.elapsedSeconds)
                                                            : "-"}
                                                    </span>
                                                </div>
                                                <div className={styles.assignmentResultItem}>
                                                    <i className="bi bi-x-lg" aria-hidden="true" />
                                                    <span>{item.mistakesCount ?? "-"}</span>
                                                </div>
                                                <div className={styles.assignmentResultItem}>
                                                    <i className="bi bi-check-lg" aria-hidden="true" />
                                                    <span>{item.correctAnswersCount ?? "-"}</span>
                                                </div>
                                                {item.kind === "quizlet_assignment" ? (
                                                    <div className={styles.assignmentResultItem}>
                                                        <i className="bi bi-hourglass-split" aria-hidden="true" />
                                                        <span>{item.skippedWordsCount ?? "-"}</span>
                                                    </div>
                                                ) : null}
                                            </div>
                                        ) : null}
                                        {item.kind === "quizlet_assignment" ? (
                                            <div
                                                className={`${styles.assignmentPendingMetaItem} ${styles.assignmentDictionaryRow}`}
                                            >
                                                <div className={styles.assignmentDictionaryTags}>
                                                    <span className={styles.assignmentWordCount}>
                                                        Слов: {item.totalWords ?? "-"}
                                                    </span>
                                                    {item.dictionaries?.length ? (
                                                        item.dictionaries.map((dictionary) => (
                                                            <Link
                                                                key={dictionary.path}
                                                                to={dictionary.path}
                                                                className={styles.assignmentDictionaryTag}
                                                            >
                                                                {dictionary.title}
                                                            </Link>
                                                        ))
                                                    ) : (
                                                        <span>-</span>
                                                    )}
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>
                                    <div className={styles.assignmentActions}>
                                        {item.status === "completed" &&
                                        item.sessionId !== undefined &&
                                        (item.mistakesCount ?? 0) > 0 ? (
                                            <button
                                                type="button"
                                                className={`btn ${styles.assignmentButton} ${styles.assignmentButtonNeutral}`}
                                                onClick={() => setMistakesSessionId(item.sessionId!)}
                                            >
                                                Показать ошибки
                                            </button>
                                        ) : null}
                                        <button
                                            type="button"
                                            className={`btn ${styles.assignmentButton} ${styles.assignmentButtonPrimary}`}
                                            onClick={() => handleAction(item)}
                                            disabled={runningItemId !== null}
                                        >
                                            {runningItemId === item.id ? "Открываем..." : item.buttonLabel}
                                        </button>
                                    </div>
                                </article>
                            ))}

                            {activeTab === "completed" && completedItems.length > COMPLETED_ITEMS_PREVIEW_COUNT ? (
                                <button
                                    type="button"
                                    className={`btn ${styles.assignmentButton} ${styles.assignmentButtonNeutral} ${styles.showAllButton}`}
                                    onClick={() => setShowAllCompleted((prev) => !prev)}
                                >
                                    {showAllCompleted ? "Скрыть" : "Посмотреть всё"}
                                </button>
                            ) : null}
                        </div>

                        <aside className={styles.statsCard}>
                            <div className={styles.statsImageWrap}>
                                <img
                                    src="/img/achievements/babies.png"
                                    alt=""
                                    className={styles.statsImage}
                                    aria-hidden="true"
                                />
                            </div>
                            <div className={styles.statsContent}>
                                <div className={styles.statsGroup}>
                                    <div className={styles.statsTitle}>Статистика ワードラボ</div>
                                    <div className={styles.statRow}>
                                        <span>Повторено</span>
                                        <strong>{stats.reviewWords} слов</strong>
                                    </div>
                                    <div className={styles.statRow}>
                                        <span>Время</span>
                                        <strong>{formatRoundedDuration(stats.reviewSeconds)}</strong>
                                    </div>
                                </div>

                                <div className={styles.statsDivider} />

                                <div className={styles.statsGroup}>
                                    <div className={styles.statsTitle}>Статистика тестов</div>
                                    <div className={styles.statRow}>
                                        <span>Выполнено</span>
                                        <strong>{stats.testsCompleted} тестов</strong>
                                    </div>
                                    <div className={styles.statRow}>
                                        <span>Время</span>
                                        <strong>{formatRoundedDuration(stats.testsSeconds)}</strong>
                                    </div>
                                </div>
                            </div>
                        </aside>
                    </div>
                </div>
            </div>
        </section>
    );
};

export default AssignmentsHub;
