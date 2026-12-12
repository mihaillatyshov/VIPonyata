import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
    createTaskBankLesson,
    deleteTaskBankItem,
    renameTaskBankLesson,
    restoreTaskBankItem,
    saveTaskBankItem,
    setTaskBankLessonHidden,
    tasksKeys,
    TTaskBank,
    TTaskBankItemDraft,
    TTasksLessonOption,
    uploadTaskBankLessonImage,
} from "api/tasks";
import SelectTypeModal from "components/Activities/Assessment/ProcessingPage/SelectTypeModal";
import {
    assessmentTaskRusNameAliases,
    getTeacherAssessmentTaskDefaultData,
    TAssessmentTaskName,
} from "models/Activity/Items/TAssessmentItems";
import { TTaskBankItem } from "models/TTasks";

import { useQueryClient } from "@tanstack/react-query";

import TaskBankLessonCards from "./TaskBankLessonCards";
import { buildTaskLessonCards, groupTaskBankItemsByBlock } from "./tasksUtils";
import TeacherTaskEditor from "./TeacherTaskEditor";

import "./TaskBankSection.css";

const TaskBankLessonBreadcrumb = ({
    lessonName,
    category,
    onRename,
}: {
    lessonName?: string | null;
    category: string;
    onRename?: () => void;
}) => (
    <div className="tasks-bank-breadcrumb d-flex align-items-center gap-2 flex-wrap">
        <Link
            to={category === "standalone" ? "/tasks/bank/standalone" : "/tasks/bank"}
            className="tasks-bank-breadcrumb-link"
        >
            {category === "standalone" ? "Отдельные уроки" : "Из существующих тестов"}
        </Link>
        <span className="text-muted">/</span>
        <span className="tasks-bank-lesson-name">
            {lessonName ?? "Урок"}
            {onRename ? (
                <button
                    type="button"
                    className="tasks-bank-rename-button"
                    aria-label="Переименовать урок"
                    title="Переименовать урок"
                    onClick={onRename}
                >
                    <i className="bi bi-pencil" aria-hidden="true" />
                </button>
            ) : null}
        </span>
    </div>
);

interface TaskBankItemEditorProps {
    editor: TTaskBankItemDraft;
    lessons: TTasksLessonOption[];
    isSaving: boolean;
    onChange: (update: (editor: TTaskBankItemDraft) => TTaskBankItemDraft) => void;
    onSave: () => void;
    onCancel: () => void;
}

const TaskBankItemEditor = ({ editor, lessons, isSaving, onChange, onSave, onCancel }: TaskBankItemEditorProps) => (
    <>
        <div className="tasks-editor-meta-row">
            <div className="tasks-editor-title-field">
                <label className="form-label">Название</label>
                <input
                    className="form-control"
                    value={editor.title}
                    onChange={(event) => {
                        const title = event.target.value;
                        onChange((prev) => ({ ...prev, title }));
                    }}
                />
            </div>
            <div className="tasks-editor-lesson-field">
                <label className="form-label">Урок</label>
                <select
                    className="form-select"
                    value={editor.lesson_id ?? ""}
                    onChange={(event) => {
                        const lessonId = event.target.value ? Number(event.target.value) : null;
                        onChange((prev) => ({ ...prev, lesson_id: lessonId }));
                    }}
                >
                    <option value="">Нерассортированное</option>
                    {lessons.map((lesson) => (
                        <option key={lesson.id} value={lesson.id}>
                            {lesson.source === "standalone" ? "Отдельный урок: " : "Из теста: "}
                            {lesson.name}
                        </option>
                    ))}
                </select>
            </div>
        </div>
        <div className="tasks-editor-surface">
            <div className="tasks-editor-title">{assessmentTaskRusNameAliases[editor.task.name]}</div>
            <TeacherTaskEditor task={editor.task} onChangeTask={(task) => onChange((prev) => ({ ...prev, task }))} />
        </div>
        <div className="d-flex gap-2">
            <button type="button" className="btn btn-success" onClick={onSave} disabled={isSaving}>
                {isSaving ? "Сохраняем..." : editor.id === undefined ? "Создать" : "Сохранить"}
            </button>
            <button type="button" className="btn btn-outline-secondary" onClick={onCancel}>
                Отмена
            </button>
        </div>
    </>
);

