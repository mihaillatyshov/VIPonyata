import { Dispatch, useMemo, useState } from "react";
import { Modal } from "react-bootstrap";

import { TTasksOptions } from "api/tasks";
import { AssessmentTaskPreviewContent } from "components/Activities/Assessment/AssessmentTaskPreview";
import { assessmentTaskRusNameAliases } from "models/Activity/Items/TAssessmentItems";
import { TTaskBankItem } from "models/TTasks";

import { AssignmentWizardAction, AssignmentWizardState } from "./assignmentWizard";
import { groupTaskBankItemsByBlock } from "./tasksUtils";

import "./TasksAssignStep.css";

interface TasksAssignStepProps {
    options: TTasksOptions;
    bankItems: TTaskBankItem[];
    wizard: AssignmentWizardState;
    dispatch: Dispatch<AssignmentWizardAction>;
    availableTasks: TTaskBankItem[];
    selectedTaskIds: number[];
    onConfirm: () => void;
}

const Icon = ({ name }: { name: string }) => <i className={`bi bi-${name}`} aria-hidden="true" />;
const TaskType = ({ item }: { item: TTaskBankItem }) => (
    <span className="assembly-task-type">
        <Icon name={item.task.name === "audio" ? "headphones" : "check2-square"} />
        {assessmentTaskRusNameAliases[item.task.name]}
    </span>
);

