import { useCallback, useState } from "react";
import Dropdown from "react-bootstrap/Dropdown";
import { useNavigate } from "react-router-dom";

import {
    createReviewDictionary,
    createReviewTopic,
    createReviewWord,
    deleteReviewDictionary,
    deleteReviewTopic,
    deleteReviewWord,
    reviewKeys,
    reviewQueries,
    saveReviewTopicColumns,
    TReviewCatalog,
    updateReviewDictionary,
    updateReviewTopic,
    updateReviewWord,
} from "api/review";
import InlineEditableTitle from "components/Quizlet/shared/InlineEditableTitle";
import QuizletBreadcrumb, { QuizletBreadcrumbItem } from "components/Quizlet/shared/QuizletBreadcrumb";
import { TopicsAndWordsCountMeta, WordsCountMeta } from "components/Quizlet/shared/QuizletCards";
import TopicDeleteHeaderAction from "components/Quizlet/shared/TopicDeleteHeaderAction";
import EditableCardGrid from "components/Quizlet/Teacher/EditableCardGrid";
import { TReviewDictionary, TReviewHiddenColumn, TReviewLanguage, TReviewTopic } from "models/TReview";

import { useQueryClient } from "@tanstack/react-query";

import ReviewCategoryBrowser from "./ReviewCategoryBrowser";
import { REVIEW_ROUTE_PATHS } from "./reviewRoutes";
import ReviewTopicEditor, { ReviewWordsChanges } from "./ReviewTopicEditor";
import useReviewCategoryAssignment from "./useReviewCategoryAssignment";

const useReviewCatalogActions = () => {
    const queryClient = useQueryClient();
    const refresh = () => queryClient.invalidateQueries({ queryKey: reviewKeys.catalog() });

    const persistOrder = async <T extends { id: number; title: string; sort: number }>(
        items: T[],
        update: (id: number, title: string, sort: number) => Promise<unknown>,
    ) => {
        const results = await Promise.allSettled(
            items
                .map((item, index) => ({ item, sort: (index + 1) * 10 }))
                .filter(({ item, sort }) => item.sort !== sort)
                .map(({ item, sort }) => update(item.id, item.title, sort)),
        );
        await refresh();
        const failure = results.find((result) => result.status === "rejected");
        if (failure?.status === "rejected") throw failure.reason;
    };

    return { refresh, persistOrder };
};

const getTopicWords = (catalog: TReviewCatalog, topicIds: Set<number>) =>
    catalog.words.filter((word) => topicIds.has(word.topic_id));

const getSearchText = (catalog: TReviewCatalog, topicIds: Set<number>) => [
    ...catalog.topics.filter((topic) => topicIds.has(topic.id)).map((topic) => topic.title),
    ...getTopicWords(catalog, topicIds).flatMap((word) => [
        word.source,
        word.word_jp,
        word.ru,
        word.note,
        word.examples,
    ]),
];