interface LessonTaskListProps {
    items: TTaskBankItem[];
    onOpen: (item: TTaskBankItem) => void;
    onDelete?: (itemId: number) => void;
    onRestore?: (itemId: number) => void;
    restoringItemId?: number | null;
    confirmDeleteItemId?: number | null;
    isDeleting?: boolean;
    onConfirmDelete?: () => void;
    onCancelDelete?: () => void;
}

const LessonTaskList = ({
    items,
    onOpen,
    onDelete,
    onRestore,
    restoringItemId,
    confirmDeleteItemId,
    isDeleting,
    onConfirmDelete,
    onCancelDelete,
}: LessonTaskListProps) => (
    <div className="d-flex flex-column gap-3 mt-3">
        {groupTaskBankItemsByBlock(items).map((group) => (
            <div key={group.key}>
                <div className="small fw-semibold text-secondary mb-2">{group.title}</div>
                <div className="d-flex flex-column gap-3">
                    {group.items.map((item) => (
                        <div
                            key={item.id}
                            className="tasks-bank-lesson-item border rounded p-3 d-flex align-items-start gap-2"
                        >
                            <button
                                type="button"
                                className="tasks-lesson-card__content flex-grow-1 text-start"
                                onClick={() => onOpen(item)}
                            >
                                <div className="fw-semibold">{item.title}</div>
                                <div className="small text-muted mt-2">
                                    {assessmentTaskRusNameAliases[item.task.name]}
                                </div>
                            </button>
                            {onDelete ? (
                                <div className="d-flex gap-1 flex-wrap align-items-center">
                                    {confirmDeleteItemId === item.id ? (
                                        <>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-danger"
                                                disabled={isDeleting}
                                                onClick={onConfirmDelete}
                                            >
                                                {isDeleting ? "Удаляем…" : "Точно?"}
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-secondary"
                                                disabled={isDeleting}
                                                onClick={onCancelDelete}
                                            >
                                                Отмена
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            className="tasks-delete-icon-btn"
                                            aria-label="Удалить"
                                            title="Удалить"
                                            disabled={isDeleting}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                onDelete(item.id);
                                            }}
                                        >
                                            <i className="bi bi-x-lg" />
                                        </button>
                                    )}
                                </div>
                            ) : null}
                            {onRestore ? (
                                <button
                                    type="button"
                                    className="tasks-bank-restore-button"
                                    aria-label="Отменить скрытие"
                                    title="Отменить скрытие"
                                    disabled={restoringItemId !== null && restoringItemId !== undefined}
                                    onClick={() => onRestore(item.id)}
                                >
                                    {restoringItemId === item.id ? (
                                        <span
                                            className="spinner-border spinner-border-sm"
                                            role="status"
                                            aria-label="Возвращаем задание"
                                        />
                                    ) : (
                                        <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
                                    )}
                                </button>
                            ) : null}
                        </div>
                    ))}
                </div>
            </div>
        ))}
        {items.length === 0 ? <div className="text-muted">Для этого урока заданий пока нет.</div> : null}
    </div>
);

interface TaskBankSectionProps {
    category: "assessment" | "standalone";
    lessons: TTasksLessonOption[];
    bank: TTaskBank;
    /** undefined — список уроков; null — «Нерассортированное»; число — урок. */
    currentLessonId: number | null | undefined;
    onError: (message: string | null) => void;
}

