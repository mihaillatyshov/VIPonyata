import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { TQuizletCatalog } from "api/quizlet";
import { TQuizletGroup, TQuizletSubgroup } from "models/TQuizlet";

import QuizletBreadcrumb, { QuizletBreadcrumbItem } from "../shared/QuizletBreadcrumb";
import { TopicsAndWordsCountMeta, WordsCountMeta } from "../shared/QuizletCards";
import { getCatalogSearchText } from "../shared/quizletSearchUtils";
import QuizletWordsEditor from "../shared/QuizletWordsEditor";
import { useOutsideClickDismiss } from "../shared/useOutsideClickDismiss";
import EditableCardGrid from "./EditableCardGrid";
import { getSubgroupWords } from "./teacherQuizletUtils";
import { useTeacherCatalogActions } from "./useTeacherCatalogActions";
import { teacherQuizletPaths } from "./useTeacherQuizletView";

const TeacherCatalogBreadcrumbs = ({ group, subgroup }: { group?: TQuizletGroup; subgroup?: TQuizletSubgroup }) => {
    const items: QuizletBreadcrumbItem[] = [
        {
            key: "root",
            label: (
                <>
                    <i className="bi bi-book" aria-hidden="true" />
                    <span>Lessons</span>
                </>
            ),
            to: group ? teacherQuizletPaths.lessons : undefined,
            active: !group,
        },
    ];

    if (group) {
        items.push({
            key: "group",
            label: (
                <>
                    <i className="bi bi-folder2-open" aria-hidden="true" />
                    <span>{group.title}</span>
                </>
            ),
            to: subgroup ? teacherQuizletPaths.lesson(group.id) : undefined,
            active: !subgroup,
        });
    }

    if (subgroup) {
        items.push({
            key: "subgroup",
            label: (
                <>
                    <i className="bi bi-card-text" aria-hidden="true" />
                    <span>{subgroup.title}</span>
                </>
            ),
            active: true,
        });
    }

    return (
        <QuizletBreadcrumb
            items={items}
            className="mb-3 quizlet-personal-breadcrumb quizlet-teacher-breadcrumb quizlet-catalog-breadcrumb"
        />
    );
};

const countLinksBySubgroup = (catalog: TQuizletCatalog, subgroupIds: Set<number>) =>
    catalog.subgroup_words.filter((link) => subgroupIds.has(link.subgroup_id)).length;

export const TeacherLessonsPage = ({ catalog }: { catalog: TQuizletCatalog }) => {
    const navigate = useNavigate();
    const actions = useTeacherCatalogActions(catalog);

    return (
        <>
            <EditableCardGrid
                navigation={<TeacherCatalogBreadcrumbs />}
                inlineCreate
                items={catalog.groups}
                getSearchText={(group) =>
                    getCatalogSearchText(
                        catalog,
                        new Set(
                            catalog.subgroups.filter((topic) => topic.group_id === group.id).map((topic) => topic.id),
                        ),
                    )
                }
                createPlaceholder="Lesson title"
                createRowStyle={{ width: "min(100%, 360px)" }}
                emptyText="No lessons yet. Create the first lesson."
                isTitleBold
                getPreviewWords={(group) => {
                    const topicIds = new Set(
                        catalog.subgroups.filter((topic) => topic.group_id === group.id).map((topic) => topic.id),
                    );
                    const wordIds = new Set(
                        catalog.subgroup_words
                            .filter((link) => topicIds.has(link.subgroup_id))
                            .map((link) => link.word_id),
                    );
                    return catalog.words.filter((word) => wordIds.has(word.id)).map((word) => word.ru);
                }}
                renderMeta={(group) => {
                    const topicIds = new Set(
                        catalog.subgroups.filter((subgroup) => subgroup.group_id === group.id).map((item) => item.id),
                    );
                    return (
                        <TopicsAndWordsCountMeta
                            topicsCount={topicIds.size}
                            wordsCount={countLinksBySubgroup(catalog, topicIds)}
                        />
                    );
                }}
                onOpen={(group) => navigate(teacherQuizletPaths.lesson(group.id))}
                onCreate={async (title) => {
                    const group = await actions.createLesson(title);
                    navigate(teacherQuizletPaths.lesson(group.id));
                }}
                onRename={actions.renameLesson}
                onReorder={actions.reorderLessons}
                onDelete={actions.deleteLesson}
            />
        </>
    );
};