const TasksAssignStep = ({
    options,
    bankItems,
    wizard,
    dispatch,
    availableTasks,
    selectedTaskIds,
    onConfirm,
}: TasksAssignStepProps) => {
    const [lessonSearch, setLessonSearch] = useState("");
    const [expandedPreview, setExpandedPreview] = useState(false);
    const filteredLessons = options.lessons.filter((lesson) =>
        lesson.name.toLocaleLowerCase().includes(lessonSearch.trim().toLocaleLowerCase()),
    );
    const previewTask = availableTasks.find((item) => item.id === wizard.previewTaskId) ?? availableTasks[0] ?? null;
    const selectedTasks = availableTasks.filter((item) => selectedTaskIds.includes(item.id));
    const lessonCounts = useMemo(() => {
        const counts = new Map<number, number>();
        bankItems.forEach((item) => {
            const id = item.lesson_id ?? -1;
            counts.set(id, (counts.get(id) ?? 0) + 1);
        });
        return counts;
    }, [bankItems]);
    const tasksByLesson = useMemo(() => {
        const lessons = new Map<number, TTaskBankItem[]>();
        availableTasks.forEach((item) => {
            const id = item.lesson_id ?? -1;
            const items = lessons.get(id) ?? [];
            items.push(item);
            lessons.set(id, items);
        });
        return [...lessons.entries()];
    }, [availableTasks]);
    const previewButton = (item: TTaskBankItem) => (
        <button
            type="button"
            className="assembly-icon-button"
            aria-label={`Предпросмотр: ${item.title}`}
            onClick={() => dispatch({ type: "setPreview", taskId: item.id })}
        >
            <Icon name="eye" />
        </button>
    );

    return (
        <div className="task-assembly">
            <header className="assembly-header">
                <span className="assembly-logo">
                    <Icon name="layers" />
                </span>
                <div>
                    <h2>Сборка упражнения</h2>
                    <p>Выберите задания из нескольких уроков</p>
                </div>
                <span className="assembly-draft">
                    <Icon name="pencil" /> Черновик
                </span>
            </header>
            <section className="assembly-settings">
                <h3 className="assembly-settings-title">
                    Название и ученики
                    {wizard.studentId !== null ? (
                        <span className="assembly-count">
                            {options.students.find((student) => student.id === wizard.studentId)?.nickname}
                        </span>
                    ) : null}
                </h3>
                <div className="assembly-settings-content">
                    <input
                        className="form-control"
                        aria-label="Название задания"
                        value={wizard.title}
                        placeholder="Например: Повторение слов N4"
                        onChange={(event) => dispatch({ type: "setTitle", title: event.target.value })}
                    />
                    <div className="assembly-students" role="group" aria-label="Ученики">
                        {options.students.map((student) => (
                            <label key={student.id} className={wizard.studentId === student.id ? "is-selected" : ""}>
                                <input
                                    type="checkbox"
                                    checked={wizard.studentId === student.id}
                                    onChange={() => dispatch({ type: "toggleStudent", studentId: student.id })}
                                />
                                {student.nickname} ({student.name})
                            </label>
                        ))}
                    </div>
                </div>
            </section>
            <div className="assembly-columns">
                <section className="assembly-panel assembly-lessons">
                    <h3>
                        <Icon name="book" /> 1. Уроки
                    </h3>
                    <div className="assembly-search">
                        <Icon name="search" />
                        <input
                            type="search"
                            placeholder="Поиск урока"
                            aria-label="Поиск уроков"
                            value={lessonSearch}
                            onChange={(event) => setLessonSearch(event.target.value)}
                        />
                    </div>
                    <div className="assembly-lesson-list">
                        {filteredLessons.map((lesson) => (
                            <label
                                key={lesson.id}
                                className={wizard.lessonIds.includes(lesson.id) ? "is-selected" : ""}
                            >
                                <input
                                    type="checkbox"
                                    checked={wizard.lessonIds.includes(lesson.id)}
                                    onChange={() => dispatch({ type: "toggleLesson", lessonId: lesson.id })}
                                />
                                <span>{lesson.name}</span>
                                <span className="assembly-count">{lessonCounts.get(lesson.id) ?? 0}</span>
                            </label>
                        ))}
                        {filteredLessons.length === 0 ? <p className="assembly-empty">Уроки не найдены.</p> : null}
                    </div>
                </section>
                <section className="assembly-panel assembly-exercises">
                    <div className="assembly-panel-heading">
                        <h3>
                            <Icon name="list-ul" /> 2. Задания
                        </h3>
                        <span className="assembly-count">Выбрано: {selectedTasks.length}</span>
                    </div>
                    <div className="assembly-exercise-list">
                        {tasksByLesson.map(([lessonId, items]) => (
                            <details className="assembly-lesson-group" key={lessonId} open>
                                <summary>
                                    <Icon name="folder" />
                                    <strong>
                                        {options.lessons.find((lesson) => lesson.id === lessonId)?.name ?? "Без урока"}
                                    </strong>
                                    <span>{items.length} зад.</span>
                                    <Icon name="chevron-up" />
                                </summary>
                                {groupTaskBankItemsByBlock(items).map((group) => (
                                    <div key={group.key} className="assembly-block">
                                        {group.title !== "Без блока" ? (
                                            <div className="assembly-block-title">{group.title}</div>
                                        ) : null}
                                        {group.items.map((item) => (
                                            <div
                                                key={item.id}
                                                className={`assembly-task ${selectedTaskIds.includes(item.id) ? "is-selected" : ""}`}
                                            >
                                                <label className="assembly-task-label">
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedTaskIds.includes(item.id)}
                                                        onChange={() =>
                                                            dispatch({ type: "toggleTask", taskId: item.id })
                                                        }
                                                    />
                                                    <span className="assembly-task-copy">
                                                        <strong>{item.title}</strong>
                                                        <TaskType item={item} />
                                                        {wizard.studentId !== null &&
                                                        (item.completion_count ?? 0) > 0 ? (
                                                            <span className="assembly-completion">
                                                                Выполнено: {item.completion_count}
                                                            </span>
                                                        ) : null}
                                                    </span>
                                                </label>
                                                {previewButton(item)}
                                            </div>
                                        ))}
                                    </div>
                                ))}
                            </details>
                        ))}
                        {availableTasks.length === 0 ? (
                            <p className="assembly-empty">
                                {wizard.lessonIds.length === 0
                                    ? "Выберите уроки слева, чтобы увидеть задания."
                                    : "В выбранных уроках пока нет заданий."}
                            </p>
                        ) : null}
                    </div>
                </section>
                <section className="assembly-panel assembly-result">
                    <div className="assembly-panel-heading">
                        <h3>
                            <Icon name="layers" /> 3. Сборка
                        </h3>
                        <span className="assembly-total">Заданий: {selectedTasks.length}</span>
                    </div>
                    <div className="assembly-selected-list">
                        {selectedTasks.map((item, index) => (
                            <div
                                key={item.id}
                                className={`assembly-task assembly-selected-task ${previewTask?.id === item.id ? "is-active" : ""}`}
                            >
                                <span className="assembly-number">{index + 1}</span>
                                <span className="assembly-task-copy">
                                    <strong>{item.title}</strong>
                                    <TaskType item={item} />
                                </span>
                                {previewButton(item)}
                                <button
                                    type="button"
                                    className="assembly-icon-button assembly-remove"
                                    aria-label={`Убрать: ${item.title}`}
                                    onClick={() => dispatch({ type: "toggleTask", taskId: item.id })}
                                >
                                    <Icon name="trash" />
                                </button>
                            </div>
                        ))}
                        {selectedTasks.length === 0 ? (
                            <p className="assembly-empty">Отметьте задания, которые войдут в упражнение.</p>
                        ) : null}
                    </div>
                    <section className="assembly-preview">
                        <div className="assembly-preview-heading">
                            <h4>
                                <Icon name="eye" /> Предпросмотр
                            </h4>
                            <button
                                type="button"
                                className="assembly-icon-button"
                                aria-label="Развернуть предпросмотр"
                                disabled={previewTask === null}
                                onClick={() => setExpandedPreview(true)}
                            >
                                <Icon name="arrows-angle-expand" />
                            </button>
                        </div>
                        <div className="assembly-preview-content">
                            {previewTask ? (
                                <AssessmentTaskPreviewContent key={previewTask.id} task={previewTask.task} />
                            ) : (
                                <p className="assembly-empty">Нажмите на значок глаза рядом с заданием.</p>
                            )}
                        </div>
                    </section>
                    <button
                        type="button"
                        className="assembly-submit"
                        onClick={onConfirm}
                        disabled={selectedTasks.length === 0 || wizard.studentId === null}
                    >
                        <Icon name="layers" /> Собрать упражнение
                    </button>
                    {wizard.studentId === null ? (
                        <span className="assembly-submit-hint">Выберите ученика в настройках выше</span>
                    ) : null}
                </section>
            </div>
            <Modal show={expandedPreview} onHide={() => setExpandedPreview(false)} size="lg" centered>
                <Modal.Header closeButton>
                    <Modal.Title>{previewTask?.title ?? "Предпросмотр"}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {expandedPreview && previewTask ? <AssessmentTaskPreviewContent task={previewTask.task} /> : null}
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default TasksAssignStep;
