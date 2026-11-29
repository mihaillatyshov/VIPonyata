import { Dispatch, useState } from "react";

import { TReviewCatalog } from "api/review";

import { ReviewSetupAction, ReviewSetupState } from "./reviewSetupReducer";
import {
    getRandomReviewWords,
    REVIEW_RANDOM_SESSION_SIZES,
    ReviewTrainingMode,
    TrainingSession,
} from "./reviewTraining";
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

const DIRECTION_OPTIONS: Array<{ direction: TrainingSession["direction"]; label: string }> = [
    { direction: "jp_to_ru", label: "Слово → перевод" },
    { direction: "ru_to_jp", label: "Перевод → слово" },
];

const toggleButtonClass = (isActive: boolean) =>
    `quizlet-flashcard-direction review-direction-button${isActive ? " is-selected" : ""}`;

interface TopicsPickerProps {
    catalog: TReviewCatalog;
    selectedTopicIds: number[];
    dispatch: Dispatch<ReviewSetupAction>;
}

const TopicsPicker = ({ catalog, selectedTopicIds, dispatch }: TopicsPickerProps) => {
    const [collapsedIds, setCollapsedIds] = useState<number[]>([]);
    return (
        <section className="review-training-panel">
            <div className="review-training-section-label">Топики</div>
            <div className="review-training-topic-list">
                {catalog.dictionaries.map((dictionary) => {
                    const dictionaryTopics = catalog.topics.filter((topic) => topic.dictionary_id === dictionary.id);
                    const dictionaryTopicIds = dictionaryTopics.map((topic) => topic.id);
                    const selectedTopicsCount = dictionaryTopicIds.filter((topicId) =>
                        selectedTopicIds.includes(topicId),
                    ).length;
                    const isDictionarySelected =
                        dictionaryTopicIds.length > 0 && selectedTopicsCount === dictionaryTopicIds.length;
                    const dictionaryWordCount = catalog.words.filter((word) =>
                        dictionaryTopicIds.includes(word.topic_id),
                    ).length;
                    const isExpanded = !collapsedIds.includes(dictionary.id);

                    return (
                        <div className="quizlet-setup-dictionary-card" key={dictionary.id}>
                            <div className="quizlet-setup-dictionary-header">
                                <div className="quizlet-setup-dictionary-checkbox-wrap">
                                    <input
                                        className="form-check-input mt-0"
                                        type="checkbox"
                                        aria-label={`Выбрать все темы: ${dictionary.title}`}
                                        checked={isDictionarySelected}
                                        disabled={dictionaryTopics.length === 0}
                                        ref={(input) => {
                                            if (input !== null) {
                                                input.indeterminate = selectedTopicsCount > 0 && !isDictionarySelected;
                                            }
                                        }}
                                        onChange={(event) => {
                                            dispatch({ type: "toggleDictionaryTopics", topicIds: dictionaryTopicIds });
                                            event.target.blur();
                                        }}
                                    />
                                </div>
                                <button
                                    type="button"
                                    className="quizlet-setup-dictionary-toggle"
                                    aria-expanded={isExpanded}
                                    aria-controls={`review-dictionary-topics-${dictionary.id}`}
                                    onClick={() =>
                                        setCollapsedIds((ids) =>
                                            isExpanded
                                                ? [...ids, dictionary.id]
                                                : ids.filter((id) => id !== dictionary.id),
                                        )
                                    }
                                >
                                    <span className="quizlet-setup-dictionary-toggle-icon" aria-hidden="true">
                                        {isExpanded ? "−" : "+"}
                                    </span>
                                    <span className="fw-bold text-dark quizlet-group-checkbox-title">
                                        {dictionary.title}
                                        <span className="quizlet-dictionary-word-count">
                                            {` (${dictionaryTopics.length} тем • ${dictionaryWordCount} карточек)`}
                                        </span>
                                    </span>
                                    {selectedTopicsCount > 0 && (
                                        <span className="quizlet-setup-selected-badge">
                                            {selectedTopicsCount} выбрано
                                        </span>
                                    )}
                                </button>
                            </div>

                            {dictionaryTopics.length === 0 ? (
                                <div className="small text-muted quizlet-setup-empty-state">Нет топиков</div>
                            ) : (
                                <div
                                    id={`review-dictionary-topics-${dictionary.id}`}
                                    className={`quizlet-setup-topics-collapse${isExpanded ? " is-expanded" : ""}`}
                                    inert={!isExpanded}
                                >
                                    <div className="quizlet-setup-topics-collapse-inner">
                                        <div className="d-flex flex-wrap gap-2 quizlet-setup-topic-list">
                                            {dictionaryTopics.map((topic) => (
                                                <label
                                                    key={topic.id}
                                                    className="form-check me-3 quizlet-topic-checkbox-label quizlet-setup-topic-chip"
                                                >
                                                    <input
                                                        className="form-check-input"
                                                        type="checkbox"
                                                        checked={selectedTopicIds.includes(topic.id)}
                                                        onChange={(event) => {
                                                            dispatch({ type: "toggleTopic", topicId: topic.id });
                                                            event.target.blur();
                                                        }}
                                                    />
                                                    <span className="form-check-label">
                                                        {topic.title}
                                                        <span className="quizlet-dictionary-word-count">
                                                            {` (${catalog.words.filter((word) => word.topic_id === topic.id).length})`}
                                                        </span>
                                                    </span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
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
                        className={`quizlet-exercise-mode${setup.writing ? " is-selected" : ""}`}
                        aria-pressed={setup.writing}
                        onClick={() => dispatch({ type: "setWriting" })}
                    >
                        <span className="quizlet-exercise-mode-title">
                            <i className="bi bi-pencil text-primary" aria-hidden="true" />
                            <span>Нарисуй</span>
                        </span>
                        <span className="quizlet-exercise-mode-description">рисуешь и запоминаешь, как пишется</span>
                    </button>
                </div>

                {!setup.writing && (
                    <div className="quizlet-flashcard-settings">
                        <div>
                            <div className="quizlet-flashcard-settings-heading">Направление перевода</div>
                            <div
                                className="quizlet-flashcard-directions"
                                role="group"
                                aria-label="Направление перевода"
                            >
                                {DIRECTION_OPTIONS.map((option) => (
                                    <button
                                        key={option.direction}
                                        type="button"
                                        className="quizlet-flashcard-direction"
                                        aria-pressed={setup.direction === option.direction}
                                        onClick={() => dispatch({ type: "setDirection", direction: option.direction })}
                                    >
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <div className="quizlet-flashcard-settings-heading">Дополнительно</div>
                            <label className="quizlet-flashcard-hints" htmlFor="reviewSpeakJpAfterFlip">
                                <input
                                    id="reviewSpeakJpAfterFlip"
                                    type="checkbox"
                                    checked={setup.speakJpAfterFlip}
                                    onChange={(event) => {
                                        dispatch({ type: "setSpeakJpAfterFlip", enabled: event.target.checked });
                                        event.target.blur();
                                    }}
                                />
                                <span>Озвучка слова после переворота</span>
                            </label>

                            <label className="quizlet-flashcard-hints mt-2" htmlFor="reviewAutoSpeakCards">
                                <input
                                    id="reviewAutoSpeakCards"
                                    type="checkbox"
                                    checked={setup.autoSpeakCards}
                                    onChange={(event) => {
                                        dispatch({ type: "setAutoSpeakCards", enabled: event.target.checked });
                                        event.target.blur();
                                    }}
                                />
                                <span>Автоозвучка</span>
                            </label>
                        </div>
                    </div>
                )}
                {setup.writing && (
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
                <section className="review-training-panel">
                    <div className="review-training-section-label">
                        {setup.mode === "random" ? "Random Review" : "Smart Random Review"}
                    </div>
                    <div className="review-random-size-list" role="radiogroup" aria-label="Размер сессии">
                        {REVIEW_RANDOM_SESSION_SIZES.map((size) => (
                            <button
                                key={size}
                                type="button"
                                className={toggleButtonClass(setup.randomCount === size)}
                                role="radio"
                                aria-checked={setup.randomCount === size}
                                onClick={() => dispatch({ type: "setRandomCount", count: size })}
                            >
                                {size}
                            </button>
                        ))}
                    </div>
                    <div className="small text-muted mt-3">
                        {setup.mode === "random"
                            ? "Случайная сессия берёт незамороженные карточки с учётом исключённых словарей."
                            : "Smart Random Review смешивает незамороженные слова как 60% shaky, 35% passive и 5% active с добором из оставшихся слов при нехватке."}
                    </div>
                    <fieldset className="mt-3">
                        <legend className="fs-6 fw-semibold">Исключить словари</legend>
                        <div className="small text-muted mb-2">
                            Отмеченные словари не попадут в этот ран. Для следующего нового рана исключения сбросятся.
                        </div>
                        <div className="review-excluded-dictionaries">
                            {catalog.dictionaries.map((dictionary) => (
                                <label key={dictionary.id} className="form-check mb-0">
                                    <input
                                        className="form-check-input"
                                        type="checkbox"
                                        checked={setup.excludedDictionaryIds.includes(dictionary.id)}
                                        onChange={(event) => {
                                            dispatch({ type: "toggleExcludedDictionary", dictionaryId: dictionary.id });
                                            event.target.blur();
                                        }}
                                    />
                                    <span className="form-check-label">{dictionary.title}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <div className="review-random-summary mt-3">
                        Доступно незамороженных карточек: <strong>{nonFrozenWordsCount}</strong>
                    </div>
                </section>
            )}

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
        </>
    );
};

export default ReviewTrainingSetup;
