import { useState } from "react";
import { useNavigate } from "react-router-dom";

import {
    createQuizletPersonalSubgroup,
    createQuizletPersonalWord,
    deleteQuizletPersonalSubgroup,
    deleteQuizletPersonalWord,
    quizletKeys,
    quizletQueries,
    saveQuizletPersonalLesson,
    TQuizletPersonalDictionary,
    updateQuizletPersonalSubgroup,
    updateQuizletPersonalWord,
} from "api/quizlet";
import { TQuizletSubgroup } from "models/TQuizlet";

import { useQueryClient } from "@tanstack/react-query";

import ConfirmDeleteButton from "../shared/ConfirmDeleteButton";
import InlineEditableTitle from "../shared/InlineEditableTitle";
import QuizletBreadcrumb from "../shared/QuizletBreadcrumb";
import { WordsCountMeta } from "../shared/QuizletCards";
import { getQuizletWordSearchText } from "../shared/quizletSearchUtils";
import QuizletWordsEditor, { QuizletWordsChanges } from "../shared/QuizletWordsEditor";
import EditableCardGrid from "../Teacher/EditableCardGrid";
import { getNextSort, QUIZLET_SORT_STEP } from "../Teacher/teacherQuizletUtils";
import StudentDictionaryTabs from "./StudentDictionaryTabs";
import { studentQuizletPaths } from "./studentQuizletRoutes";

const DEFAULT_LESSON_TITLE = "Мой словарь";

const CreateTopicForm = ({ onCreate }: { onCreate: (title: string) => Promise<unknown> }) => {
    const [title, setTitle] = useState("");

    const handleCreate = async () => {
        if (title.trim().length === 0) {
            return;
        }
        await onCreate(title);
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
                    if (event.key === "Enter") handleCreate();
                }}
            />
            <button className="btn btn-sm quizlet-personal-topic-create-btn" onClick={handleCreate}>
                <i className="bi bi-plus-lg" aria-hidden="true" />
                <span>Добавить</span>
            </button>
        </div>
    );
};

interface PersonalDictionaryPageProps {
    dictionary: TQuizletPersonalDictionary;
    topicId: number | null;
}