export const TeacherLessonPage = ({ catalog, group }: { catalog: TQuizletCatalog; group: TQuizletGroup }) => {
    const navigate = useNavigate();
    const actions = useTeacherCatalogActions(catalog);
    const topics = catalog.subgroups.filter((subgroup) => subgroup.group_id === group.id);

    return (
        <>
            <EditableCardGrid
                navigation={<TeacherCatalogBreadcrumbs group={group} />}
                inlineCreate
                items={topics}
                getSearchText={(topic) => getCatalogSearchText(catalog, new Set([topic.id]))}
                createPlaceholder="Topic title"
                emptyText="No topics yet. Create a topic above."
                getPreviewWords={(subgroup) => getSubgroupWords(catalog, subgroup.id).map((word) => word.ru)}
                renderMeta={(subgroup) => (
                    <WordsCountMeta count={countLinksBySubgroup(catalog, new Set([subgroup.id]))} />
                )}
                onOpen={(subgroup) => navigate(teacherQuizletPaths.topic(subgroup.id))}
                onCreate={async (title) => {
                    const subgroup = await actions.createTopic(group.id, title);
                    navigate(teacherQuizletPaths.topic(subgroup.id));
                }}
                onRename={actions.renameTopic}
                onReorder={actions.reorderTopics}
                onDelete={actions.deleteTopic}
            />
        </>
    );
};

const TopicDeleteHeaderAction = ({ onDelete }: { onDelete: () => void }) => {
    const [isConfirming, setIsConfirming] = useState(false);

    useOutsideClickDismiss(isConfirming, ".quizlet-editor-delete-confirm-wrap", () => setIsConfirming(false));

    return (
        <div className="d-flex align-items-center justify-content-center gap-2 quizlet-editor-delete-confirm-wrap">
            {isConfirming ? (
                <button
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                        setIsConfirming(false);
                        onDelete();
                    }}
                >
                    Точно?
                </button>
            ) : (
                <button
                    className="btn btn-sm btn-link p-0 text-danger quizlet-personal-topic-row-delete-btn"
                    title="Удалить"
                    onClick={() => setIsConfirming(true)}
                >
                    ×
                </button>
            )}
        </div>
    );
};

interface TeacherTopicPageProps {
    catalog: TQuizletCatalog;
    group: TQuizletGroup;
    subgroup: TQuizletSubgroup;
}

export const TeacherTopicPage = ({ catalog, group, subgroup }: TeacherTopicPageProps) => {
    const navigate = useNavigate();
    const actions = useTeacherCatalogActions(catalog);

    const handleDelete = async () => {
        await actions.deleteTopic(subgroup);
        navigate(teacherQuizletPaths.lesson(group.id));
    };

    return (
        <>
            <TeacherCatalogBreadcrumbs group={group} subgroup={subgroup} />
            <div className="quizlet-main-container">
                <QuizletWordsEditor
                    key={subgroup.id}
                    initialWords={getSubgroupWords(catalog, subgroup.id)}
                    onSave={(changes) => actions.saveTopicWords(subgroup, changes)}
                    readingLabel="Кана"
                    alwaysShowSaveButton
                    headerAction={<TopicDeleteHeaderAction onDelete={handleDelete} />}
                />
            </div>
        </>
    );
};

export const TeacherNotFound = ({ title, text }: { title: string; text: string }) => {
    const navigate = useNavigate();

    return (
        <div className="quizlet-main-container">
            <h5 className="mb-2">{title}</h5>
            <p className="text-muted mb-3">{text}</p>
            <div>
                <button className="btn btn-outline-primary" onClick={() => navigate(teacherQuizletPaths.lessons)}>
                    Back to lessons
                </button>
            </div>
        </div>
    );
};
