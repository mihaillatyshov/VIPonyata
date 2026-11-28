import { TStudentHub, TStudentQuizletAssignmentRecord } from "api/notifications";
import type { QuizletModeDetails } from "components/Quizlet/shared/quizletTagLabels";
import { studentQuizletPaths } from "components/Quizlet/Student/studentQuizletRoutes";
import { TStudentNotificationActivity } from "models/TNotification";
import { TQuizletAssignment } from "models/TQuizlet";

export interface THubAssignmentItem {
    id: string;
    title: string;
    typeLabel: string;
    buttonLabel: string;
    status: "pending" | "completed";
    kind: "lesson" | "assessment_try" | "final_boss_try" | "quizlet_assignment" | "homework_assignment";
    lessonId?: number;
    activityBaseId?: number;
    assignmentId?: number;
    sessionId?: number;
    tryId?: number;
    sortDate: string | null;
    assignedAt?: string | null;
    startedAt?: string | null;
    quizType?: TQuizletAssignment["quiz_type"];
    quizletMode?: QuizletModeDetails;
    translationDirection?: TQuizletAssignment["translation_direction"];
    dictionaries?: Array<{ title: string; path: string }>;
    totalWords?: number | null;
    tasksCount?: number | null;
    elapsedSeconds?: number | null;
    mistakesCount?: number | null;
    correctAnswersCount?: number | null;
    skippedWordsCount?: number | null;
}

export interface THubStats {
    reviewWords: number;
    reviewSeconds: number;
    testsCompleted: number;
    testsSeconds: number;
}

export interface TAssignmentsHubViewModel {
    pendingItems: THubAssignmentItem[];
    completedItems: THubAssignmentItem[];
    stats: THubStats;
}

const parseDate = (value?: string | null) => {
    if (!value) {
        return null;
    }

    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
};

const getElapsedSeconds = (start?: string | null, end?: string | null) => {
    const startTimestamp = parseDate(start);
    const endTimestamp = parseDate(end);

    if (startTimestamp === null || endTimestamp === null || endTimestamp < startTimestamp) {
        return 0;
    }

    return Math.round((endTimestamp - startTimestamp) / 1000);
};

const sortByDateDesc = (left: THubAssignmentItem, right: THubAssignmentItem) => {
    return (parseDate(right.sortDate) ?? 0) - (parseDate(left.sortDate) ?? 0);
};

const dedupeAssignmentItems = (items: THubAssignmentItem[]) => {
    const itemsById = new Map<string, THubAssignmentItem>();

    items.forEach((item) => {
        const existingItem = itemsById.get(item.id);

        if (!existingItem || sortByDateDesc(item, existingItem) < 0) {
            itemsById.set(item.id, item);
        }
    });

    return [...itemsById.values()].sort(sortByDateDesc);
};

const getAssignmentDictionaries = (item: TStudentQuizletAssignmentRecord) =>
    (item.subgroups ?? []).map((subgroup) => ({
        title: subgroup.title,
        path:
            subgroup.group_id !== undefined
                ? studentQuizletPaths.viewTopic(subgroup.group_id, subgroup.id)
                : studentQuizletPaths.personalTopic(subgroup.id),
    }));

