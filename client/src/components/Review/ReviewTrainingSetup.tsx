import { Dispatch } from "react";

import { TReviewCatalog } from "api/review";

import "../Quizlet/shared/TopicPicker.css";

import RandomReviewSettings from "./RandomReviewSettings";
import ReviewFlashcardSettings from "./ReviewFlashcardSettings";
import { ReviewSetupAction, ReviewSetupState } from "./reviewSetupReducer";
import { getRandomReviewWords, ReviewTrainingMode } from "./reviewTraining";
import { getSelectedReviewWritingWords } from "./Writing/reviewWritingModel";

const MODE_OPTIONS: Array<{ mode: ReviewTrainingMode; label: string; icon: string; description: string }> = [
    {
        mode: "topics",
        label: "По топикам",
        icon: "bi-collection",
        description: "повторяй карточки из выбранных топиков",
    },
    {
        mode: "random",
        label: "Random Review",
        icon: "bi-shuffle",
        description: "повторяй случайные карточки из словарей",
    },
    {
        mode: "smart_random",
        label: "Smart Random Review",
        icon: "bi-stars",
        description: "повторяй карточки с учётом уровня запоминания",
    },
];

interface TopicsPickerProps {
    catalog: TReviewCatalog;
    selectedTopicIds: number[];
    dispatch: Dispatch<ReviewSetupAction>;
}

