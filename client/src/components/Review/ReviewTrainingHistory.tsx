import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import AssignmentResultTags from "components/Quizlet/shared/AssignmentResultTags";
import { QuizletTag } from "components/Quizlet/shared/QuizletModeTags";
import type { TReviewTopic } from "models/TReview";

import { REVIEW_ROUTE_PATHS } from "./reviewRoutes";
import styles from "./ReviewTrainingHistory.module.css";

import assignedStyles from "components/Quizlet/shared/AssignedWork.module.css";

import "components/Quizlet/QuizletShared.css";

export interface ReviewTrainingHistoryEntry {
    id: string;
    mode?: "cards" | "drawing" | "listening" | "typing";
    startedAt: number;
    endedAt: number;
    elapsedSeconds: number;
    reviewedWords: number;
    skippedWords: number;
    incorrectAnswers: number;
    totalWords: number;
    direction: "jp_to_ru" | "ru_to_jp";
    easyCount: number;
    partialCount: number;
    forgotCount: number;
    topicTitles: string[];
    repeatedTopics?: { id: number; title: string }[];
    destinationCounts?: { shaky: number; passive: number; active: number };
}

interface Props {
    entries: ReviewTrainingHistoryEntry[];
    topics: TReviewTopic[];
    hasStorageError: boolean;
}

const HISTORY_PAGE_SIZE = 20;

const getDirectionLabel = (direction: ReviewTrainingHistoryEntry["direction"]) =>
    direction === "jp_to_ru" ? "Слово → перевод" : "Перевод → слово";

interface HistoryProgressItem {
    label: string;
    count: number;
    tone: string;
}

const HistoryProgress = ({ items, compact = false }: { items: HistoryProgressItem[]; compact?: boolean }) => {
    return (
        <div className={styles.progress}>
            <div
                className={`${styles.bar} ${compact ? styles.compact : ""}`}
                role="img"
                aria-label={items.map((item) => `${item.label}: ${item.count}`).join(", ")}
            >
                {items
                    .filter((item) => item.count > 0)
                    .map((item) => {
                        return (
                            <span
                                key={item.label}
                                className={`${styles.segment} ${styles[item.tone]}`}
                                style={{ flexGrow: item.count }}
                                title={item.label}
                            >
                                <span>{item.count}</span>
                            </span>
                        );
                    })}
            </div>
            <div className={styles.legend}>
                {items.map((item) => (
                    <span key={item.label} className={styles.outcome}>
                        <span className={`${styles.dot} ${styles[item.tone]}`} aria-hidden="true" />
                        <span>{item.label}</span>
                    </span>
                ))}
            </div>
        </div>
    );
};

const ReviewTrainingHistory = ({ entries, topics, hasStorageError }: Props) => {
    const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
    const sortedEntries = useMemo(() => [...entries].sort((a, b) => b.endedAt - a.endedAt), [entries]);

    return (
        <div className="quizlet-main-container quizlet-main-container--plain">
            {hasStorageError && (
                <div className="alert alert-warning mb-3">
                    Не удалось полностью прочитать историю тренировок из браузера. Новые попытки будут сохраняться
                    заново.
                </div>
            )}

            {entries.length === 0 && <div className="text-muted">Завершённых тренировок пока нет.</div>}

            <div className={`quizlet-assignment-list ${assignedStyles.list} ${styles.list}`}>
                {sortedEntries.slice(0, visibleCount).map((entry) => {
                    const repeatedTopics =
                        entry.repeatedTopics ??
                        entry.topicTitles.map((title) => {
                            const matches = topics.filter((topic) => topic.title === title);
                            return { id: matches.length === 1 ? matches[0].id : null, title };
                        });
                    const modeLabel =
                        entry.mode === "typing"
                            ? "Вспомни и напечатай"
                            : entry.mode === "listening"
                              ? "Послушать"
                              : entry.mode === "drawing"
                                ? "Нарисуй"
                                : "Карточки";
                    const destinations = [
                        { label: "Shaky", count: entry.destinationCounts?.shaky ?? 0, tone: "pink" },
                        { label: "Passive", count: entry.destinationCounts?.passive ?? 0, tone: "yellow" },
                        { label: "Active", count: entry.destinationCounts?.active ?? 0, tone: "green" },
                    ];
                    const outcomes = [
                        {
                            label:
                                entry.mode === "drawing" || entry.mode === "listening" || entry.mode === "typing"
                                    ? "Верно с первого раза"
                                    : "Помню сразу",
                            count: entry.easyCount,
                            tone: "green",
                        },
                        { label: "Частично", count: entry.partialCount, tone: "yellow" },
                        { label: "Забыла", count: entry.forgotCount, tone: "pink" },
                        { label: "Не выполнено", count: entry.skippedWords, tone: "neutral" },
                    ];

                    return (
                        <div key={entry.id} className={`card quizlet-assignment-card ${styles.card}`}>
                            <div className="card-body quizlet-assignment-card__body">
                                <div className="quizlet-assignment-card__header">
                                    <div className="quizlet-assignment-card__main">
                                        <div className={`quizlet-assignment-card__heading ${styles.heading}`}>
                                            <QuizletTag label={modeLabel} />
                                            {entry.mode !== "drawing" &&
                                                entry.mode !== "listening" &&
                                                entry.mode !== "typing" && (
                                                    <QuizletTag label={getDirectionLabel(entry.direction)} />
                                                )}
                                            <span className="quizlet-assignment-pill">Слов: {entry.totalWords}</span>
                                        </div>
                                        <ul className={styles.topics} aria-label="Повторенные темы">
                                            {repeatedTopics.map((topic, index) => {
                                                const currentTopic = topics.find((item) => item.id === topic.id);
                                                return (
                                                    <li key={`${topic.id}_${index}`}>
                                                        {currentTopic ? (
                                                            <Link
                                                                className={styles.topicTag}
                                                                to={REVIEW_ROUTE_PATHS.topic(currentTopic.id)}
                                                            >
                                                                {currentTopic.title}
                                                            </Link>
                                                        ) : (
                                                            <span className={styles.topicTag} title="Топик недоступен">
                                                                {topic.title}
                                                            </span>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </div>
                                </div>

                                <AssignmentResultTags
                                    mistakes={entry.incorrectAnswers}
                                    durationSeconds={entry.elapsedSeconds}
                                    completedAt={new Date(entry.endedAt).toISOString()}
                                />

                                <HistoryProgress items={outcomes} />

                                <section className={styles.destinations}>
                                    <div className={styles.progressTitle}>Статусы после попытки</div>
                                    {entry.destinationCounts ? (
                                        <HistoryProgress items={destinations} compact />
                                    ) : (
                                        <div className="text-muted small">Данные о конечных статусах не сохранены.</div>
                                    )}
                                </section>
                            </div>
                        </div>
                    );
                })}
            </div>

            {visibleCount < entries.length && (
                <div className="text-center mt-3">
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setVisibleCount((count) => count + HISTORY_PAGE_SIZE)}
                    >
                        Показать ещё
                    </button>
                </div>
            )}
        </div>
    );
};

export default ReviewTrainingHistory;
