import { useId, useMemo, useState } from "react";

import AssignmentResultTags from "components/Quizlet/shared/AssignmentResultTags";
import { QuizletTag } from "components/Quizlet/shared/QuizletModeTags";

import styles from "./ReviewTrainingHistory.module.css";

import assignedStyles from "components/Quizlet/shared/AssignedWork.module.css";

import "components/Quizlet/QuizletShared.css";

export interface ReviewTrainingHistoryEntry {
    id: string;
    mode?: "cards" | "drawing";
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
    destinationCounts?: { shaky: number; passive: number; active: number };
}

interface Props {
    entries: ReviewTrainingHistoryEntry[];
    expandedEntryId: string | null;
    hasStorageError: boolean;
    onRowClick: (entryId: string) => void;
}

const HISTORY_PAGE_SIZE = 20;

const getDirectionLabel = (direction: ReviewTrainingHistoryEntry["direction"]) =>
    direction === "jp_to_ru" ? "Слово → перевод" : "Перевод → слово";

const ReviewTrainingHistory = ({ entries, expandedEntryId, hasStorageError, onRowClick }: Props) => {
    const detailsId = useId();
    const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
    const sortedEntries = useMemo(() => [...entries].sort((a, b) => b.endedAt - a.endedAt), [entries]);

    return (
        <div className="quizlet-main-container quizlet-main-container--plain">
            <h2 className={`quizlet-results-title ${styles.title}`}>История ({entries.length})</h2>

            {hasStorageError && (
                <div className="alert alert-warning mb-3">
                    Не удалось полностью прочитать историю тренировок из браузера. Новые попытки будут сохраняться
                    заново.
                </div>
            )}

            {entries.length === 0 && <div className="text-muted">Завершённых тренировок пока нет.</div>}

            <div className={`quizlet-assignment-list ${assignedStyles.list} ${styles.list}`}>
                {sortedEntries.slice(0, visibleCount).map((entry, index) => {
                    const isExpanded = expandedEntryId === entry.id;
                    const entryDetailsId = `${detailsId}-${index}`;
                    const modeLabel = entry.mode === "drawing" ? "Нарисуй" : "Карточки";
                    const destinations = [
                        { status: "shaky", label: "Shaky", color: "#b98089", icon: "◔" },
                        { status: "passive", label: "Passive", color: "#aaa65c", icon: "◑" },
                        { status: "active", label: "Active", color: "#8faa90", icon: "◕" },
                    ] as const;
                    const outcomes = [
                        {
                            label: entry.mode === "drawing" ? "Верно с первого раза" : "Помню сразу",
                            count: entry.easyCount,
                            icon: "◕",
                            color: "#8faa90",
                        },
                        { label: "Частично", count: entry.partialCount, icon: "◑", color: "#aaa65c" },
                        { label: "Забыла", count: entry.forgotCount, icon: "◔", color: "#b98089" },
                        { label: "Не выполнено", count: entry.skippedWords, icon: "○", color: "#adb5bd" },
                    ];

                    return (
                        <div
                            key={entry.id}
                            className={`card quizlet-assignment-card ${styles.card}`}
                            role="button"
                            tabIndex={0}
                            aria-label={`${modeLabel}, попытка от ${new Date(entry.endedAt).toLocaleString("ru-RU")}`}
                            aria-expanded={isExpanded}
                            aria-controls={entryDetailsId}
                            onClick={() => onRowClick(entry.id)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                    event.preventDefault();
                                    onRowClick(entry.id);
                                }
                            }}
                        >
                            <div className="card-body quizlet-assignment-card__body">
                                <div className="quizlet-assignment-card__header">
                                    <div className="quizlet-assignment-card__main">
                                        <div className="quizlet-assignment-card__heading">
                                            <QuizletTag label={modeLabel} />
                                            {entry.mode !== "drawing" && (
                                                <QuizletTag label={getDirectionLabel(entry.direction)} />
                                            )}
                                            <span className="quizlet-assignment-pill">Слов: {entry.totalWords}</span>
                                        </div>
                                    </div>
                                    <i
                                        className={`bi ${isExpanded ? "bi-chevron-up" : "bi-chevron-down"} ${styles.chevron}`}
                                        aria-hidden="true"
                                    />
                                </div>

                                <AssignmentResultTags
                                    mistakes={entry.incorrectAnswers}
                                    durationSeconds={entry.elapsedSeconds}
                                    completedAt={new Date(entry.endedAt).toISOString()}
                                />

                                <div className={`review-status-card-breakdown ${styles.progress}`}>
                                    <div className="review-status-card-bar" aria-hidden="true">
                                        {outcomes.map((outcome) => (
                                            <span
                                                key={outcome.label}
                                                className="review-status-card-bar-segment"
                                                style={{ flexGrow: outcome.count, color: outcome.color }}
                                            />
                                        ))}
                                    </div>
                                    <div className={`review-status-card-stages ${styles.legend}`}>
                                        {outcomes.map((outcome) => (
                                            <span key={outcome.label} className={styles.outcome} title={outcome.label}>
                                                <span aria-hidden="true" style={{ color: outcome.color }}>
                                                    {outcome.icon}
                                                </span>
                                                <span>
                                                    {outcome.label}: {outcome.count}
                                                </span>
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className={`review-status-card-breakdown ${styles.progress}`}>
                                    <div className={styles.progressTitle}>Статусы после попытки</div>
                                    {entry.destinationCounts ? (
                                        <>
                                            <div className="review-status-card-bar" aria-hidden="true">
                                                {destinations.map(({ status, color }) => (
                                                    <span
                                                        key={status}
                                                        className="review-status-card-bar-segment"
                                                        style={{ flexGrow: entry.destinationCounts![status], color }}
                                                    />
                                                ))}
                                            </div>
                                            <div className={`review-status-card-stages ${styles.legend}`}>
                                                {destinations.map(({ status, label, color, icon }) => (
                                                    <span key={status} className={styles.outcome}>
                                                        <span aria-hidden="true" style={{ color }}>
                                                            {icon}
                                                        </span>
                                                        <span>
                                                            {label}: {entry.destinationCounts![status]}
                                                        </span>
                                                    </span>
                                                ))}
                                            </div>
                                        </>
                                    ) : (
                                        <div className="text-muted small">Данные о конечных статусах не сохранены.</div>
                                    )}
                                </div>

                                <div id={entryDetailsId} hidden={!isExpanded}>
                                    <div className={styles.details}>
                                        <div className={styles.detailTitle}>Повторенные темы</div>
                                        {entry.topicTitles.length === 0 ? (
                                            <div className="text-muted small">Темы не найдены.</div>
                                        ) : (
                                            <ul className={styles.topics}>
                                                {entry.topicTitles.map((topicTitle, topicIndex) => (
                                                    <li
                                                        key={`${topicIndex}_${topicTitle}`}
                                                        className="quizlet-assignment-pill"
                                                    >
                                                        {topicTitle}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                </div>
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