/** Вкладка «Банк заданий»: карточки уроков или задания урока с редактором. */
const TaskBankSection = ({ lessons, bank, currentLessonId, onError, category }: TaskBankSectionProps) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [editor, setEditor] = useState<TTaskBankItemDraft | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [showTypeModal, setShowTypeModal] = useState(false);
    const [processingLessonId, setProcessingLessonId] = useState<number | null>(null);
    const [uploadingLessonId, setUploadingLessonId] = useState<number | null>(null);
    const [lessonName, setLessonName] = useState("");
    const [renaming, setRenaming] = useState(false);
    const [savingLesson, setSavingLesson] = useState(false);
    const [restoringItemId, setRestoringItemId] = useState<number | null>(null);
    const [pendingDeleteItem, setPendingDeleteItem] = useState<TTaskBankItem | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const isLessonView = currentLessonId !== undefined;
    const refreshBank = () => queryClient.invalidateQueries({ queryKey: tasksKeys.bankAll() });

    const lessonCards = useMemo(
        () =>
            buildTaskLessonCards(
                bank.items,
                lessons.filter((lesson) =>
                    category === "standalone" ? lesson.source === "standalone" : lesson.source !== "standalone",
                ),
                bank.hidden_lesson_ids,
            ).filter((card) => category !== "standalone" || card.lesson_id !== null),
        [bank.items, bank.hidden_lesson_ids, lessons, category],
    );
    const lessonItems = isLessonView ? bank.items.filter((item) => item.lesson_id === currentLessonId) : [];
    const hiddenLessonItems = isLessonView
        ? (bank.hidden_items ?? []).filter((item) => item.lesson_id === currentLessonId)
        : [];
    const currentLessonName =
        currentLessonId === null ? "Нерассортированное" : lessons.find((lesson) => lesson.id === currentLessonId)?.name;
    const isCurrentLessonHidden =
        currentLessonId !== undefined && currentLessonId !== null && bank.hidden_lesson_ids.includes(currentLessonId);

    const setLessonHidden = async (lessonId: number, hidden: boolean) => {
        onError(null);
        setProcessingLessonId(lessonId);
        try {
            await setTaskBankLessonHidden(lessonId, hidden);
            if (hidden && currentLessonId === lessonId) {
                navigate(category === "standalone" ? "/tasks/bank/standalone" : "/tasks/bank");
            }
            await refreshBank();
            return true;
        } catch {
            onError(hidden ? "Не удалось скрыть урок из банка заданий" : "Не удалось вернуть урок в банк заданий");
            return false;
        } finally {
            setProcessingLessonId(null);
        }
    };

    const uploadLessonImage = async (lessonId: number, file: File) => {
        onError(null);
        setUploadingLessonId(lessonId);
        try {
            await uploadTaskBankLessonImage(lessonId, file);
            await Promise.all([refreshBank(), queryClient.invalidateQueries({ queryKey: tasksKeys.options() })]);
        } catch {
            onError("Не удалось сохранить картинку урока. Попробуйте ещё раз.");
        } finally {
            setUploadingLessonId(null);
        }
    };

    const saveEditor = async () => {
        if (editor === null) {
            return;
        }

        onError(null);
        setIsSaving(true);
        try {
            await saveTaskBankItem(editor);
            setEditor(null);
            await refreshBank();
        } catch {
            onError("Не удалось сохранить задание в банк");
        } finally {
            setIsSaving(false);
        }
    };

    const restoreItem = async (itemId: number) => {
        onError(null);
        setRestoringItemId(itemId);
        try {
            await restoreTaskBankItem(itemId);
            await refreshBank();
        } catch {
            onError("Не удалось отменить скрытие задания. Попробуйте ещё раз.");
        } finally {
            setRestoringItemId(null);
        }
    };

    const deleteItem = async (itemId: number) => {
        onError(null);
        try {
            await deleteTaskBankItem(itemId);
            setEditor((previous) => (previous?.id === itemId ? null : previous));
            await refreshBank();
            return true;
        } catch {
            onError("Не удалось удалить задание из банка");
            return false;
        }
    };

    const requestDeleteItem = (itemId: number) => {
        if (category === "standalone") {
            setPendingDeleteItem(lessonItems.find((item) => item.id === itemId) ?? null);
        } else {
            void deleteItem(itemId);
        }
    };

    const confirmDeleteItem = async () => {
        if (pendingDeleteItem === null || isDeleting) return;
        setIsDeleting(true);
        try {
            if (await deleteItem(pendingDeleteItem.id)) {
                setPendingDeleteItem(null);
            }
        } finally {
            setIsDeleting(false);
        }
    };

    const openCreateEditor = (taskName: TAssessmentTaskName) => {
        setEditor({
            title: assessmentTaskRusNameAliases[taskName],
            lesson_id: currentLessonId ?? null,
            task: getTeacherAssessmentTaskDefaultData(taskName),
        });
    };

    const saveLesson = async () => {
        if (!lessonName.trim() || savingLesson) return;
        setSavingLesson(true);
        onError(null);
        try {
            if (renaming && typeof currentLessonId === "number") {
                await renameTaskBankLesson(currentLessonId, lessonName.trim());
                setRenaming(false);
            } else {
                const result = await createTaskBankLesson(lessonName.trim());
                await Promise.all([refreshBank(), queryClient.invalidateQueries({ queryKey: tasksKeys.options() })]);
                navigate(`/tasks/bank/lessons/${result.lesson.id}`);
                return;
            }
            await Promise.all([refreshBank(), queryClient.invalidateQueries({ queryKey: tasksKeys.options() })]);
            setLessonName("");
        } catch {
            onError("Не удалось сохранить урок");
        } finally {
            setSavingLesson(false);
        }
    };

    return (
        <div className="tasks-bank-page">
            <header className="tasks-bank-header">
                <span className="tasks-bank-logo">
                    <i className="bi bi-collection" aria-hidden="true" />
                </span>
                <div>
                    <h2>Банк заданий</h2>
                    <p>
                        {category === "standalone"
                            ? "Создавайте уроки и собирайте свою коллекцию упражнений"
                            : "Все задания из ваших тестов, собранные по урокам"}
                    </p>
                </div>
                <span className="tasks-bank-badge">
                    <i className="bi bi-book" aria-hidden="true" /> Уроков:{" "}
                    {lessonCards.filter((card) => !card.isHidden).length}
                </span>
            </header>
            <div className="row g-3">
                <div className="col-12">
                    <nav className="tasks-bank-tabs" aria-label="Разделы банка заданий">
                        <Link
                            to="/tasks/bank"
                            className={`tasks-bank-tab ${category === "assessment" ? "is-active" : ""}`}
                            aria-current={category === "assessment" ? "page" : undefined}
                        >
                            <i className="bi bi-journal-check" aria-hidden="true" />
                            Из существующих тестов
                        </Link>
                        <Link
                            to="/tasks/bank/standalone"
                            className={`tasks-bank-tab ${category === "standalone" ? "is-active" : ""}`}
                            aria-current={category === "standalone" ? "page" : undefined}
                        >
                            <i className="bi bi-folder2" aria-hidden="true" />
                            Отдельные уроки
                        </Link>
                    </nav>
                </div>
                <div className={isLessonView ? "col-12 tasks-bank-lesson-sidebar" : "col-12"}>
                    <div className="card tasks-card">
                        <div className="card-body">
                            {!isLessonView ? (
                                <>
                                    {category === "standalone" ? (
                                        <div className="d-flex justify-content-between align-items-center mb-3">
                                            <h5 className="mb-0 tasks-bank-panel-title">
                                                <i className="bi bi-folder2" aria-hidden="true" />
                                                Отдельные уроки
                                            </h5>
                                        </div>
                                    ) : null}
                                    {category === "standalone" && (
                                        <form
                                            className="tasks-bank-create-form d-flex gap-2 mb-3"
                                            onSubmit={(event) => {
                                                event.preventDefault();
                                                void saveLesson();
                                            }}
                                        >
                                            <input
                                                aria-label="Название нового урока"
                                                className="form-control"
                                                placeholder="Название нового урока"
                                                maxLength={256}
                                                value={lessonName}
                                                disabled={savingLesson}
                                                onChange={(event) => setLessonName(event.target.value)}
                                            />
                                            <button
                                                className="btn btn-primary text-nowrap"
                                                disabled={savingLesson || !lessonName.trim()}
                                            >
                                                <i className="bi bi-plus-lg" aria-hidden="true" /> Создать урок
                                            </button>
                                        </form>
                                    )}
                                    {lessonCards.length === 0 && (
                                        <div className="tasks-bank-empty">
                                            <i className="bi bi-journal-plus" aria-hidden="true" />
                                            <p>
                                                {category === "standalone"
                                                    ? "Создайте первый урок и добавьте в него упражнения."
                                                    : "Здесь появятся уроки с заданиями из ваших тестов."}
                                            </p>
                                        </div>
                                    )}
                                    <TaskBankLessonCards
                                        lessonCards={lessonCards}
                                        processingLessonId={processingLessonId}
                                        onSetLessonHidden={setLessonHidden}
                                        uploadingLessonId={uploadingLessonId}
                                        onUploadLessonImage={category === "standalone" ? uploadLessonImage : undefined}
                                    />
                                </>
                            ) : (
                                <>
                                    <div className="mb-3">
                                        <TaskBankLessonBreadcrumb
                                            lessonName={currentLessonName}
                                            category={category}
                                            onRename={
                                                category === "standalone" && !renaming
                                                    ? () => {
                                                          setLessonName(currentLessonName ?? "");
                                                          setRenaming(true);
                                                      }
                                                    : undefined
                                            }
                                        />
                                    </div>
                                    {category === "standalone" && renaming ? (
                                        <form
                                            className="d-flex gap-2 flex-wrap"
                                            onSubmit={(event) => {
                                                event.preventDefault();
                                                void saveLesson();
                                            }}
                                        >
                                            <input
                                                className="form-control"
                                                aria-label="Название урока"
                                                autoFocus
                                                maxLength={256}
                                                value={lessonName}
                                                disabled={savingLesson}
                                                onChange={(event) => setLessonName(event.target.value)}
                                            />
                                            <button
                                                className="btn btn-sm btn-primary"
                                                disabled={savingLesson || !lessonName.trim()}
                                            >
                                                Сохранить название
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-secondary"
                                                disabled={savingLesson}
                                                onClick={() => setRenaming(false)}
                                            >
                                                Отмена
                                            </button>
                                        </form>
                                    ) : null}
                                    {isCurrentLessonHidden ? (
                                        <div className="alert alert-secondary mt-3 d-flex justify-content-between align-items-center gap-2">
                                            <span>Этот урок скрыт в банке заданий.</span>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-primary"
                                                disabled={processingLessonId === currentLessonId}
                                                onClick={() => setLessonHidden(currentLessonId as number, false)}
                                            >
                                                Вернуть в список
                                            </button>
                                        </div>
                                    ) : null}
                                    <LessonTaskList
                                        items={lessonItems}
                                        onOpen={(item) =>
                                            setEditor({
                                                id: item.id,
                                                title: item.title,
                                                lesson_id: item.lesson_id,
                                                task: item.task,
                                            })
                                        }
                                        onDelete={requestDeleteItem}
                                        confirmDeleteItemId={pendingDeleteItem?.id}
                                        isDeleting={isDeleting}
                                        onConfirmDelete={confirmDeleteItem}
                                        onCancelDelete={() => {
                                            if (!isDeleting) setPendingDeleteItem(null);
                                        }}
                                    />
                                    {hiddenLessonItems.length > 0 ? (
                                        <details className="tasks-bank-hidden-tasks">
                                            <summary>
                                                <i className="bi bi-eye-slash" aria-hidden="true" />
                                                Скрытые задания
                                                <span className="tasks-bank-hidden-count">
                                                    {hiddenLessonItems.length}
                                                </span>
                                            </summary>
                                            <LessonTaskList
                                                items={hiddenLessonItems}
                                                onRestore={restoreItem}
                                                restoringItemId={restoringItemId}
                                                onOpen={(item) =>
                                                    setEditor({
                                                        id: item.id,
                                                        title: item.title,
                                                        lesson_id: item.lesson_id,
                                                        task: item.task,
                                                    })
                                                }
                                            />
                                        </details>
                                    ) : null}
                                </>
                            )}
                        </div>
                    </div>
                </div>
                {isLessonView ? (
                    <div className="col-12 tasks-bank-lesson-editor">
                        <div className="card tasks-card sticky-xl-top" style={{ top: 12 }}>
                            <div className="card-body d-flex flex-column gap-3">
                                <div className="d-flex justify-content-between align-items-center gap-2">
                                    <h5 className="mb-0 tasks-bank-panel-title">
                                        <i className="bi bi-pencil-square" aria-hidden="true" /> Редактор задания
                                    </h5>
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-primary"
                                        onClick={() => setShowTypeModal(true)}
                                    >
                                        <i className="bi bi-plus-lg" aria-hidden="true" /> Добавить упражнение
                                    </button>
                                </div>
                                {editor === null ? (
                                    <div className="tasks-bank-empty">
                                        <i className="bi bi-pencil-square" aria-hidden="true" />
                                        Выберите задание для редактирования или создайте новое в этом уроке.
                                    </div>
                                ) : (
                                    <TaskBankItemEditor
                                        editor={editor}
                                        lessons={lessons}
                                        isSaving={isSaving}
                                        onChange={(update) =>
                                            setEditor((prev) => (prev === null ? prev : update(prev)))
                                        }
                                        onSave={saveEditor}
                                        onCancel={() => setEditor(null)}
                                    />
                                )}
                            </div>
                        </div>
                    </div>
                ) : null}
                <SelectTypeModal
                    isShow={showTypeModal}
                    close={() => setShowTypeModal(false)}
                    addTasks={openCreateEditor}
                />
            </div>
        </div>
    );
};

export default TaskBankSection;
