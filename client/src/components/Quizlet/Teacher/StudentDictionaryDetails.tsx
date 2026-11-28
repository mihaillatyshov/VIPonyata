import { useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    createQuizletStudentSubgroup,
    deleteQuizletStudentSubgroup,
    quizletKeys,
    quizletQueries,
    saveQuizletStudentLesson,
    saveQuizletStudentWordsBatch,
    TQuizletPersonalDictionary,
    TQuizletStudentCard,
    updateQuizletStudentSubgroup,
} from "api/quizlet";
import { TQuizletSubgroup } from "models/TQuizlet";

import { useQueryClient } from "@tanstack/react-query";

import ConfirmDeleteButton from "../shared/ConfirmDeleteButton";
import QuizletBreadcrumb from "../shared/QuizletBreadcrumb";
import { WordsCountMeta } from "../shared/QuizletCards";
import { getQuizletWordSearchText } from "../shared/quizletSearchUtils";
import QuizletWordsEditor, { QuizletWordsChanges } from "../shared/QuizletWordsEditor";
import EditableCardGrid from "./EditableCardGrid";
import { getNextSort, QUIZLET_SORT_STEP } from "./teacherQuizletUtils";
import { teacherQuizletPaths } from "./useTeacherQuizletView";

/** Поле названия, которое сохраняется при потере фокуса (если изменилось). */
const TitleOnBlurInput = ({
    initialTitle,
    onSave,
    style,
    ariaLabel = "Название темы",
}: {
    initialTitle: string;
    onSave: (title: string) => void;
    style?: React.CSSProperties;
    ariaLabel?: string;
}) => {
    const [draft, setDraft] = useState(initialTitle);

    return (
        <input
            className="form-control"
            style={style}
            aria-label={ariaLabel}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => {
                const title = draft.trim();
                if (title.length > 0 && title !== initialTitle) {
                    onSave(title);
                }
            }}
        />
    );
};

const CreateTopicForm = ({ onCreate }: { onCreate: (title: string) => Promise<unknown> }) => {
    const [title, setTitle] = useState("");

    const handleCreate = async () => {
        if (title.trim().length === 0) {
            return;
        }
        await onCreate(title.trim());
        setTitle("");
    };

    return (
        <div className="mb-3 d-flex gap-2 align-items-center quizlet-personal-topic-create-row quizlet-student-topic-create">
            <i className="bi bi-folder-plus quizlet-student-topic-create__icon" aria-hidden="true" />
            <input
                className="form-control quizlet-personal-topic-create-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Новая тема..."
                aria-label="Название новой темы"
                onKeyDown={(event) => {
                    if (event.key === "Enter") {
                        handleCreate();
                    }
                }}
            />
            <button
                className="btn btn-success btn-sm quizlet-personal-topic-create-btn"
                onClick={handleCreate}
                title="Добавить тему"
                aria-label="Добавить тему"
            >
                <i className="bi bi-plus-lg" aria-hidden="true" />
                <span>Добавить</span>
            </button>
        </div>
    );
};

interface StudentDictionaryDetailsProps {
    studentId: number;
    student: TQuizletStudentCard | null;
    dictionary: TQuizletPersonalDictionary;
    topicId?: number;
}