const TopicsPicker = ({ catalog, selectedTopicIds, dispatch }: TopicsPickerProps) => {
    return (
        <section className="review-training-panel topic-picker-topics-panel" aria-labelledby="review-topics-heading">
            <h2 id="review-topics-heading" className="topic-picker-topics-heading">
                Топики
            </h2>
            <div className="topic-picker-topic-list">
                {catalog.dictionaries.map((dictionary) => {
                    const dictionaryTopics = catalog.topics.filter((topic) => topic.dictionary_id === dictionary.id);
                    const dictionaryTopicIds = dictionaryTopics.map((topic) => topic.id);
                    const selectedTopicsCount = dictionaryTopicIds.filter((topicId) =>
                        selectedTopicIds.includes(topicId),
                    ).length;
                    const isDictionarySelected =
                        dictionaryTopicIds.length > 0 && selectedTopicsCount === dictionaryTopicIds.length;
                    return (
                        <div className="topic-picker-dictionary" key={dictionary.id}>
                            <button
                                type="button"
                                className="topic-picker-dictionary-title"
                                aria-label={`Выбрать все топики: ${dictionary.title}`}
                                aria-pressed={isDictionarySelected ? true : selectedTopicsCount > 0 ? "mixed" : false}
                                disabled={dictionaryTopics.length === 0}
                                onClick={() =>
                                    dispatch({ type: "toggleDictionaryTopics", topicIds: dictionaryTopicIds })
                                }
                            >
                                <i className="bi bi-folder2" aria-hidden="true" />
                                <span>{dictionary.title}</span>
                            </button>
                            {dictionaryTopics.length === 0 ? (
                                <div className="topic-picker-topics-empty">Нет топиков</div>
                            ) : (
                                <div className="topic-picker-topic-chips">
                                    {dictionaryTopics.map((topic) => (
                                        <button
                                            key={topic.id}
                                            type="button"
                                            className={`topic-picker-topic-chip${selectedTopicIds.includes(topic.id) ? " is-selected" : ""}`}
                                            aria-pressed={selectedTopicIds.includes(topic.id)}
                                            onClick={() => dispatch({ type: "toggleTopic", topicId: topic.id })}
                                        >
                                            <span>{topic.title}</span>
                                            <span className="topic-picker-topic-count">
                                                (<i className="bi bi-stack" aria-hidden="true" />{" "}
                                                {catalog.words.filter((word) => word.topic_id === topic.id).length})
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

interface ReviewTrainingSetupProps {
    catalog: TReviewCatalog;
    setup: ReviewSetupState;
    dispatch: Dispatch<ReviewSetupAction>;
    memoryStateError: string | null;
    onStart: () => void;
}

const ReviewTrainingSetup = ({ catalog, setup, dispatch, memoryStateError, onStart }: ReviewTrainingSetupProps) => {
    if (setup.listening) {
        const dictionaries = catalog.dictionaries.filter((dictionary) => dictionary.language === "ko");
        const topics = catalog.topics.filter((topic) =>
            dictionaries.some((dictionary) => dictionary.id === topic.dictionary_id),
        );
        catalog = {
            ...catalog,
            dictionaries,
            topics,
            words: catalog.words.filter((word) => topics.some((topic) => topic.id === word.topic_id)),
        };
    }
    const isRandom = !setup.writing && setup.mode !== "topics";
    const nonFrozenWordsCount = getRandomReviewWords(catalog.words, catalog.topics, setup.excludedDictionaryIds).length;
    const trainingWordCount = setup.writing
        ? getSelectedReviewWritingWords(catalog, setup.selectedTopicIds).length
        : setup.mode === "topics"
          ? catalog.words.filter((word) => setup.selectedTopicIds.includes(word.topic_id)).length
          : Math.min(setup.randomCount, nonFrozenWordsCount);

    return (
        <>
            <section className="review-training-panel">
                <div className="quizlet-exercise-modes review-training-mode-toggle">
                    {MODE_OPTIONS.map((option) => (
                        <button
                            key={option.mode}
                            type="button"
                            className={`quizlet-exercise-mode${!setup.writing && setup.mode === option.mode ? " is-selected" : ""}`}
                            aria-pressed={!setup.writing && setup.mode === option.mode}
                            onClick={() => dispatch({ type: "setMode", mode: option.mode })}
                        >
                            <span className="quizlet-exercise-mode-title">
                                <i className={`bi ${option.icon} text-primary`} aria-hidden="true" />
                                <span>{option.label}</span>
                            </span>
                            <span className="quizlet-exercise-mode-description">{option.description}</span>
                        </button>
                    ))}
                    <button
                        type="button"
                        className={`quizlet-exercise-mode${setup.writing && !setup.listening && !setup.typing ? " is-selected" : ""}`}
                        aria-pressed={setup.writing && !setup.listening && !setup.typing}
                        onClick={() => dispatch({ type: "setWriting" })}
                    >
                        <span className="quizlet-exercise-mode-title">
                            <i className="bi bi-pencil text-primary" aria-hidden="true" />
                            <span>Нарисуй</span>
                        </span>
                        <span className="quizlet-exercise-mode-description">рисуешь и запоминаешь, как пишется</span>
                    </button>
                    <button
                        type="button"
                        className={`quizlet-exercise-mode${setup.typing ? " is-selected" : ""}`}
                        aria-pressed={setup.typing}
                        onClick={() => dispatch({ type: "setTyping" })}
                    >
                        <span className="quizlet-exercise-mode-title">
                            <i className="bi bi-keyboard text-primary" aria-hidden="true" />
                            <span>Вспомни и напечатай</span>
                        </span>
                        <span className="quizlet-exercise-mode-description">
                            вспоминаешь слово и вводишь ответ с клавиатуры
                        </span>
                    </button>
                    <button
                        type="button"
                        className={`quizlet-exercise-mode${setup.listening ? " is-selected" : ""}`}
                        aria-pressed={setup.listening}
                        onClick={() => dispatch({ type: "setListening" })}
                    >
                        <span className="quizlet-exercise-mode-title">
                            <i className="bi bi-volume-up text-primary" aria-hidden="true" />
                            <span>Послушать</span>
                        </span>
                        <span className="quizlet-exercise-mode-description">
                            послушай и собери слово на корейской клавиатуре
                        </span>
                    </button>
                </div>
                {setup.listening && (
                    <div
                        className="quizlet-drawing-mode quizlet-writing-mode"
                        role="group"
                        aria-label="Что дано в упражнении?"
                    >
                        <div className="quizlet-drawing-mode-label">
                            <i className="bi bi-volume-up text-primary" aria-hidden="true" />
                            Что дано в упражнении?
                        </div>
                        {(
                            [
                                { value: "audio", label: "Озвучка того, что нужно написать", icon: "bi-volume-up" },
                                { value: "translation", label: "Перевод написан", icon: "bi-card-text" },
                            ] as const
                        ).map(({ value, label, icon }) => (
                            <label
                                key={value}
                                className={`quizlet-drawing-mode-option${setup.listeningPrompt === value ? " is-selected" : ""}`}
                            >
                                <input
                                    type="radio"
                                    name="review-listening-prompt"
                                    className="form-check-input"
                                    checked={setup.listeningPrompt === value}
                                    onChange={() => dispatch({ type: "setListeningPrompt", prompt: value })}
                                />
                                <span className="quizlet-drawing-mode-example" aria-hidden="true">
                                    <i className={`bi ${icon}`} />
                                </span>
                                <span className="quizlet-drawing-mode-description">{label}</span>
                            </label>
                        ))}
                    </div>
                )}
                {setup.listening && (
                    <p className="small text-muted mt-3 mb-0">
                        Доступны только корейские словари. Собирай слоги на экране или вводи с клавиатуры ноутбука.
                    </p>
                )}
                {!setup.writing && !isRandom && <ReviewFlashcardSettings setup={setup} dispatch={dispatch} />}
                {setup.writing && !setup.listening && !setup.typing && (
                    <p className="small text-muted mt-3 mb-0">
                        Напишите ответ по одному символу. Язык распознавания определяется по словарю каждого слова. Для
                        корейского один символ — целый слоговой блок.
                    </p>
                )}
                {memoryStateError && <div className="alert alert-warning mt-3 mb-0">{memoryStateError}</div>}
            </section>

            {setup.writing || setup.mode === "topics" ? (
                <TopicsPicker catalog={catalog} selectedTopicIds={setup.selectedTopicIds} dispatch={dispatch} />
            ) : (
                <RandomReviewSettings
                    catalog={catalog}
                    setup={setup}
                    dispatch={dispatch}
                    availableCount={nonFrozenWordsCount}
                    trainingWordCount={trainingWordCount}
                    onStart={onStart}
                />
            )}

            {!isRandom && (
                <section className="review-training-panel review-training-panel-start">
                    <div className="review-training-start-row">
                        <button
                            type="button"
                            className="btn quizlet-words-save-btn review-training-start-button"
                            disabled={trainingWordCount === 0}
                            onClick={onStart}
                        >
                            Начать тренировку
                        </button>
                        <div className="review-training-selected-count">
                            {setup.writing || setup.mode === "topics" ? "Выбрано карточек:" : "Размер сессии:"}{" "}
                            <span>{trainingWordCount}</span>
                        </div>
                    </div>
                </section>
            )}
        </>
    );
};

export default ReviewTrainingSetup;
