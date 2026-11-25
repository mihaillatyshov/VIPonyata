import { useState } from "react";

import { tasksQueries } from "api/tasks";
import Loading from "components/Common/Loading";
import PageTitle from "components/Common/PageTitle";

import { useQuery } from "@tanstack/react-query";

import TasksHistoryList from "./TasksHistoryList";

import "components/Quizlet/QuizletShared.css";
import "../TasksShared.css";

import styles from "./TeacherAssignedTasksPage.module.css";

const TeacherAssignedTasksPage = () => {
    const assignmentsQuery = useQuery(tasksQueries.assignments());
    const optionsQuery = useQuery(tasksQueries.options());
    const [error, setError] = useState<string | null>(null);

    return (
        <div className={`container pb-5 ${styles.page}`}>
            <div style={{ maxWidth: "760px", margin: "0 auto" }}>
                <PageTitle title="Назначенное: таски" urlBack="/" />
                {assignmentsQuery.isError || optionsQuery.isError ? (
                    <div className="text-danger" role="alert">
                        Не удалось загрузить назначенные таски
                    </div>
                ) : assignmentsQuery.isPending || optionsQuery.isPending ? (
                    <Loading />
                ) : (
                    <div className="quizlet-main-container quizlet-main-container--plain">
                        {error && (
                            <div className="text-danger small mb-2" role="alert">
                                {error}
                            </div>
                        )}
                        <TasksHistoryList
                            assignments={assignmentsQuery.data.assignments}
                            lessons={optionsQuery.data.lessons}
                            onError={setError}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export default TeacherAssignedTasksPage;