const StudentDictionaryDetails = ({ studentId, student, dictionary, topicId }: StudentDictionaryDetailsProps) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { lesson, subgroups, words } = dictionary;
    const selectedSubgroup = subgroups.find((subgroup) => subgroup.id === topicId) ?? null;
    const studentName = student?.name.trim();
    const studentNickname = student?.nickname.trim();
    const studentLabel =
        studentName && studentNickname && studentName !== studentNickname
            ? `${studentName} (${studentNickname})`
            : studentName || studentNickname || `Ученик #${studentId}`;

    const refreshDictionary = () =>
        queryClient.invalidateQueries({ queryKey: quizletKeys.studentDictionary(studentId) });

    const createSubgroup = async (title: string) => {
        if (lesson === null) {
            await saveQuizletStudentLesson(studentId, "Мой словарь", true);
            await refreshDictionary();
        }
        const response = await createQuizletStudentSubgroup(studentId, title, getNextSort(subgroups));
        await refreshDictionary();
        navigate(teacherQuizletPaths.studentTopic(studentId, response.subgroup.id));
    };

    const renameSubgroup = async (subgroup: TQuizletSubgroup, title: string) => {
        await updateQuizletStudentSubgroup(studentId, subgroup.id, title, subgroup.sort);
        await refreshDictionary();
    };

    const reorderSubgroups = async (ordered: TQuizletSubgroup[]) => {
        const results = await Promise.allSettled(
            ordered
                .map((subgroup, index) => ({ subgroup, sort: (index + 1) * QUIZLET_SORT_STEP }))
                .filter(({ subgroup, sort }) => subgroup.sort !== sort)
                .map(({ subgroup, sort }) =>
                    updateQuizletStudentSubgroup(studentId, subgroup.id, subgroup.title, sort),
                ),
        );
        await refreshDictionary();
        const failure = results.find((result) => result.status === "rejected");
        if (failure?.status === "rejected") throw failure.reason;
    };

    const deleteSubgroup = async (subgroup: TQuizletSubgroup) => {
        await deleteQuizletStudentSubgroup(studentId, subgroup.id);
        navigate(teacherQuizletPaths.studentDictionary(studentId));
        await refreshDictionary();
    };

    const saveWords = async (subgroup: TQuizletSubgroup, changes: QuizletWordsChanges) => {
        await saveQuizletStudentWordsBatch(studentId, subgroup.id, {
            deleted_ids: changes.deletedIds,
            created: changes.created.map((word) => ({ ...word, subgroup_id: subgroup.id })),
            updated: changes.updated,
        });
        const fresh = await queryClient.fetchQuery({ ...quizletQueries.studentDictionary(studentId), staleTime: 0 });
        return fresh.words.filter((word) => word.subgroup_id === subgroup.id);
    };

    const navigation = (
        <QuizletBreadcrumb
            className="mb-3 quizlet-teacher-breadcrumb quizlet-catalog-breadcrumb"
            items={[
                {
                    key: "root",
                    label: (
                        <>
                            <i className="bi bi-people" aria-hidden="true" />
                            <span>Словари учеников</span>
                        </>
                    ),
                    to: teacherQuizletPaths.studentsDictionaries,
                },
                {
                    key: "student",
                    label: (
                        <>
                            <i className="bi bi-person" aria-hidden="true" />
                            <span>{studentLabel}</span>
                        </>
                    ),
                    to: topicId !== undefined ? teacherQuizletPaths.studentDictionary(studentId) : undefined,
                    active: topicId === undefined,
                },
                ...(topicId !== undefined
                    ? [
                          {
                              key: "topic",
                              label: (
                                  <>
                                      <i className="bi bi-card-text" aria-hidden="true" />
                                      <span>{selectedSubgroup?.title ?? `Тема #${topicId}`}</span>
                                  </>
                              ),
                              active: true,
                          },
                      ]
                    : []),
            ]}
        />
    );

    return (
        <>
            {topicId !== undefined && navigation}

            {topicId === undefined && (
                <EditableCardGrid
                    embedded
                    navigation={navigation}
                    items={subgroups}
                    createButtonLabel="Добавить тему"
                    getSearchText={(subgroup) =>
                        getQuizletWordSearchText(words.filter((word) => word.subgroup_id === subgroup.id))
                    }
                    createPlaceholder="Новая тема..."
                    createForm={<CreateTopicForm onCreate={createSubgroup} />}
                    emptyText="Тем пока нет"
                    getPreviewWords={(subgroup) =>
                        words.filter((word) => word.subgroup_id === subgroup.id).map((word) => word.ru)
                    }
                    renderMeta={(subgroup) => (
                        <WordsCountMeta count={words.filter((word) => word.subgroup_id === subgroup.id).length} />
                    )}
                    onOpen={(subgroup) => navigate(teacherQuizletPaths.studentTopic(studentId, subgroup.id))}
                    onCreate={createSubgroup}
                    onRename={renameSubgroup}
                    onReorder={reorderSubgroups}
                    onDelete={deleteSubgroup}
                />
            )}

            {lesson !== null && selectedSubgroup !== null && (
                <>
                    <div className="d-flex justify-content-center align-items-center gap-2 mb-3 flex-wrap">
                        <TitleOnBlurInput
                            key={`${selectedSubgroup.id}:${selectedSubgroup.title}`}
                            initialTitle={selectedSubgroup.title}
                            onSave={(title) => renameSubgroup(selectedSubgroup, title)}
                            style={{ maxWidth: "520px" }}
                        />
                        <div className="d-flex gap-2">
                            <ConfirmDeleteButton
                                key={selectedSubgroup.id}
                                label="Удалить тему"
                                className="btn btn-outline-danger"
                                onConfirm={() => deleteSubgroup(selectedSubgroup)}
                            />
                        </div>
                    </div>

                    <QuizletWordsEditor
                        key={selectedSubgroup.id}
                        initialWords={words.filter((word) => word.subgroup_id === selectedSubgroup.id)}
                        onSave={(changes) => saveWords(selectedSubgroup, changes)}
                        checkReadingDuplicates
                        readingLabel="Кана"
                        alwaysShowSaveButton
                    />
                </>
            )}
        </>
    );
};

export default StudentDictionaryDetails;