export const buildAssignmentsHubViewModel = ({
    notifications,
    quizletAssignments,
    homeworkAssignments,
    quizletSessions,
}: TStudentHub): TAssignmentsHubViewModel => {
    const studentNotifications = notifications.filter((item) => item.deleted !== true);

    const latestLessonNotifications = new Map<number, THubAssignmentItem>();
    studentNotifications
        .filter((item) => item.type === "lesson")
        .forEach((item) => {
            const nextItem: THubAssignmentItem = {
                id: `lesson_${item.lesson_id}`,
                title: item.lesson.name,
                typeLabel: "Тест",
                buttonLabel: "Начать",
                status: "pending",
                kind: "lesson",
                lessonId: item.lesson_id,
                sortDate: item.creation_datetime,
                assignedAt: item.creation_datetime,
            };
            const prevItem = latestLessonNotifications.get(item.lesson_id);
            if (!prevItem || sortByDateDesc(nextItem, prevItem) < 0) {
                latestLessonNotifications.set(item.lesson_id, nextItem);
            }
        });

    const completedTestNotifications = studentNotifications.filter(
        (item): item is TStudentNotificationActivity =>
            item.type === "assessment_try" || item.type === "final_boss_try",
    );

    const completedTestItems = dedupeAssignmentItems(
        completedTestNotifications.map<THubAssignmentItem>((item) => ({
            id: `${item.type}_${item.activity_try_id}`,
            title: item.lesson.name,
            typeLabel: "Тест",
            buttonLabel: item.type === "assessment_try" ? "Пройти снова" : "Открыть урок",
            status: "completed",
            kind: item.type,
            lessonId: item.lesson.id,
            activityBaseId: item.activity_try.base_id,
            sortDate: item.activity_try.end_datetime || item.creation_datetime,
            startedAt: item.activity_try.start_datetime,
            elapsedSeconds:
                item.activity_try.elapsed_seconds ??
                (item.activity_try.start_datetime && item.activity_try.end_datetime
                    ? getElapsedSeconds(item.activity_try.start_datetime, item.activity_try.end_datetime)
                    : null),
            mistakesCount: item.activity_try.mistakes_count,
            correctAnswersCount: item.activity_try.correct_answers ?? null,
        })),
    );

    const completedTestLessonIds = new Set(
        completedTestItems
            .map((item) => item.lessonId)
            .filter((lessonId): lessonId is number => lessonId !== undefined),
    );

    const pendingReviewItems = dedupeAssignmentItems(
        quizletAssignments
            .filter((item) => item.result === null || item.active_session_id !== null)
            .map<THubAssignmentItem>((item) => ({
                id: `quizlet_${item.assignment.id}`,
                title: item.assignment.title,
                typeLabel: "Слова",
                buttonLabel: item.active_session_id !== null ? "Продолжить" : "Начать",
                status: "pending",
                kind: "quizlet_assignment",
                assignmentId: item.assignment.id,
                sortDate: item.target.assigned_at,
                assignedAt: item.target.assigned_at,
                quizType: item.assignment.quiz_type,
                quizletMode: item.assignment,
                translationDirection: item.assignment.translation_direction,
                dictionaries: getAssignmentDictionaries(item),
                totalWords: item.assignment.max_words,
            })),
    );

    const completedReviewItems = dedupeAssignmentItems([
        ...quizletSessions.flatMap<THubAssignmentItem>((session) => {
            const record = quizletAssignments.find((item) => item.assignment.id === session.assignment_id);
            if (!session.is_finished || !record) {
                return [];
            }

            return [
                {
                    id: `quizlet_session_${session.id}`,
                    title: record.assignment.title,
                    typeLabel: "Слова",
                    buttonLabel: "Повторить",
                    dictionaries: getAssignmentDictionaries(record),
                    quizType: session.quiz_type,
                    quizletMode: session,
                    totalWords: session.total_words,
                    status: "completed",
                    kind: "quizlet_assignment",
                    assignmentId: record.assignment.id,
                    sessionId: session.id,
                    sortDate: session.ended_at ?? session.updated_at,
                    startedAt: session.started_at,
                    elapsedSeconds: session.elapsed_seconds,
                    mistakesCount: session.incorrect_answers,
                    correctAnswersCount: session.correct_answers,
                    skippedWordsCount: session.skipped_words,
                },
            ];
        }),
        ...quizletAssignments
            .filter(
                (item) =>
                    item.result !== null && !quizletSessions.some((session) => session.id === item.result!.session_id),
            )
            .map<THubAssignmentItem>((item) => ({
                id: `quizlet_session_${item.result!.session_id}`,
                title: item.assignment.title,
                typeLabel: "Слова",
                buttonLabel: "Повторить",
                sessionId: item.result!.session_id,
                quizType: item.assignment.quiz_type,
                quizletMode: item.assignment,
                totalWords: item.assignment.max_words,
                dictionaries: getAssignmentDictionaries(item),
                status: "completed",
                kind: "quizlet_assignment",
                assignmentId: item.assignment.id,
                sortDate: item.result?.completed_at || item.target.completed_at,
                startedAt: item.target.assigned_at,
                elapsedSeconds: item.result?.elapsed_seconds ?? null,
                mistakesCount: item.result?.incorrect_answers ?? null,
                correctAnswersCount: item.result?.correct_answers ?? null,
                skippedWordsCount: item.result?.skipped_words ?? null,
            })),
    ]);

    const pendingHomeworkItems = dedupeAssignmentItems(
        homeworkAssignments
            .filter((item) => item.try === null || item.try.end_datetime === null)
            .map<THubAssignmentItem>((item) => ({
                id: `homework_${item.assignment.id}`,
                title: item.assignment.title,
                typeLabel: "Мини-тест",
                buttonLabel: item.active_try_id !== null ? "Продолжить" : "Начать",
                status: "pending",
                kind: "homework_assignment",
                assignmentId: item.assignment.id,
                sortDate: item.target.assigned_at,
                assignedAt: item.target.assigned_at,
                tasksCount: item.tasks.length,
            })),
    );

    const completedHomeworkItems = dedupeAssignmentItems(
        homeworkAssignments
            .flatMap((item) =>
                (item.tries ?? (item.try ? [item.try] : [])).map((attempt) => ({ ...item, try: attempt })),
            )
            .filter((item) => item.try !== null && item.try.end_datetime !== null)
            .map<THubAssignmentItem>((item) => ({
                id: `homework_try_${item.try!.id}`,
                tryId: item.try!.id,
                title: item.assignment.title,
                typeLabel: "Мини-тест",
                buttonLabel: "Открыть результат",
                status: "completed",
                kind: "homework_assignment",
                assignmentId: item.assignment.id,
                sortDate: item.try?.end_datetime || item.target.completed_at,
                assignedAt: item.target.assigned_at,
                startedAt: item.try?.start_datetime,
                elapsedSeconds:
                    item.try?.elapsed_seconds ??
                    (item.try?.start_datetime && item.try?.end_datetime
                        ? getElapsedSeconds(item.try.start_datetime, item.try.end_datetime)
                        : null),
                tasksCount: item.tasks.length,
                mistakesCount:
                    item.try?.checked_tasks.reduce((sum, task) => sum + (task?.mistakes_count || 0), 0) ?? null,
                correctAnswersCount: item.try?.correct_answers ?? null,
            })),
    );

    const pendingLessonItems = [...latestLessonNotifications.values()].filter(
        (item) => item.lessonId === undefined || !completedTestLessonIds.has(item.lessonId),
    );

    const pendingItems = dedupeAssignmentItems([...pendingLessonItems, ...pendingReviewItems, ...pendingHomeworkItems]);
    const completedItems = dedupeAssignmentItems([
        ...completedTestItems,
        ...completedReviewItems,
        ...completedHomeworkItems,
    ]);
    const completedQuizletSessions = quizletSessions.filter((session) => session.is_finished);
    const resultsWithoutSession = quizletAssignments.filter(
        (item) =>
            item.result !== null && !completedQuizletSessions.some((session) => session.id === item.result!.session_id),
    );

    const stats: THubStats = {
        reviewWords:
            resultsWithoutSession.reduce((sum, item) => sum + (item.result?.total_words ?? 0), 0) +
            completedQuizletSessions.reduce((sum, item) => sum + item.total_words, 0),
        reviewSeconds:
            resultsWithoutSession.reduce((sum, item) => sum + (item.result?.elapsed_seconds ?? 0), 0) +
            completedQuizletSessions.reduce((sum, item) => sum + item.elapsed_seconds, 0),
        testsCompleted: completedTestNotifications.length + completedHomeworkItems.length,
        testsSeconds:
            completedTestNotifications.reduce(
                (sum, item) =>
                    sum +
                    (item.activity_try.elapsed_seconds ??
                        getElapsedSeconds(item.activity_try.start_datetime, item.activity_try.end_datetime)),
                0,
            ) + completedHomeworkItems.reduce((sum, item) => sum + (item.elapsedSeconds ?? 0), 0),
    };

    return {
        pendingItems,
        completedItems,
        stats,
    };
};