const DictionaryLanguage = ({ dictionary }: { dictionary: TReviewDictionary }) => {
    const { refresh } = useReviewCatalogActions();
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const changeLanguage = async (language: TReviewLanguage) => {
        if (isSaving || language === dictionary.language) return;
        setIsSaving(true);
        setError(null);
        try {
            await updateReviewDictionary(dictionary.id, dictionary.title, dictionary.sort, language);
            await refresh();
        } catch {
            setError("Не удалось сохранить язык словаря. Попробуйте ещё раз.");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <span className="review-dictionary-language">
            <Dropdown className="d-inline-flex">
                <Dropdown.Toggle
                    id={`review-dictionary-language-${dictionary.id}`}
                    variant="link"
                    bsPrefix="review-dictionary-language-toggle"
                    className="p-0 text-muted quizlet-personal-topic-edit-btn"
                    disabled={isSaving}
                    title={`Язык словаря: ${dictionary.language === "ko" ? "корейский" : "японский"}`}
                    aria-label={`Язык словаря: ${dictionary.language === "ko" ? "корейский" : "японский"}. Изменить язык`}
                >
                    <i className="bi bi-translate" aria-hidden="true" />
                </Dropdown.Toggle>
                <Dropdown.Menu className="review-dictionary-language-menu">
                    {(
                        [
                            { value: "ja", label: "Японский", short: "jp" },
                            { value: "ko", label: "Корейский", short: "kor" },
                        ] as const
                    ).map((language) => (
                        <Dropdown.Item
                            key={language.value}
                            as="button"
                            type="button"
                            title={language.label}
                            aria-label={language.label}
                            active={dictionary.language === language.value}
                            disabled={isSaving}
                            onClick={() => changeLanguage(language.value)}
                        >
                            {language.short}
                        </Dropdown.Item>
                    ))}
                </Dropdown.Menu>
            </Dropdown>
            {error && (
                <span className="text-danger small" role="alert">
                    {error}
                </span>
            )}
        </span>
    );
};

const ReviewCatalogBreadcrumbs = ({ dictionary, topic }: { dictionary?: TReviewDictionary; topic?: TReviewTopic }) => {
    const { refresh } = useReviewCatalogActions();
    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const items: QuizletBreadcrumbItem[] = [
        {
            key: "root",
            label: (
                <>
                    <i className="bi bi-book" aria-hidden="true" />
                    <span>Словари</span>
                </>
            ),
            to: dictionary ? REVIEW_ROUTE_PATHS.root : undefined,
            active: !dictionary,
        },
    ];

    if (dictionary) {
        items.push({
            key: "dictionary",
            label: (
                <>
                    <i className="bi bi-folder2-open" aria-hidden="true" />
                    <span>
                        {topic ? (
                            dictionary.title
                        ) : (
                            <InlineEditableTitle
                                title={dictionary.title}
                                isEditing={isEditingTitle}
                                onEditingChange={setIsEditingTitle}
                                onRename={async (title) => {
                                    await updateReviewDictionary(dictionary.id, title, dictionary.sort);
                                    await refresh();
                                }}
                                editButtonTitle="Переименовать словарь"
                            />
                        )}
                    </span>
                    {!topic && <DictionaryLanguage dictionary={dictionary} />}
                </>
            ),
            to: topic ? REVIEW_ROUTE_PATHS.dictionary(dictionary.id) : undefined,
            active: !topic && !isEditingTitle,
        });
    }
    if (topic) {
        items.push({
            key: "topic",
            label: (
                <>
                    <i className="bi bi-card-text" aria-hidden="true" />
                    <span>
                        <InlineEditableTitle
                            title={topic.title}
                            isEditing={isEditingTitle}
                            onEditingChange={setIsEditingTitle}
                            onRename={async (title) => {
                                await updateReviewTopic(topic.id, title, topic.sort);
                                await refresh();
                            }}
                            editButtonTitle="Переименовать тему"
                        />
                    </span>
                </>
            ),
            active: !isEditingTitle,
        });
    }
    return (
        <QuizletBreadcrumb
            items={items}
            className="mb-3 quizlet-personal-breadcrumb quizlet-teacher-breadcrumb quizlet-catalog-breadcrumb"
        />
    );
};

export const ReviewDictionariesPage = ({ catalog }: { catalog: TReviewCatalog }) => {
    const navigate = useNavigate();
    const { refresh, persistOrder } = useReviewCatalogActions();
    const [language, setLanguage] = useState<TReviewLanguage>("ja");
    const topicIds = (dictionary: TReviewDictionary) =>
        new Set(catalog.topics.filter((topic) => topic.dictionary_id === dictionary.id).map((topic) => topic.id));

    return (
        <ReviewCategoryBrowser catalog={catalog}>
            {(categoryFilter, categoryResults) => (
                <EditableCardGrid
                    toolbarAction={categoryFilter}
                    afterToolbar={categoryResults}
                    navigation={<ReviewCatalogBreadcrumbs />}
                    inlineCreate
                    items={catalog.dictionaries}
                    createPlaceholder="Название словаря"
                    createExtras={
                        <select
                            className="form-select form-select-sm review-create-language"
                            aria-label="Язык нового словаря"
                            title={language === "ja" ? "Японский" : "Корейский"}
                            value={language}
                            onChange={(event) => setLanguage(event.target.value as TReviewLanguage)}
                        >
                            <option value="ja">jp</option>
                            <option value="ko">kor</option>
                        </select>
                    }
                    emptyText="Пока нет словарей. Создайте первый."
                    isTitleBold
                    getSearchText={(dictionary) => getSearchText(catalog, topicIds(dictionary))}
                    getPreviewWords={(dictionary) =>
                        getTopicWords(catalog, topicIds(dictionary)).map((word) => word.ru)
                    }
                    renderMeta={(dictionary) => (
                        <TopicsAndWordsCountMeta
                            topicsCount={topicIds(dictionary).size}
                            wordsCount={getTopicWords(catalog, topicIds(dictionary)).length}
                            wordsLabel="карточек"
                        />
                    )}
                    onOpen={(dictionary) => navigate(REVIEW_ROUTE_PATHS.dictionary(dictionary.id))}
                    onCreate={async (title) => {
                        const { dictionary } = await createReviewDictionary(title, language);
                        await refresh();
                        navigate(REVIEW_ROUTE_PATHS.dictionary(dictionary.id));
                    }}
                    onRename={async (dictionary, title) => {
                        await updateReviewDictionary(dictionary.id, title, dictionary.sort);
                        await refresh();
                    }}
                    onReorder={(dictionaries) => persistOrder(dictionaries, updateReviewDictionary)}
                    onDelete={async (dictionary) => {
                        await deleteReviewDictionary(dictionary.id);
                        await refresh();
                    }}
                />
            )}
        </ReviewCategoryBrowser>
    );
};

export const ReviewDictionaryPage = ({
    catalog,
    dictionary,
}: {
    catalog: TReviewCatalog;
    dictionary: TReviewDictionary;
}) => {
    const navigate = useNavigate();
    const { refresh, persistOrder } = useReviewCatalogActions();

    return (
        <EditableCardGrid
            navigation={<ReviewCatalogBreadcrumbs dictionary={dictionary} />}
            inlineCreate
            items={catalog.topics.filter((topic) => topic.dictionary_id === dictionary.id)}
            createPlaceholder="Название темы"
            emptyText="В этом словаре пока нет тем. Создайте первую."
            getSearchText={(topic) => getSearchText(catalog, new Set([topic.id]))}
            getPreviewWords={(topic) => getTopicWords(catalog, new Set([topic.id])).map((word) => word.ru)}
            renderMeta={(topic) => (
                <WordsCountMeta count={getTopicWords(catalog, new Set([topic.id])).length} label="карточек" />
            )}
            onOpen={(topic) => navigate(REVIEW_ROUTE_PATHS.topic(topic.id))}
            onCreate={async (title) => {
                const { topic } = await createReviewTopic(dictionary.id, title);
                await refresh();
                navigate(REVIEW_ROUTE_PATHS.topic(topic.id));
            }}
            onRename={async (topic, title) => {
                await updateReviewTopic(topic.id, title, topic.sort);
                await refresh();
            }}
            onReorder={(topics) => persistOrder(topics, updateReviewTopic)}
            onDelete={async (topic) => {
                await deleteReviewTopic(topic.id);
                await refresh();
            }}
        />
    );
};

export const ReviewTopicPage = ({ catalog, topic }: { catalog: TReviewCatalog; topic: TReviewTopic }) => {
    const assignCategories = useReviewCategoryAssignment();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { refresh } = useReviewCatalogActions();
    const dictionary = catalog.dictionaries.find((item) => item.id === topic.dictionary_id);

    const saveHiddenColumns = useCallback(
        async (hidden: TReviewHiddenColumn[], onlyIfUnset = false) => {
            const { topic: saved } = await saveReviewTopicColumns(topic.id, hidden, onlyIfUnset);
            queryClient.setQueryData<TReviewCatalog>(reviewKeys.catalog(), (previous) =>
                previous
                    ? {
                          ...previous,
                          topics: previous.topics.map((item) => (item.id === saved.id ? saved : item)),
                      }
                    : previous,
            );
            return saved.hidden_columns ?? [];
        },
        [queryClient, topic.id],
    );

    const removeTopic = async () => {
        await deleteReviewTopic(topic.id);
        navigate(REVIEW_ROUTE_PATHS.dictionary(topic.dictionary_id));
        await refresh();
    };

    const saveWords = async (changes: ReviewWordsChanges) => {
        for (const wordId of changes.deletedIds) await deleteReviewWord(wordId);
        for (const word of changes.created) await createReviewWord(topic.id, word);
        for (const { id, ...word } of changes.updated) await updateReviewWord(id, word);
        const fresh = await queryClient.fetchQuery({ ...reviewQueries.catalog(), staleTime: 0 });
        return fresh.words.filter((word) => word.topic_id === topic.id);
    };

    return (
        <>
            <ReviewCatalogBreadcrumbs dictionary={dictionary} topic={topic} />
            <div className="quizlet-main-container">
                <ReviewTopicEditor
                    categories={catalog.categories}
                    onCategoriesChange={assignCategories}
                    key={topic.id}
                    topicId={topic.id}
                    serverHiddenColumns={topic.hidden_columns}
                    onSaveHiddenColumns={saveHiddenColumns}
                    initialWords={catalog.words.filter((word) => word.topic_id === topic.id)}
                    onSave={saveWords}
                    headerAction={<TopicDeleteHeaderAction onDelete={removeTopic} />}
                />
            </div>
        </>
    );
};
