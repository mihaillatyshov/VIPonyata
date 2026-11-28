import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { TQuizletCatalog } from "api/quizlet";

import QuizletBreadcrumb, { QuizletBreadcrumbItem } from "../shared/QuizletBreadcrumb";
import { QuizletCardGrid, QuizletTopicCard, TopicsAndWordsCountMeta, WordsCountMeta } from "../shared/QuizletCards";
import QuizletSearch from "../shared/QuizletSearch";
import { getCatalogSearchText, getQuizletWordSearchText, matchesQuizletSearch } from "../shared/quizletSearchUtils";
import StudentDictionaryTabs from "./StudentDictionaryTabs";
import { studentQuizletPaths } from "./studentQuizletRoutes";

interface TeacherDictionariesViewProps {
    catalog: TQuizletCatalog;
    lessonId: number | null;
    topicId: number | null;
}

/** Словари учителя для ученика: уроки → темы урока → слова темы (только просмотр). */
const TeacherDictionariesView = ({ catalog, lessonId, topicId }: TeacherDictionariesViewProps) => {
    const navigate = useNavigate();
    const { groups, subgroups, subgroup_words: subgroupWords, words } = catalog;
    const [search, setSearch] = useState("");

    const selectedLesson = lessonId !== null ? (groups.find((group) => group.id === lessonId) ?? null) : null;
    const lessonTopics = selectedLesson ? subgroups.filter((subgroup) => subgroup.group_id === selectedLesson.id) : [];
    const selectedTopic = topicId !== null ? (lessonTopics.find((subgroup) => subgroup.id === topicId) ?? null) : null;
    const selectedTopicWordIds = new Set(
        subgroupWords.filter((link) => link.subgroup_id === selectedTopic?.id).map((link) => link.word_id),
    );
    const selectedTopicWords = selectedTopic ? words.filter((word) => selectedTopicWordIds.has(word.id)) : [];
    const matchingGroups = groups.filter((group) =>
        matchesQuizletSearch(search, [
            group.title,
            ...getCatalogSearchText(
                catalog,
                new Set(subgroups.filter((topic) => topic.group_id === group.id).map((topic) => topic.id)),
            ),
        ]),
    );
    const matchingTopics = lessonTopics.filter((topic) =>
        matchesQuizletSearch(search, [topic.title, ...getCatalogSearchText(catalog, new Set([topic.id]))]),
    );
    const matchingWords = selectedTopicWords.filter((word) =>
        matchesQuizletSearch(search, getQuizletWordSearchText([word])),
    );

    const countLinks = (subgroupIds: Set<number>) =>
        subgroupWords.filter((link) => subgroupIds.has(link.subgroup_id)).length;

    const previewWords = (topicIds: Set<number>) => {
        const wordIds = new Set(
            subgroupWords.filter((link) => topicIds.has(link.subgroup_id)).map((link) => link.word_id),
        );
        return words.filter((word) => wordIds.has(word.id)).map((word) => word.ru);
    };

    const breadcrumbItems: QuizletBreadcrumbItem[] = [
        {
            key: "root",
            label: (
                <>
                    <i className="bi bi-layers" aria-hidden="true" />
                    <span>Словари сэнсэя</span>
                </>
            ),
            to: selectedLesson !== null ? studentQuizletPaths.view : undefined,
            active: selectedLesson === null,
        },
    ];
    if (selectedLesson !== null) {
        breadcrumbItems.push({
            key: "lesson",
            label: (
                <>
                    <i className="bi bi-folder2-open" aria-hidden="true" />
                    <span>{selectedLesson.title}</span>
                </>
            ),
            to: selectedTopic !== null ? studentQuizletPaths.viewLesson(selectedLesson.id) : undefined,
            active: selectedTopic === null,
        });
    }
    if (selectedTopic !== null) {
        breadcrumbItems.push({
            key: "topic",
            label: (
                <>
                    <i className="bi bi-card-text" aria-hidden="true" />
                    <span>{selectedTopic.title}</span>
                </>
            ),
            active: true,
        });
    }

    return (
        <div className="quizlet-student-dictionary-page quizlet-student-dictionary-page--view">
            <StudentDictionaryTabs active="teacher" />

            <div className="quizlet-main-container">
                <div className="quizlet-dictionary-toolbar quizlet-dictionary-toolbar--browse">
                    {selectedLesson !== null && (
                        <QuizletBreadcrumb
                            items={breadcrumbItems}
                            className="quizlet-teacher-breadcrumb quizlet-catalog-breadcrumb"
                        />
                    )}
                    {selectedLesson === null && (
                        <div className="quizlet-dictionary-toolbar__heading">
                            <h2>Словари сэнсэя</h2>
                            <p>Наборы слов и тем для изучения</p>
                        </div>
                    )}
                    <QuizletSearch value={search} onChange={setSearch} />
                </div>
                {search.trim() &&
                    (selectedTopic
                        ? matchingWords.length === 0
                        : selectedLesson
                          ? matchingTopics.length === 0
                          : matchingGroups.length === 0) && (
                        <p className="quizlet-search-empty" role="status">
                            Ничего не найдено. Попробуйте другое название или слово.
                        </p>
                    )}

                {groups.length === 0 && <div className="text-muted">Пока нет доступных уроков.</div>}

                {groups.length > 0 && selectedLesson === null && (
                    <QuizletCardGrid compact>
                        {matchingGroups.map((group) => {
                            const topicIds = new Set(
                                subgroups.filter((subgroup) => subgroup.group_id === group.id).map((item) => item.id),
                            );
                            return (
                                <QuizletTopicCard
                                    key={group.id}
                                    id={group.id}
                                    previewWords={previewWords(topicIds)}
                                    title={group.title}
                                    isTitleBold
                                    meta={
                                        <TopicsAndWordsCountMeta
                                            topicsCount={topicIds.size}
                                            wordsCount={countLinks(topicIds)}
                                        />
                                    }
                                    onClick={() => navigate(studentQuizletPaths.viewLesson(group.id))}
                                />
                            );
                        })}
                    </QuizletCardGrid>
                )}

                {selectedLesson !== null && selectedTopic === null && (
                    <>
                        {lessonTopics.length === 0 && (
                            <div className="text-muted small">В этом уроке пока нет тем.</div>
                        )}
                        {lessonTopics.length > 0 && (
                            <QuizletCardGrid compact>
                                {matchingTopics.map((subgroup) => (
                                    <QuizletTopicCard
                                        key={subgroup.id}
                                        id={subgroup.id}
                                        previewWords={previewWords(new Set([subgroup.id]))}
                                        title={subgroup.title}
                                        meta={<WordsCountMeta count={countLinks(new Set([subgroup.id]))} />}
                                        onClick={() =>
                                            navigate(studentQuizletPaths.viewTopic(selectedLesson.id, subgroup.id))
                                        }
                                    />
                                ))}
                            </QuizletCardGrid>
                        )}
                    </>
                )}

                {selectedLesson !== null && selectedTopic !== null && (
                    <div className="table-responsive quizlet-personal-topic-editor-table-wrap quizlet-words-readonly-wrap">
                        <table className="table table-sm align-middle mb-0 quizlet-personal-topic-editor-table quizlet-words-readonly">
                            <thead>
                                <tr className="table-light">
                                    <th className="quizlet-dictionary-table-head" style={{ width: "28%" }}>
                                        Кандзи
                                    </th>
                                    <th className="quizlet-dictionary-table-head" style={{ width: "28%" }}>
                                        Чтение
                                    </th>
                                    <th className="quizlet-dictionary-table-head" style={{ width: "44%" }}>
                                        Перевод
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {selectedTopicWords.length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="text-muted small">
                                            Нет слов в этой теме.
                                        </td>
                                    </tr>
                                )}
                                {matchingWords.map((word) => (
                                    <tr key={word.id}>
                                        <td>{word.char_jp ?? ""}</td>
                                        <td>{word.word_jp}</td>
                                        <td>{word.ru}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

export default TeacherDictionariesView;
