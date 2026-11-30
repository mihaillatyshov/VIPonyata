import { useId, useMemo, useState } from "react";
import Dropdown from "react-bootstrap/Dropdown";
import { createPortal } from "react-dom";

import { TReviewCategory } from "models/TReview";

import {
    EMPTY_REVIEW_CATEGORIES,
    orderedReviewCategories,
    reviewCategoryLabel,
    toggleReviewWordCategory,
} from "./reviewCategories";

export default function ReviewCategoryPicker({
    categories = EMPTY_REVIEW_CATEGORIES,
    selected,
    onChange,
    disabled = false,
    onPendingChange,
}: {
    categories?: TReviewCategory[];
    selected: number[];
    onChange: (ids: number[]) => Promise<void>;
    disabled?: boolean;
    onPendingChange?: (pending: boolean) => void;
}) {
    const pickerId = useId();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const ordered = useMemo(() => orderedReviewCategories(categories), [categories]);
    const assigned = ordered.filter((item) => selected.includes(item.id));
    const labels = assigned.map((item) => reviewCategoryLabel(item, categories));
    const selectedGroups = ordered
        .filter((item) => item.parent_id === null)
        .map((folder) => ({
            folder,
            children: assigned.filter((item) => item.parent_id === folder.id),
        }))
        .filter(({ folder, children }) => selected.includes(folder.id) || children.length);
    const query = search.trim().toLocaleLowerCase();
    const matches = (title: string) => title.toLocaleLowerCase().includes(query);
    const folders = ordered.filter(
        (item) =>
            item.parent_id === null &&
            (matches(item.title) || ordered.some((child) => child.parent_id === item.id && matches(child.title))),
    );
    const change = async (ids: number[]) => {
        setBusy(true);
        onPendingChange?.(true);
        setError("");
        try {
            await onChange(ids);
        } catch (error) {
            setError("Не удалось сохранить категорию. Повторите выбор.");
            throw error;
        } finally {
            setBusy(false);
            onPendingChange?.(false);
        }
    };
    const toggleCategory = (id: number) => {
        void change(toggleReviewWordCategory(selected, id, categories)).catch(() => {});
    };
    const toggleFolder = (id: number) =>
        setExpanded((previous) => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    return (
        <Dropdown
            autoClose="outside"
            className="review-category-picker"
            show={open}
            onToggle={(show) => {
                if (busy) return;
                if (show) {
                    setSearch("");
                    setError("");
                }
                setOpen(show);
            }}
        >
            <Dropdown.Toggle
                id={pickerId}
                variant="link"
                className="review-category-toggle"
                disabled={disabled || busy}
                title={labels.join(", ") || "Без категории"}
                aria-label={`Категория: ${labels.join(", ") || "Без категории"}`}
            >
                <span className="review-category-selected-list">
                    {selectedGroups.length ? (
                        selectedGroups.map(({ folder, children }) => (
                            <span className="review-category-tag-group" key={folder.id}>
                                <span
                                    className="review-category-tag review-category-tag-folder"
                                    data-tone={folder.id % 6}
                                    title={
                                        selected.includes(folder.id) ? folder.title : `Папка подпапок: ${folder.title}`
                                    }
                                >
                                    {folder.title}
                                </span>
                                {children.map((child) => (
                                    <span className="review-category-tag review-category-tag-child" key={child.id}>
                                        {child.title}
                                    </span>
                                ))}
                            </span>
                        ))
                    ) : (
                        <span>Без категории</span>
                    )}
                </span>
            </Dropdown.Toggle>
            {open &&
                createPortal(
                    <Dropdown.Menu
                        className="review-category-menu review-word-category-menu"
                        data-bs-theme="light"
                        align="start"
                        popperConfig={{
                            strategy: "fixed",
                            modifiers: [
                                { name: "offset", options: { offset: [0, 6] } },
                                { name: "preventOverflow", options: { padding: 8 } },
                            ],
                        }}
                    >
                        <div className="review-word-category-search">
                            <i className="bi bi-search" aria-hidden="true" />
                            <input
                                type="search"
                                placeholder="Найти категорию"
                                aria-label="Найти категорию слова"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                        </div>
                        <div className="review-word-category-tree">
                            {folders.map((folder) => {
                                const children = ordered.filter((item) => item.parent_id === folder.id);
                                const isExpanded = expanded.has(folder.id);
                                const childSelections = children.filter((item) => selected.includes(item.id)).length;
                                const folderId = `${pickerId}-${folder.id}`;
                                return (
                                    <div key={folder.id} className="review-word-category-group">
                                        <div className="review-word-category-row">
                                            {children.length ? (
                                                <button
                                                    type="button"
                                                    className="review-word-category-expand"
                                                    aria-expanded={isExpanded}
                                                    aria-controls={`${folderId}-children`}
                                                    aria-label={`${isExpanded ? "Свернуть" : "Раскрыть"} ${folder.title}`}
                                                    onClick={() => toggleFolder(folder.id)}
                                                >
                                                    <i
                                                        className={`bi ${isExpanded ? "bi-chevron-down" : "bi-chevron-right"}`}
                                                        aria-hidden="true"
                                                    />
                                                </button>
                                            ) : (
                                                <span className="review-word-category-expand-placeholder" />
                                            )}
                                            <input
                                                id={folderId}
                                                type="checkbox"
                                                checked={selected.includes(folder.id) || childSelections > 0}
                                                disabled={disabled || busy}
                                                aria-label={folder.title}
                                                onChange={() => toggleCategory(folder.id)}
                                            />
                                            <i
                                                className="bi bi-folder2 review-word-category-folder-icon"
                                                aria-hidden="true"
                                            />
                                            {children.length ? (
                                                <button
                                                    type="button"
                                                    className="review-word-category-name"
                                                    aria-expanded={isExpanded}
                                                    aria-controls={`${folderId}-children`}
                                                    onClick={() => toggleFolder(folder.id)}
                                                    title={folder.title}
                                                >
                                                    {folder.title}
                                                </button>
                                            ) : (
                                                <label
                                                    className="review-word-category-name"
                                                    htmlFor={folderId}
                                                    title={folder.title}
                                                >
                                                    {folder.title}
                                                </label>
                                            )}
                                            {!!childSelections && (
                                                <small
                                                    className="review-word-category-count"
                                                    title={`Выбрано подпапок: ${childSelections}`}
                                                >
                                                    {childSelections}
                                                </small>
                                            )}
                                        </div>
                                        <div id={`${folderId}-children`} hidden={!isExpanded}>
                                            {children
                                                .filter((child) => matches(folder.title) || matches(child.title))
                                                .map((child) => (
                                                    <label
                                                        key={child.id}
                                                        className="review-word-category-child"
                                                        title={reviewCategoryLabel(child, categories)}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={selected.includes(child.id)}
                                                            disabled={disabled || busy}
                                                            onChange={() => toggleCategory(child.id)}
                                                        />
                                                        <span>{child.title}</span>
                                                    </label>
                                                ))}
                                        </div>
                                    </div>
                                );
                            })}
                            {!folders.length && (
                                <div className="review-word-category-empty">
                                    {query ? "Ничего не найдено" : "Пока нет папок"}
                                </div>
                            )}
                        </div>
                        {error && (
                            <div className="review-word-category-error" role="alert">
                                {error}
                            </div>
                        )}
                        {!!assigned.length && (
                            <div className="review-word-category-footer">
                                <button
                                    type="button"
                                    className="review-word-category-clear"
                                    disabled={disabled || busy}
                                    onClick={() => {
                                        void change([]).catch(() => {});
                                    }}
                                    title="Снять все категории"
                                >
                                    Сбросить
                                </button>
                            </div>
                        )}
                    </Dropdown.Menu>,
                    document.getElementById(pickerId)?.closest(".modal-content") ?? document.body,
                )}
        </Dropdown>
    );
}
