import { useCallback } from "react";
import { Link } from "react-router-dom";

import { coursesKeys, coursesQueries } from "api/courses";
import PageTitle from "components/Common/PageTitle";
import CoursesList from "components/Courses/CoursesList";
import { teacherQuizletPaths } from "components/Quizlet/Teacher/useTeacherQuizletView";
import { useUserIsTeacher } from "libs/user";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import AssignmentsHub from "./AssignmentsHub";
import mainStyles from "./StyleMainPage.module.css";

import styles from "components/Common/StyleCommon.module.css";

const MainPage = () => {
    const isTeacher = useUserIsTeacher();
    const queryClient = useQueryClient();
    // Сводка незавершённых уроков приходит вместе со списком курсов (тот же запрос, что и в `CoursesList`).
    const unfinishedLessonsSummary = useQuery(coursesQueries.list()).data?.unfinished_lessons;

    const refreshUnfinishedSummary = useCallback(() => {
        queryClient.invalidateQueries({ queryKey: coursesKeys.list() });
    }, [queryClient]);

    return (
        <div className="container">
            {!isTeacher ? (
                <AssignmentsHub
                    unfinishedSummary={unfinishedLessonsSummary}
                    onUnfinishedChanged={refreshUnfinishedSummary}
                />
            ) : null}
            <PageTitle
                title="コース"
                rightElement={
                    isTeacher ? (
                        <Link to="/courses/create" className={styles.pageTitleAdd}>
                            <i className="bi bi-plus-lg" />
                        </Link>
                    ) : undefined
                }
            />
            {isTeacher && (
                <nav className={mainStyles.teacherAssignments} aria-label="Назначенное">
                    <Link
                        to="/teacher/assignments/tests"
                        className={`${mainStyles.teacherAssignmentLink} ${mainStyles.teacherTestsLink}`}
                    >
                        <span className={mainStyles.teacherAssignmentIcon} aria-hidden="true">
                            <i className="bi bi-file-earmark-check" />
                        </span>
                        <span className={mainStyles.teacherAssignmentText}>
                            <span className={mainStyles.teacherAssignmentLabel}>Назначенное</span>
                            <span className={mainStyles.teacherAssignmentTitle}>Тесты</span>
                        </span>
                        <i className={`bi bi-arrow-up-right ${mainStyles.teacherAssignmentArrow}`} aria-hidden="true" />
                    </Link>
                    <Link
                        to="/teacher/assignments/tasks"
                        className={`${mainStyles.teacherAssignmentLink} ${mainStyles.teacherTasksLink}`}
                    >
                        <span className={mainStyles.teacherAssignmentIcon} aria-hidden="true">
                            <i className="bi bi-list-check" />
                        </span>
                        <span className={mainStyles.teacherAssignmentText}>
                            <span className={mainStyles.teacherAssignmentLabel}>Назначенное</span>
                            <span className={mainStyles.teacherAssignmentTitle}>Таски</span>
                        </span>
                        <i className={`bi bi-arrow-up-right ${mainStyles.teacherAssignmentArrow}`} aria-hidden="true" />
                    </Link>
                    <Link
                        to={teacherQuizletPaths.assignmentsList}
                        className={`${mainStyles.teacherAssignmentLink} ${mainStyles.teacherQuizletsLink}`}
                    >
                        <span className={mainStyles.teacherAssignmentIcon} aria-hidden="true">
                            <i className="bi bi-collection" />
                        </span>
                        <span className={mainStyles.teacherAssignmentText}>
                            <span className={mainStyles.teacherAssignmentLabel}>Назначенное</span>
                            <span className={mainStyles.teacherAssignmentTitle}>Квизлеты</span>
                        </span>
                        <i className={`bi bi-arrow-up-right ${mainStyles.teacherAssignmentArrow}`} aria-hidden="true" />
                    </Link>
                </nav>
            )}
            <CoursesList />
            <p className="mt-4 mb-4 small">
                <Link to="/handwriting-test">Тест распознавания рукописного хангыля</Link>
            </p>
        </div>
    );
};

export default MainPage;
