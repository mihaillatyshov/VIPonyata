import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { TReviewCatalog } from "api/review";
import { TReviewWord, TReviewWordStatus } from "models/TReview";

import { REVIEW_ROUTE_PATHS } from "./reviewRoutes";
import ReviewStatusPlant from "./ReviewStatusPlant";
import { createEmptyStageSummary } from "./reviewTraining";
import ReviewWordFreezeButton from "./ReviewWordFreezeButton";

const STATUS_CARDS: Array<{ status: TReviewWordStatus; label: string }> = [
    { status: "shaky", label: "Shaky" },
    { status: "passive", label: "Passive" },
    { status: "active", label: "Active" },
];

const WORD_COLUMNS = [
    { field: "source", label: "Источник" },
    { field: "word_jp", label: "Словосочетание" },
    { field: "ru", label: "Перевод" },
    { field: "note", label: "Примечание" },
    { field: "examples", label: "Примеры" },
] as const;

/** Сколько слов в каждом статусе запоминания и на каждой стадии; замороженные — отдельно. */
const ReviewStatusesPanel = ({ catalog }: { catalog: TReviewCatalog }) => {
    const { words } = catalog;
    const [selectedStatus, setSelectedStatus] = useState<TReviewWordStatus | "frozen" | null>(null);
    const topics = new Map(catalog.topics.map((topic) => [topic.id, topic]));
    const dictionaries = new Map(catalog.dictionaries.map((dictionary) => [dictionary.id, dictionary]));
    const visibleWords = words.filter((word) =>
        selectedStatus === "frozen" ? word.is_frozen : !word.is_frozen && word.status === selectedStatus,
    );
    visibleWords.sort((left, right) => {
        const leftTopic = topics.get(left.topic_id);
        const rightTopic = topics.get(right.topic_id);
        const leftDictionary = leftTopic && dictionaries.get(leftTopic.dictionary_id);
        const rightDictionary = rightTopic && dictionaries.get(rightTopic.dictionary_id);
        return (
            (leftDictionary?.sort ?? 0) - (rightDictionary?.sort ?? 0) ||
            (leftTopic?.dictionary_id ?? 0) - (rightTopic?.dictionary_id ?? 0) ||
            (leftTopic?.sort ?? 0) - (rightTopic?.sort ?? 0) ||
            left.topic_id - right.topic_id
        );
    });
    const wordsByTopic = new Map<number, TReviewWord[]>();
    for (const word of visibleWords) {
        const topicWords = wordsByTopic.get(word.topic_id);
        if (topicWords) topicWords.push(word);
        else wordsByTopic.set(word.topic_id, [word]);
    }
    const selectedLabel =
        selectedStatus === "frozen" ? "Frozen" : STATUS_CARDS.find(({ status }) => status === selectedStatus)?.label;
    const summary = useMemo(
        () =>
            words.reduce(
                (result, word) => {
                    if (word.is_frozen) {
                        result.frozen += 1;
                        return result;
                    }

                    result[word.status] += 1;
                    result.stages[word.status][word.stage] += 1;
                    return result;
                },
                {
                    shaky: 0,
                    passive: 0,
                    active: 0,
                    frozen: 0,
                    stages: {
                        shaky: createEmptyStageSummary(),
                        passive: createEmptyStageSummary(),
                        active: createEmptyStageSummary(),
                    },
                },
            ),
        [words],
    );

    return (
        <section className="review-training-panel">
            <div className="review-status-grid">
                {STATUS_CARDS.map(({ status, label }) => (
                    <button
                        key={status}
                        type="button"
                        className={`review-status-card review-status-card-button ${status}`}
                        aria-expanded={selectedStatus === status}
                        aria-controls="review-status-words"
                        onClick={() => setSelectedStatus(selectedStatus === status ? null : status)}
                    >
                        <span className="review-status-card-label">{label}</span>
                        <span className="review-status-card-summary">
                            <ReviewStatusPlant status={status} />
                            <span className="review-status-card-value">{summary[status]}</span>
                        </span>
                        <span className="review-status-card-breakdown">
                            <span className="review-status-card-bar" aria-hidden="true">
                                {([1, 2, 3] as const).map((stage) => (
                                    <span
                                        key={stage}
                                        className={`review-status-card-bar-segment stage-${stage}`}
                                        style={{ flexGrow: summary.stages[status][stage] }}
                                    />
                                ))}
                            </span>
                            <span className="review-status-card-stages">
                                {([1, 2, 3] as const).map((stage) => (
                                    <span key={stage} className={`review-status-card-stage-pill stage-${stage}`}>
                                        <span className="review-status-card-stage-icon" aria-hidden="true" />
                                        <span className="visually-hidden">Стадия {stage}: </span>
                                        {summary.stages[status][stage]}
                                    </span>
                                ))}
                            </span>
                        </span>
                    </button>
                ))}
            </div>
            <button
                type="button"
                className="review-status-card review-status-card-button frozen"
                aria-expanded={selectedStatus === "frozen"}
                aria-controls="review-status-words"
                onClick={() => setSelectedStatus(selectedStatus === "frozen" ? null : "frozen")}
            >
                <i className="bi bi-snow review-status-frozen-icon" aria-hidden="true" />
                <span className="review-status-card-label">Frozen</span>
                <span className="review-status-card-note">Скрыты из smart review</span>
                <span className="review-status-card-value">{summary.frozen}</span>
            </button>
            <div id="review-status-words" className="review-status-words">
                {selectedStatus !== null && (
                    <>
                        <h2 className="review-training-section-label">
                            {selectedLabel} · {visibleWords.length}
                        </h2>
                        {visibleWords.length === 0 ? (
                            <p className="text-muted mb-0">В этом статусе пока нет слов.</p>
                        ) : (
                            <div className="review-status-tables">
                                {Array.from(wordsByTopic, ([topicId, topicWords]) => {
                                    const topic = topics.get(topicId);
                                    const dictionary = topic && dictionaries.get(topic.dictionary_id);
                                    const columns = WORD_COLUMNS.filter(({ field }) =>
                                        topicWords.some((word) => word[field]?.trim()),
                                    );
                                    const headingId = `review-status-topic-${topicId}`;
                                    return (
                                        <section key={topicId} aria-labelledby={headingId}>
                                            <h3 id={headingId} className="review-status-table-heading">
                                                {dictionary && (
                                                    <>
                                                        <Link to={REVIEW_ROUTE_PATHS.dictionary(dictionary.id)}>
                                                            {dictionary.title}
                                                        </Link>
                                                        <span aria-hidden="true"> / </span>
                                                    </>
                                                )}
                                                {topic ? (
                                                    <Link to={REVIEW_ROUTE_PATHS.topic(topic.id)}>{topic.title}</Link>
                                                ) : (
                                                    "Без топика"
                                                )}
                                                <span className="review-status-table-count">
                                                    {" "}
                                                    · {topicWords.length}
                                                </span>
                                            </h3>
                                            <div className="quizlet-personal-topic-editor-table-wrap review-status-table-wrap">
                                                <table
                                                    aria-labelledby={headingId}
                                                    className="table table-sm align-middle mb-0 quizlet-personal-topic-editor-table review-status-table"
                                                >
                                                    <thead>
                                                        <tr className="table-light">
                                                            {columns.map(({ field, label }) => (
                                                                <th
                                                                    key={field}
                                                                    scope="col"
                                                                    className="quizlet-dictionary-table-head"
                                                                >
                                                                    {label}
                                                                </th>
                                                            ))}
                                                            <th
                                                                scope="col"
                                                                className="quizlet-dictionary-table-head review-status-stage"
                                                            >
                                                                <span className="review-stage-heading">
                                                                    <span
                                                                        className="review-stage-heading-icon"
                                                                        aria-hidden="true"
                                                                    >
                                                                        <i className="bi bi-layers" />
                                                                    </span>
                                                                    Стадия
                                                                </span>
                                                            </th>
                                                            <th
                                                                scope="col"
                                                                className="quizlet-dictionary-table-head review-word-freeze-column"
                                                            >
                                                                Заморозка
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {topicWords.map((word) => (
                                                            <tr key={word.id}>
                                                                {columns.map(({ field }) => (
                                                                    <td key={field}>
                                                                        {word[field]?.trim() ? word[field] : "—"}
                                                                    </td>
                                                                ))}
                                                                <td className="review-status-stage">
                                                                    <span
                                                                        className={`review-stage-indicator review-stage-indicator-${word.stage}`}
                                                                    >
                                                                        <span
                                                                            className="review-stage-circle"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span className="review-stage-number">
                                                                            <span className="visually-hidden">
                                                                                Стадия{" "}
                                                                            </span>
                                                                            {word.stage}
                                                                        </span>
                                                                    </span>
                                                                </td>
                                                                <td className="text-center">
                                                                    <ReviewWordFreezeButton word={word} />
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </section>
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
};

export default ReviewStatusesPanel;