/** «Мой словарь» ученика: название словаря, темы и редактор слов темы. */
const PersonalDictionaryPage = ({ dictionary, topicId }: PersonalDictionaryPageProps) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { lesson, subgroups, words } = dictionary;
    const [isEditingTopicTitle, setIsEditingTopicTitle] = useState(false);

    const selectedSubgroup = topicId !== null ? (subgroups.find((subgroup) => subgroup.id === topicId) ?? null) : null;

    const refreshPersonal = () => queryClient.invalidateQueries({ queryKey: quizletKeys.personal() });

    const createTopic = async (title: string) => {
        if (lesson === null) {
            await saveQuizletPersonalLesson(DEFAULT_LESSON_TITLE, true);
            await refreshPersonal();
        }
        const response = await createQuizletPersonalSubgroup(title, getNextSort(subgroups));
        await refreshPersonal();
        if (response.subgroup?.id !== undefined) {
            navigate(studentQuizletPaths.personalTopic(response.subgroup.id));
        }
    };

    const renameTopic = async (subgroup: TQuizletSubgroup, title: string) => {
        await updateQuizletPersonalSubgroup(subgroup.id, title, subgroup.sort);
        await refreshPersonal();
    };

    const reorderTopics = async (ordered: TQuizletSubgroup[]) => {
        const results = await Promise.allSettled(
            ordered
                .map((subgroup, index) => ({ subgroup, sort: (index + 1) * QUIZLET_SORT_STEP }))
                .filter(({ subgroup, sort }) => subgroup.sort !== sort)
                .map(({ subgroup, sort }) => updateQuizletPersonalSubgroup(subgroup.id, subgroup.title, sort)),
        );
        await refreshPersonal();
        const failure = results.find((result) => result.status === "rejected");
        if (failure?.status === "rejected") throw failure.reason;
    };

    const deleteTopic = async (subgroup: TQuizletSubgroup) => {
        await deleteQuizletPersonalSubgroup(subgroup.id);
        navigate(studentQuizletPaths.personalDictionary);
        await refreshPersonal();
    };

    const saveTopicWords = async (subgroup: TQuizletSubgroup, changes: QuizletWordsChanges) => {
        for (const wordId of changes.deletedIds) {
            await deleteQuizletPersonalWord(wordId);
        }
        for (const word of changes.created) {
            await createQuizletPersonalWord(subgroup.id, word);
        }
        for (const { id, ...word } of changes.updated) {
            await updateQuizletPersonalWord(id, word);
        }

        const fresh = await queryClient.fetchQuery({ ...quizletQueries.personal(), staleTime: 0 });
        return fresh.words.filter((word) => word.subgroup_id === subgroup.id);
    };

    return (
        <div className="quizlet-personal-dictionary-page quizlet-student-dictionary-page">
            <StudentDictionaryTabs active="personal" />

            <div className="quizlet-main-container">
                {lesson !== null && topicId !== null && (
                    <div className="quizlet-personal-topic-navigation">
                        <QuizletBreadcrumb
                            className="quizlet-teacher-breadcrumb quizlet-catalog-breadcrumb"
                            items={[
                                {
                                    key: "lesson",
                                    label: (
                                        <>
                                            <i className="bi bi-book" aria-hidden="true" />
                                            <span>Мой словарь</span>
                                        </>
                                    ),
                                    to: studentQuizletPaths.personalDictionary,
                                },
                                ...(selectedSubgroup !== null
                                    ? [
                                          {
                                              key: "topic",
                                              label: (
                                                  <>
                                                      <i className="bi bi-card-text" aria-hidden="true" />
                                                      <InlineEditableTitle
                                                          key={selectedSubgroup.id}
                                                          title={selectedSubgroup.title}
                                                          isEditing={isEditingTopicTitle}
                                                          onEditingChange={setIsEditingTopicTitle}
                                                          onRename={(title) => renameTopic(selectedSubgroup, title)}
                                                          editButtonTitle="Переименовать тему"
                                                      />
                                                  </>
                                              ),
                                              active: !isEditingTopicTitle,
                                          },
                                      ]
                                    : []),
                            ]}
                        />

                        <div className="d-flex gap-2 align-items-center quizlet-personal-topic-header-actions">
                            {selectedSubgroup !== null && (
                                <ConfirmDeleteButton
                                    key={selectedSubgroup.id}
                                    label="Удалить"
                                    onConfirm={() => deleteTopic(selectedSubgroup)}
                                />
                            )}
                        </div>
                    </div>
                )}

                {topicId === null && (
                    <EditableCardGrid
                        embedded
                        items={subgroups}
                        heading="Мой словарь"
                        description="Твои наборы слов и тем"
                        createButtonLabel="Добавить тему"
                        getSearchText={(subgroup) =>
                            getQuizletWordSearchText(words.filter((word) => word.subgroup_id === subgroup.id))
                        }
                        createPlaceholder="Новая тема..."
                        createForm={<CreateTopicForm onCreate={createTopic} />}
                        emptyText="Тем пока нет. Добавьте первую тему."
                        getPreviewWords={(subgroup) =>
                            words.filter((word) => word.subgroup_id === subgroup.id).map((word) => word.ru)
                        }
                        renderMeta={(subgroup) => (
                            <WordsCountMeta count={words.filter((word) => word.subgroup_id === subgroup.id).length} />
                        )}
                        onOpen={(subgroup) => navigate(studentQuizletPaths.personalTopic(subgroup.id))}
                        onCreate={createTopic}
                        onRename={renameTopic}
                        onReorder={reorderTopics}
                        onDelete={deleteTopic}
                    />
                )}

                {lesson !== null && selectedSubgroup !== null && (
                    <QuizletWordsEditor
                        key={selectedSubgroup.id}
                        initialWords={words.filter((word) => word.subgroup_id === selectedSubgroup.id)}
                        onSave={(changes) => saveTopicWords(selectedSubgroup, changes)}
                        checkReadingDuplicates
                    />
                )}
            </div>
        </div>
    );
};

export default PersonalDictionaryPage;
