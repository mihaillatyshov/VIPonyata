import { MouseEvent } from "react";
import { Link } from "react-router-dom";

import { TReviewCatalog } from "api/review";
import { copyTableRowsAsTsv, useQuizletTableSelection } from "components/Quizlet/quizletTableClipboard";
import { TReviewWord } from "models/TReview";

import ReviewCategoryPicker from "./ReviewCategoryPicker";
import { REVIEW_ROUTE_PATHS } from "./reviewRoutes";
import { REVIEW_TOPIC_FIELDS } from "./reviewTopicColumns";
import ReviewWordFreezeButton from "./ReviewWordFreezeButton";

const LABELS = ["Источник", "Словосочетание", "Перевод", "Примечание", "Примеры"];

export default function ReviewCategoryResultsTable({
    catalog,
    words,
    onAssign,
    onOpenTopic,
}: {
    catalog: TReviewCatalog;
    words: TReviewWord[];
    onAssign: (wordId: number, ids: number[]) => Promise<void>;
    onOpenTopic: () => void;
}) {
    const {
        selection,
        selectRange: selectCells,
        clearSelection,
        handleCellMouseDown,
        handleCellMouseEnter,
        isCellSelected,
    } = useQuizletTableSelection(words.length, REVIEW_TOPIC_FIELDS.length);
    const topics = new Map(catalog.topics.map((topic) => [topic.id, topic]));
    const dictionaries = new Map(catalog.dictionaries.map((dictionary) => [dictionary.id, dictionary]));
    const rows = words.map((word) => ({
        source: word.source ?? "",
        word_jp: word.word_jp,
        ru: word.ru,
        note: word.note ?? "",
        examples: word.examples ?? "",
    }));
    const focusTable = (event: MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.currentTarget.closest("table")?.focus({ preventScroll: true });
    };
    const selectRange = (
        event: MouseEvent<HTMLElement>,
        startRow: number,
        startCol: number,
        endRow: number,
        endCol: number,
    ) => {
        if (event.button !== 0 || !words.length) return;
        focusTable(event);
        selectCells(startRow, startCol, endRow, endCol);
    };
    return (
        <>
            <div className="table-responsive quizlet-personal-topic-editor-table-wrap">
                <table
                    className="table table-sm align-middle mb-0 quizlet-personal-topic-editor-table review-category-results"
                    tabIndex={0}
                    aria-label="Слова по категориям, таблица с копированием в Excel"
                    onCopy={(event) => {
                        if (
                            (event.target as HTMLElement).closest(
                                "a, button, input, .review-category-picker, .review-word-category-menu",
                            )
                        )
                            return;
                        copyTableRowsAsTsv(event, rows, REVIEW_TOPIC_FIELDS, () => false, selection);
                    }}
                    onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
                            event.preventDefault();
                            selectCells(0, 0, words.length - 1, REVIEW_TOPIC_FIELDS.length - 1);
                        }
                        if (event.key === "Escape") {
                            event.stopPropagation();
                            clearSelection();
                        }
                    }}
                >
                    <thead>
                        <tr>
                            <th className="quizlet-dictionary-table-head review-category-cell">Категория</th>
                            {REVIEW_TOPIC_FIELDS.map((field, colIndex) => (
                                <th key={field} className="quizlet-dictionary-table-head">
                                    <button
                                        type="button"
                                        className="review-category-column-select"
                                        aria-label={`Выделить столбец ${LABELS[colIndex]}`}
                                        onMouseDown={(event) => event.preventDefault()}
                                        onClick={(event) => selectRange(event, 0, colIndex, words.length - 1, colIndex)}
                                    >
                                        {LABELS[colIndex]}
                                    </button>
                                </th>
                            ))}
                            <th className="quizlet-dictionary-table-head review-word-freeze-column">Заморозка</th>
                        </tr>
                    </thead>
                    <tbody>
                        {words.map((word, rowIndex) => {
                            const topic = topics.get(word.topic_id);
                            const dictionary = topic && dictionaries.get(topic.dictionary_id);
                            const origin = [dictionary?.title, topic?.title].filter(Boolean).join(" → ");
                            return (
                                <tr key={word.id}>
                                    <td className="review-category-cell">
                                        <ReviewCategoryPicker
                                            categories={catalog.categories}
                                            selected={word.category_ids ?? []}
                                            onChange={(ids) => onAssign(word.id, ids)}
                                        />
                                    </td>
                                    {REVIEW_TOPIC_FIELDS.map((field, colIndex) => (
                                        <td
                                            key={field}
                                            className={
                                                isCellSelected(rowIndex, colIndex)
                                                    ? "quizlet-table-cell-selected"
                                                    : undefined
                                            }
                                            onMouseDown={(event) => {
                                                if (event.button !== 0 || (event.target as HTMLElement).closest("a"))
                                                    return;
                                                focusTable(event);
                                                handleCellMouseDown(event, rowIndex, colIndex);
                                            }}
                                            onMouseEnter={() => handleCellMouseEnter(rowIndex, colIndex)}
                                        >
                                            {field === "word_jp" ? (
                                                <span className="review-category-result-word">
                                                    <span>{word.word_jp}</span>
                                                    <Link
                                                        className="review-category-topic-link"
                                                        to={REVIEW_ROUTE_PATHS.topic(word.topic_id)}
                                                        title={origin}
                                                        aria-label={`Открыть топик: ${origin}`}
                                                        onClick={onOpenTopic}
                                                    >
                                                        <i className="bi bi-book" aria-hidden="true" />
                                                    </Link>
                                                </span>
                                            ) : (
                                                rows[rowIndex][field]
                                            )}
                                        </td>
                                    ))}
                                    <td>
                                        <ReviewWordFreezeButton word={word} />
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </>
    );
}
