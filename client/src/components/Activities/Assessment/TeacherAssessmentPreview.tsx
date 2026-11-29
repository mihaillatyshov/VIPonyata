import { useCallback, useMemo, useState } from "react";
import Modal from "react-bootstrap/Modal";

import PageTitle from "components/Common/PageTitle";
import {
    studentAssessmentTaskRusNameAliases,
    TAssessmentTaskName,
    TTeacherAssessmentItems,
} from "models/Activity/Items/TAssessmentItems";

import { createAssessmentBlocks } from "./createAssessmentBlocks";
import { createAssessmentPreviewItems } from "./createAssessmentPreviewItems";
import { StudentAssessmentTask } from "./StudentAssessmentTask";
import { SetAssessmentTaskData, StudentAssessmentTaskContext } from "./StudentAssessmentTaskContext";
import { isDictationAnswerInProgress } from "./validation/isDictationAnswerInProgress";
import { validateStudentAssessmentTasksFilled } from "./validation/validateStudentAssessmentTasksFilled";

import "./TeacherAssessmentPreview.css";

interface TeacherAssessmentPreviewProps {
    tasks: TTeacherAssessmentItems;
    timelimit: string;
    onClose: () => void;
}

export const TeacherAssessmentPreview = ({ tasks, timelimit, onClose }: TeacherAssessmentPreviewProps) => {
    const [items, setItems] = useState(() => createAssessmentPreviewItems(tasks));
    const [blockId, setBlockId] = useState(0);
    const [showValidation, setShowValidation] = useState(false);
    const [isFinished, setIsFinished] = useState(false);
    const blocks = useMemo(() => createAssessmentBlocks(items), [items]);
    const errors = showValidation ? validateStudentAssessmentTasksFilled(items) : undefined;
    const setTaskData = useCallback<SetAssessmentTaskData>(({ id, data }) => {
        setItems((previous) => previous.map((item, index) => (index === id ? data : item)));
    }, []);

    return (
        <Modal show centered onHide={onClose} className="teacher-assessment-preview">
            <Modal.Header closeButton>
                <Modal.Title>Предпросмотр теста</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <div className="container pb-5" style={{ maxWidth: 800 }}>
                    <PageTitle title="タスク" />
                    {isFinished ? (
                        <div className="alert alert-success">
                            Предпросмотр завершён. Можно вернуться к редактированию.
                        </div>
                    ) : blocks.length === 0 ? (
                        <div className="text-muted">В тесте пока нет заданий.</div>
                    ) : (
                        <StudentAssessmentTaskContext value={setTaskData}>
                            <div className="student-assessment-page mt-3">
                                <div className="student-assessment-header-row mt-2">
                                    <nav
                                        className="d-flex gap-2 flex-wrap student-assessment-block-icons"
                                        aria-label="Блоки теста"
                                    >
                                        {blocks.map((block, index) => (
                                            <button
                                                key={index}
                                                type="button"
                                                className={`btn ${index === blockId ? "btn-primary" : block.some(({ itemId }) => errors?.errors[`${itemId}`]) ? "btn-danger" : "student-assessment-block-icon-default"} border rounded d-flex justify-content-center align-items-center position-relative`}
                                                style={{ width: 28, height: 36 }}
                                                aria-current={index === blockId ? "step" : undefined}
                                                onClick={() => setBlockId(index)}
                                            >
                                                {index + 1}
                                            </button>
                                        ))}
                                    </nav>
                                    {timelimit && timelimit !== "00:00:00" && (
                                        <div className="student-assessment-deadline">{timelimit}</div>
                                    )}
                                </div>
                                <hr className="student-assessment-divider" />
                                <div className="student-assessment-tasks">
                                    {blocks[blockId].map(({ item, itemId }) => {
                                        if (
                                            item.name === TAssessmentTaskName.BLOCK_BEGIN ||
                                            item.name === TAssessmentTaskName.BLOCK_END
                                        )
                                            return null;
                                        const hasError =
                                            Boolean(errors?.errors[`${itemId}`]) && !isDictationAnswerInProgress(item);
                                        return (
                                            <div
                                                key={itemId}
                                                className={`student-assessment-task__wrapper ${hasError ? "student-assessment-task__wrapper--unanswered" : ""}`}
                                            >
                                                {hasError && (
                                                    <i
                                                        className="bi bi-exclamation-circle-fill student-assessment-task__warning"
                                                        aria-label="Ответ не выбран"
                                                    />
                                                )}
                                                {item.name !== TAssessmentTaskName.IMG && (
                                                    <div className="student-assessment-task-title">
                                                        {studentAssessmentTaskRusNameAliases[item.name]}
                                                    </div>
                                                )}
                                                <StudentAssessmentTask data={item} taskId={itemId} />
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="mb-2 d-flex space-between w-100">
                                    {blockId > 0 && (
                                        <button
                                            type="button"
                                            className="btn btn-secondary mt-3 me-auto student-assessment-back-btn"
                                            onClick={() => setBlockId(blockId - 1)}
                                        >
                                            Назад
                                        </button>
                                    )}
                                    {blockId < blocks.length - 1 ? (
                                        <button
                                            type="button"
                                            className="btn btn-success mt-3 ms-auto"
                                            onClick={() => setBlockId(blockId + 1)}
                                        >
                                            Далее
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn btn-success mt-3 ms-auto"
                                            onClick={() => {
                                                setShowValidation(true);
                                                if (!validateStudentAssessmentTasksFilled(items)) setIsFinished(true);
                                            }}
                                        >
                                            Завершить
                                        </button>
                                    )}
                                </div>
                                {errors && (
                                    <div className="text-danger mt-2" role="alert">
                                        Есть невыполненные задания.
                                    </div>
                                )}
                            </div>
                        </StudentAssessmentTaskContext>
                    )}
                </div>
            </Modal.Body>
        </Modal>
    );
};
