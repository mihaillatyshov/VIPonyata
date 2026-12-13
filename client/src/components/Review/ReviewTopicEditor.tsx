import { memo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Dropdown from "react-bootstrap/Dropdown";

import { TReviewWordFields } from "api/review";
import { parseClipboardTable, pasteClipboardCells } from "components/Quizlet/quizletClipboardTable";
import {
    copyTableRowsAsTsv,
    getTablePastePosition,
    useQuizletTableSelection,
} from "components/Quizlet/quizletTableClipboard";
import { TextareaAutosize } from "libs/TextareaAutosize";
import { TReviewCategory, TReviewWord } from "models/TReview";

import { EMPTY_REVIEW_CATEGORIES, reviewCategoryLabel } from "./reviewCategories";
import ReviewCategoryPicker from "./ReviewCategoryPicker";
import ReviewStatusPlant from "./ReviewStatusPlant";
import {
    getReviewTopicColumnsStorageKey,
    getVisibleReviewTopicFields,
    OPTIONAL_REVIEW_TOPIC_FIELDS,
    OptionalReviewTopicField,
    readReviewHiddenColumns,
    REVIEW_TOPIC_FIELDS,
} from "./reviewTopicColumns";
import { normalizeText } from "./reviewTraining";
import ReviewWordFreezeButton from "./ReviewWordFreezeButton";

interface EditorRow {
    categoryIds?: number[];
    key: string;
    id?: number;
    source: string;
    word_jp: string;
    ru: string;
    note: string;
    examples: string;
}

const ROW_FIELDS = REVIEW_TOPIC_FIELDS;
type RowField = (typeof ROW_FIELDS)[number];
const FIELD_LABELS: Record<RowField, string> = {
    source: "Источник",
    word_jp: "Словосочетание",
    ru: "Перевод",
    note: "Примечание",
    examples: "Примеры",
};

const CATEGORY_CLIPBOARD_TYPE = "application/x-viponyata-review-categories+json";
interface CategoryClipboard {
    kind: "categories" | "rows";
    categoryIds: number[][];
}

const readCategoryClipboard = (raw: string): CategoryClipboard | null => {
    try {
        const value = JSON.parse(raw);
        if (
            value?.version !== 1 ||
            (value.kind !== "categories" && value.kind !== "rows") ||
            !Array.isArray(value.categoryIds) ||
            value.categoryIds.length === 0 ||
            !value.categoryIds.every(
                (ids: unknown) => Array.isArray(ids) && ids.every((id) => Number.isSafeInteger(id) && id > 0),
            )
        )
            return null;
        return value;
    } catch {
        return null;
    }
};

let rowCounter = 0;
const makeKey = () => `review_row_${++rowCounter}`;
const makeEmptyRow = (): EditorRow => ({ key: makeKey(), source: "", word_jp: "", ru: "", note: "", examples: "" });

const wordsToRows = (words: TReviewWord[]): EditorRow[] =>
    words.map((word) => ({
        key: makeKey(),
        id: word.id,
        source: word.source ?? "",
        word_jp: word.word_jp,
        ru: word.ru,
        note: word.note ?? "",
        examples: word.examples ?? "",
    }));

const isRowEmpty = (row: EditorRow) =>
    normalizeText(row.source) === "" &&
    normalizeText(row.word_jp) === "" &&
    normalizeText(row.ru) === "" &&
    normalizeText(row.note) === "" &&
    normalizeText(row.examples) === "";

type RowFields = Omit<EditorRow, "key" | "id" | "categoryIds">;

const wordToFields = (word: TReviewWord): RowFields => ({
    source: word.source ?? "",
    word_jp: word.word_jp,
    ru: word.ru,
    note: word.note ?? "",
    examples: word.examples ?? "",
});

const rowToPayload = (row: EditorRow): TReviewWordFields => ({
    ...(row.id === undefined ? { category_ids: row.categoryIds ?? [] } : {}),
    source: normalizeText(row.source) || null,
    word_jp: normalizeText(row.word_jp),
    ru: normalizeText(row.ru),
    note: normalizeText(row.note) || null,
    examples: normalizeText(row.examples) || null,
});

interface EditorTableRowProps {
    onCategoryPendingChange: (pending: boolean) => void;
    categories: TReviewCategory[];
    changeCategories: (row: EditorRow, ids: number[]) => Promise<void>;
    row: EditorRow;
    rowIndex: number;
    showCategories: boolean;
    visibleFields: RowField[];
    selectedColumns: number;
    word: TReviewWord | undefined;
    isSaving: boolean;
    registerInput: (key: string, element: HTMLTextAreaElement | null) => void;
    updateCell: (rowKey: string, field: RowField, value: string) => void;
    removeRow: (row: EditorRow) => void;
}

// Preserve untouched rows so typing does not resize every textarea in the table.
const EditorTableRow = memo(function EditorTableRow({
    row,
    rowIndex,
    visibleFields,
    showCategories,
    selectedColumns,
    word,
    isSaving,
    registerInput,
    updateCell,
    removeRow,
    categories,
    changeCategories,
    onCategoryPendingChange,
}: EditorTableRowProps) {
    return (
        <tr>
            {showCategories && (
                <td
                    className="review-category-cell"
                    tabIndex={isSaving ? -1 : 0}
                    aria-label={`Категория, строка ${rowIndex + 1}`}
                    title="Ctrl+C — копировать папки и подпапки, Ctrl+V — вставить"
                >
                    <ReviewCategoryPicker
                        categories={categories}
                        selected={word?.category_ids ?? row.categoryIds ?? []}
                        disabled={isSaving}
                        onPendingChange={onCategoryPendingChange}
                        onChange={(ids) => changeCategories(row, ids)}
                    />
                </td>
            )}
            <td className="review-word-status-cell">
                <span
                    className={`review-word-status ${word?.status ?? "shaky"}`}
                    role="img"
                    aria-label={word?.status ?? "shaky"}
                    title={word?.status ?? "shaky"}
                >
                    <ReviewStatusPlant status={word?.status ?? "shaky"} />
                </span>
            </td>
            {visibleFields.map((field, colIndex) => (
                <td
                    key={field}
                    className={`p-0${(selectedColumns & (1 << colIndex)) !== 0 ? " quizlet-table-cell-selected" : ""}`}
                >
                    <TextareaAutosize
                        rows={1}
                        className="form-control form-control-sm border-0 rounded-0 shadow-none quizlet-personal-topic-editor-input"
                        style={{ background: "transparent" }}
                        aria-label={`${FIELD_LABELS[field]}, строка ${rowIndex + 1}`}
                        disabled={isSaving}
                        ref={(element) => registerInput(`${row.key}:${field}`, element)}
                        value={row[field]}
                        onChange={(event) => updateCell(row.key, field, event.target.value)}
                        placeholder={FIELD_LABELS[field]}
                    />
                </td>
            ))}
            <td className="text-center">
                {word !== undefined && <ReviewWordFreezeButton word={word} disabled={isSaving} />}
            </td>
            <td className="text-center p-0">
                <button
                    type="button"
                    className="btn btn-sm btn-link text-danger p-1 lh-1 quizlet-personal-topic-row-delete-btn"
                    onClick={() => removeRow(row)}
                    disabled={isSaving}
                    title="Удалить строку"
                    aria-label={`Удалить строку ${rowIndex + 1}`}
                >
                    <i className="bi bi-trash3" aria-hidden="true" />
                </button>
            </td>
        </tr>
    );
});

export interface ReviewWordsChanges {
    deletedIds: number[];
    created: TReviewWordFields[];
    updated: Array<TReviewWordFields & { id: number }>;
}

interface ReviewTopicEditorProps {
    serverHiddenColumns?: OptionalReviewTopicField[] | null;
    onSaveHiddenColumns?: (
        hidden: OptionalReviewTopicField[],
        onlyIfUnset?: boolean,
    ) => Promise<OptionalReviewTopicField[]>;
    categories?: TReviewCategory[];
    onCategoriesChange?: (wordId: number, ids: number[]) => Promise<void>;
    topicId: number;
    initialWords: TReviewWord[];
    /** Сохраняет изменения и возвращает актуальные слова топика — таблица перерисуется по ним. */
    onSave: (changes: ReviewWordsChanges) => Promise<TReviewWord[]>;
    headerAction?: ReactNode;
}

/** Таблица карточек топика. Состояние берётся из `initialWords` один раз — для другого топика нужен новый `key`. */
const ReviewTopicEditor = ({
    topicId,
    initialWords,
    onSave,
    headerAction,
    categories = EMPTY_REVIEW_CATEGORIES,
    onCategoriesChange,
    serverHiddenColumns,
    onSaveHiddenColumns,
}: ReviewTopicEditorProps) => {
    const columnsStorageKey = getReviewTopicColumnsStorageKey(topicId);
    const [legacyHiddenColumns] = useState<OptionalReviewTopicField[] | null>(() => {
        try {
            const raw = window.localStorage.getItem(columnsStorageKey);
            return raw === null ? null : readReviewHiddenColumns(raw);
        } catch {
            return null;
        }
    });
    const [hiddenFields, setHiddenFields] = useState<OptionalReviewTopicField[]>(
        () => serverHiddenColumns ?? legacyHiddenColumns ?? [],
    );
    const [areColumnsSaving, setAreColumnsSaving] = useState(false);
    const [columnsError, setColumnsError] = useState<string | null>(null);
    const columnSaveInFlight = useRef(false);
    const columnsMigrated = useRef(false);
    const persistColumns = useCallback(
        async (hidden: OptionalReviewTopicField[], previous: OptionalReviewTopicField[], onlyIfUnset = false) => {
            if (!onSaveHiddenColumns || columnSaveInFlight.current) return;
            columnSaveInFlight.current = true;
            setAreColumnsSaving(true);
            setColumnsError(null);
            try {
                setHiddenFields(await onSaveHiddenColumns(hidden, onlyIfUnset));
            } catch {
                setHiddenFields(previous);
                setColumnsError("Не удалось сохранить видимость колонок. Повторите изменение.");
            } finally {
                columnSaveInFlight.current = false;
                setAreColumnsSaving(false);
            }
        },
        [onSaveHiddenColumns],
    );
    useEffect(() => {
        if (serverHiddenColumns != null && !columnSaveInFlight.current) setHiddenFields(serverHiddenColumns);
    }, [serverHiddenColumns]);
    useEffect(() => {
        if (
            serverHiddenColumns == null &&
            legacyHiddenColumns !== null &&
            onSaveHiddenColumns &&
            !columnsMigrated.current
        ) {
            columnsMigrated.current = true;
            void persistColumns(legacyHiddenColumns, legacyHiddenColumns, true);
        }
    }, [serverHiddenColumns, legacyHiddenColumns, onSaveHiddenColumns, persistColumns]);
    const showCategories = !hiddenFields.includes("categories");
    const textColumnOffset = (showCategories ? 1 : 0) + 1;
    const visibleFields = useMemo(() => getVisibleReviewTopicFields(hiddenFields), [hiddenFields]);
    const [rows, setRows] = useState<EditorRow[]>(() =>
        initialWords.length > 0 ? wordsToRows(initialWords) : [makeEmptyRow()],
    );
    const [savedWords, setSavedWords] = useState<TReviewWord[]>(initialWords);
    const wordsById = useMemo(() => new Map(initialWords.map((word) => [word.id, word])), [initialWords]);
    const [deletedIds, setDeletedIds] = useState<number[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [categorySaves, setCategorySaves] = useState(0);
    const onCategoryPendingChange = useCallback((pending: boolean) => {
        setCategorySaves((count) => count + (pending ? 1 : -1));
    }, []);
    const changeCategories = useCallback(
        async (row: EditorRow, ids: number[]) => {
            if (row.id === undefined) {
                setRows((previous) =>
                    previous.map((item) => (item.key === row.key ? { ...item, categoryIds: ids } : item)),
                );
                return;
            }
            await onCategoriesChange?.(row.id, ids);
        },
        [onCategoriesChange],
    );
    const [saveError, setSaveError] = useState<string | null>(null);
    const inputRefs = useRef<Map<string, HTMLTextAreaElement | null>>(new Map());
    const pendingFocusRef = useRef<{ key: string; field: RowField } | null>(null);
    const { selection, clearSelection, handleCellMouseDown, handleCellMouseEnter, handleCellFocus, isCellSelected } =
        useQuizletTableSelection(rows.length, visibleFields.length);

    useEffect(() => {
        // A fresh device must not claim an empty server preference before the old device imports its choice.
        if (onSaveHiddenColumns && serverHiddenColumns == null && legacyHiddenColumns === null) return;
        try {
            window.localStorage.setItem(columnsStorageKey, JSON.stringify(hiddenFields));
        } catch {
            // Column toggles remain usable when browser storage is unavailable.
        }
    }, [columnsStorageKey, hiddenFields, onSaveHiddenColumns, serverHiddenColumns, legacyHiddenColumns]);

    const toggleColumn = (field: OptionalReviewTopicField) => {
        if (columnSaveInFlight.current) return;
        clearSelection();
        pendingFocusRef.current = null;
        const next = hiddenFields.includes(field)
            ? hiddenFields.filter((item) => item !== field)
            : [...hiddenFields, field];
        setHiddenFields(next);
        void persistColumns(next, hiddenFields);
    };

    const committedRows = useMemo(() => new Map(savedWords.map((word) => [word.id, wordToFields(word)])), [savedWords]);

    const isRowChanged = (row: EditorRow) => {
        const committed = row.id === undefined ? undefined : committedRows.get(row.id);
        return committed === undefined || ROW_FIELDS.some((field) => committed[field] !== row[field]);
    };

    useEffect(() => {
        if (pendingFocusRef.current === null) {
            return;
        }

        const input = inputRefs.current.get(`${pendingFocusRef.current.key}:${pendingFocusRef.current.field}`);
        if (!input) {
            return;
        }

        input.focus();
        pendingFocusRef.current = null;
    }, [rows]);

    const isDirty =
        deletedIds.length > 0 || rows.some((row) => (row.id !== undefined || !isRowEmpty(row)) && isRowChanged(row));

    const registerInput = useCallback((key: string, element: HTMLTextAreaElement | null) => {
        if (element) inputRefs.current.set(key, element);
        else inputRefs.current.delete(key);
    }, []);

    const updateCell = useCallback((rowKey: string, field: RowField, value: string) => {
        setRows((prev) => prev.map((row) => (row.key === rowKey ? { ...row, [field]: value } : row)));
    }, []);

    const addRow = (afterIndex = rows.length - 1) => {
        const row = makeEmptyRow();
        setRows((prev) => [...prev.slice(0, afterIndex + 1), row, ...prev.slice(afterIndex + 1)]);
        return row.key;
    };

    const getCellPosition = (target: EventTarget) => {
        if (!(target instanceof HTMLTextAreaElement)) return null;
        const cell = target.closest("td");
        const tableRow = cell?.parentElement as HTMLTableRowElement | null;
        // Text selection excludes category and status columns.
        const colIndex = (cell?.cellIndex ?? 0) - textColumnOffset;
        if (!cell || !tableRow || colIndex < 0 || colIndex >= visibleFields.length) return null;
        return { rowIndex: tableRow.sectionRowIndex, colIndex };
    };

    const handleCellKeyDown = (event: React.KeyboardEvent<HTMLTableElement>) => {
        const position = getCellPosition(event.target);
        if (!position) return;
        const { rowIndex, colIndex } = position;
        if (event.nativeEvent.isComposing || (event.key === "Enter" && event.shiftKey)) return;
        if (event.key !== "Enter" && event.key !== "Tab") return;
        if (event.key === "Enter") {
            event.preventDefault();
            clearSelection();
            pendingFocusRef.current = { key: addRow(rowIndex), field: visibleFields[0] };
            return;
        }
        let nextRow = rowIndex;
        let nextCol = colIndex;
        nextCol += event.shiftKey ? -1 : 1;
        if (nextCol >= visibleFields.length) {
            nextRow += 1;
            nextCol = 0;
        }
        if (nextCol < 0) {
            nextRow -= 1;
            nextCol = visibleFields.length - 1;
        }
        if (nextRow < 0) return;
        event.preventDefault();
        const key = nextRow >= rows.length ? addRow() : rows[nextRow].key;
        pendingFocusRef.current = { key, field: visibleFields[nextCol] };
        if (nextRow < rows.length) setRows((prev) => [...prev]);
    };

    const removeRow = useCallback((row: EditorRow) => {
        if (row.id !== undefined) {
            setDeletedIds((prev) => [...prev, row.id!]);
        }

        setRows((prev) => {
            const nextRows = prev.filter((item) => item.key !== row.key);
            return nextRows.length > 0 ? nextRows : [makeEmptyRow()];
        });
    }, []);

    const getRowCategoryIds = (row: EditorRow) =>
        (row.id === undefined ? undefined : wordsById.get(row.id)?.category_ids) ?? row.categoryIds ?? [];

    const handleCopy = (event: React.ClipboardEvent<HTMLTableElement>) => {
        if ((event.target as HTMLElement).closest?.(".review-word-category-menu")) return;
        const position = getTablePastePosition(event, null);
        let copiedRows: EditorRow[];
        let kind: CategoryClipboard["kind"];
        if (showCategories && position?.colIndex === 0) {
            const row = rows[position.rowIndex];
            if (!row) return;
            copiedRows = [row];
            kind = "categories";
            const ids = getRowCategoryIds(row);
            const labels = categories.filter((category) => ids.includes(category.id));
            event.preventDefault();
            event.clipboardData.setData(
                "text/plain",
                labels.map((category) => reviewCategoryLabel(category, categories)).join(", ") || "Без категории",
            );
        } else {
            copyTableRowsAsTsv(event, rows, visibleFields, isRowEmpty, selection);
            if (!event.defaultPrevented) return;
            if (
                selection &&
                (Math.min(selection.start.colIndex, selection.end.colIndex) !== 0 ||
                    Math.max(selection.start.colIndex, selection.end.colIndex) !== visibleFields.length - 1)
            )
                return;
            kind = "rows";
            copiedRows = selection
                ? rows.slice(
                      Math.min(selection.start.rowIndex, selection.end.rowIndex),
                      Math.max(selection.start.rowIndex, selection.end.rowIndex) + 1,
                  )
                : rows.filter((row) => !isRowEmpty(row));
        }
        event.clipboardData.setData(
            CATEGORY_CLIPBOARD_TYPE,
            JSON.stringify({ version: 1, kind, categoryIds: copiedRows.map(getRowCategoryIds) }),
        );
    };

    const pasteCategories = async (baseRows: EditorRow[], categoryIds: number[][], startRow: number) => {
        const next = [...baseRows];
        const changes: Array<{ row: EditorRow; ids: number[] }> = [];
        const availableIds = new Set(categories.map((category) => category.id));
        categoryIds.forEach((copiedIds, offset) => {
            const index = startRow + offset;
            while (next.length <= index) next.push(makeEmptyRow());
            const row = next[index];
            const ids = copiedIds.filter((id) => availableIds.has(id));
            if (row.id === undefined) next[index] = { ...row, categoryIds: ids };
            else changes.push({ row, ids });
        });
        setRows(next);
        setSaveError(null);
        if (!changes.length) return;
        onCategoryPendingChange(true);
        try {
            const results = await Promise.allSettled(changes.map(({ row, ids }) => changeCategories(row, ids)));
            if (results.some((result) => result.status === "rejected")) {
                setSaveError("Не удалось вставить категории. Повторите вставку.");
            }
        } finally {
            onCategoryPendingChange(false);
        }
    };

    const handlePaste = async (event: React.ClipboardEvent<HTMLTableElement>) => {
        if ((event.target as HTMLElement).closest?.(".review-word-category-menu")) return;
        if (isSaving || categorySaves > 0) {
            event.preventDefault();
            return;
        }
        const copied = readCategoryClipboard(event.clipboardData.getData(CATEGORY_CLIPBOARD_TYPE));
        const domStart = getTablePastePosition(event, null);
        if (copied?.kind === "categories") {
            const start = domStart ?? getTablePastePosition(event, selection);
            if (!start) return;
            event.preventDefault();
            await pasteCategories(rows, copied.categoryIds, start.rowIndex);
            return;
        }
        if (domStart && domStart.colIndex < textColumnOffset) return;
        const text = event.clipboardData.getData("text");

        if (!text.includes("\t") && !text.includes("\n") && !text.includes("\r")) {
            return;
        }

        event.preventDefault();

        const cells = parseClipboardTable(text, true);
        if (cells.length === 0) return;
        const start = domStart
            ? { ...domStart, colIndex: domStart.colIndex - textColumnOffset }
            : (getTablePastePosition(event, selection) ?? { rowIndex: rows.length, colIndex: 0 });
        if (start.colIndex < 0 || start.colIndex >= visibleFields.length) return;
        if (copied?.kind === "rows" && start.colIndex === 0 && copied.categoryIds.length === cells.length) {
            const next = pasteClipboardCells(rows, visibleFields, cells, start, makeEmptyRow);
            pendingFocusRef.current = { key: next[start.rowIndex].key, field: visibleFields[start.colIndex] };
            await pasteCategories(next, copied.categoryIds, start.rowIndex);
            return;
        }
        setRows((prev) => {
            const next = pasteClipboardCells(prev, visibleFields, cells, start, makeEmptyRow);
            pendingFocusRef.current = { key: next[start.rowIndex].key, field: visibleFields[start.colIndex] };
            return next;
        });
    };

    const handleSave = async () => {
        const nonEmptyRows = rows.filter((row) => row.id !== undefined || !isRowEmpty(row));
        const changes: ReviewWordsChanges = {
            deletedIds,
            created: nonEmptyRows.filter((row) => row.id === undefined).map(rowToPayload),
            updated: nonEmptyRows
                .filter((row) => row.id !== undefined && isRowChanged(row))
                .map((row) => ({ id: row.id!, ...rowToPayload(row) })),
        };

        setIsSaving(true);
        setSaveError(null);

        try {
            const freshWords = await onSave(changes);
            setSavedWords(freshWords);
            setRows(freshWords.length > 0 ? wordsToRows(freshWords) : [makeEmptyRow()]);
            setDeletedIds([]);
        } catch {
            setSaveError("Не удалось сохранить слова");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="quizlet-personal-topic-editor review-topic-editor" aria-busy={isSaving}>
            <div className="review-topic-toolbar">
                <Dropdown autoClose="outside">
                    <Dropdown.Toggle variant="link" className="btn quizlet-words-add-btn review-topic-columns-toggle">
                        <i className="bi bi-layout-three-columns" aria-hidden="true" />
                        Колонки
                    </Dropdown.Toggle>
                    <Dropdown.Menu align="end" className="review-topic-columns-menu">
                        <label className="review-topic-column-option">
                            <input
                                type="checkbox"
                                className="form-check-input mt-0"
                                checked={showCategories}
                                disabled={areColumnsSaving}
                                onChange={() => toggleColumn("categories")}
                            />
                            <span>Категории</span>
                        </label>
                        {ROW_FIELDS.map((field) => {
                            const optional = OPTIONAL_REVIEW_TOPIC_FIELDS.find((item) => item === field);
                            return (
                                <label key={field} className="review-topic-column-option">
                                    <input
                                        type="checkbox"
                                        className="form-check-input mt-0"
                                        checked={!optional || !hiddenFields.includes(optional)}
                                        disabled={!optional || areColumnsSaving}
                                        onChange={() => {
                                            if (optional) toggleColumn(optional);
                                        }}
                                    />
                                    <span>{FIELD_LABELS[field]}</span>
                                    {!optional && (
                                        <i
                                            className="bi bi-lock text-muted"
                                            title="Обязательная колонка"
                                            aria-label="Обязательная колонка"
                                        />
                                    )}
                                </label>
                            );
                        })}
                    </Dropdown.Menu>
                </Dropdown>
            </div>
            {columnsError && (
                <div className="alert alert-warning" role="alert">
                    {columnsError}
                </div>
            )}
            <div className="table-responsive quizlet-personal-topic-editor-table-wrap">
                <table
                    className="table table-sm align-middle mb-0 quizlet-personal-topic-editor-table review-topic-table"
                    style={{ minWidth: (showCategories ? 160 : 0) + 88 + visibleFields.length * 140 + 100 + 56 }}
                    onKeyDown={handleCellKeyDown}
                    onMouseDown={(event) => {
                        const position = getCellPosition(event.target);
                        if (position) handleCellMouseDown(event, position.rowIndex, position.colIndex);
                    }}
                    onMouseOver={(event) => {
                        const position = getCellPosition(event.target);
                        if (position) handleCellMouseEnter(position.rowIndex, position.colIndex);
                    }}
                    onFocus={(event) => {
                        const position = getCellPosition(event.target);
                        if (position) handleCellFocus(position.rowIndex, position.colIndex);
                        else if ((event.target as HTMLElement).closest?.("td.review-category-cell")) clearSelection();
                    }}
                    onPaste={handlePaste}
                    onCopy={handleCopy}
                >
                    <thead>
                        <tr className="table-light">
                            {showCategories && (
                                <th scope="col" className="quizlet-dictionary-table-head review-category-cell">
                                    Категория
                                </th>
                            )}
                            <th scope="col" className="quizlet-dictionary-table-head review-word-status-cell">
                                Статус
                            </th>
                            {visibleFields.map((field) => (
                                <th key={field} className="quizlet-dictionary-table-head">
                                    {FIELD_LABELS[field]}
                                </th>
                            ))}
                            <th scope="col" className="quizlet-dictionary-table-head review-word-freeze-column">
                                Заморозка
                            </th>
                            <th style={{ width: "56px" }}>{headerAction}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, rowIndex) => (
                            <EditorTableRow
                                key={row.key}
                                row={row}
                                categories={categories}
                                changeCategories={changeCategories}
                                onCategoryPendingChange={onCategoryPendingChange}
                                rowIndex={rowIndex}
                                showCategories={showCategories}
                                visibleFields={visibleFields}
                                selectedColumns={visibleFields.reduce(
                                    (mask, _, colIndex) =>
                                        isCellSelected(rowIndex, colIndex) ? mask | (1 << colIndex) : mask,
                                    0,
                                )}
                                word={row.id === undefined ? undefined : wordsById.get(row.id)}
                                isSaving={isSaving || categorySaves > 0}
                                registerInput={registerInput}
                                updateCell={updateCell}
                                removeRow={removeRow}
                            />
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="quizlet-words-editor-footer">
                <button
                    type="button"
                    className="btn quizlet-words-add-btn"
                    disabled={isSaving}
                    onClick={() => {
                        pendingFocusRef.current = { key: addRow(), field: visibleFields[0] };
                    }}
                >
                    <i className="bi bi-plus-lg" aria-hidden="true" /> Добавить строку
                </button>
                <div className="d-flex align-items-center gap-2">
                    {saveError && (
                        <span className="text-danger small" role="alert">
                            {saveError}
                        </span>
                    )}
                    <button
                        type="button"
                        className="btn quizlet-words-save-btn"
                        onClick={handleSave}
                        disabled={isSaving || categorySaves > 0 || !isDirty}
                    >
                        <i className={`bi ${isSaving ? "bi-hourglass-split" : "bi-check2"}`} aria-hidden="true" />
                        {isSaving ? "Сохранение..." : "Сохранить"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ReviewTopicEditor;
