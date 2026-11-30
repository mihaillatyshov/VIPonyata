import { ReactNode, useId, useMemo, useState } from "react";
import Dropdown from "react-bootstrap/Dropdown";
import Modal from "react-bootstrap/Modal";
import { createPortal } from "react-dom";

import { TReviewCatalog } from "api/review";

import {
    EMPTY_REVIEW_CATEGORIES,
    filterReviewWordsByCategories,
    orderedReviewCategories,
    reviewCategoryLabel,
    toggleReviewCategoryFilter,
    UNCATEGORIZED,
} from "./reviewCategories";
import ReviewCategoryManager from "./ReviewCategoryManager";
import ReviewCategoryResultsTable from "./ReviewCategoryResultsTable";
import useReviewCategoryAssignment from "./useReviewCategoryAssignment";

function CategoryFilter({
    catalog,
    selected,
    onApply,
    allowManage = true,
}: {
    catalog: TReviewCatalog;
    selected: number[];
    onApply: (ids: number[]) => void;
    allowManage?: boolean;
}) {
    const filterId = useId();
    const categories = catalog.categories ?? EMPTY_REVIEW_CATEGORIES;
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(selected);
    const [search, setSearch] = useState("");
    const [manage, setManage] = useState(false);
    const [expandedFolders, setExpandedFolders] = useState<Set<number>>(() => new Set());
    const validDraft = draft.filter((id) => id === UNCATEGORIZED || categories.some((item) => item.id === id));
    const ordered = orderedReviewCategories(categories);
    const query = search.trim().toLocaleLowerCase();
    const matches = (title: string) => title.toLocaleLowerCase().includes(query);
    const counts = useMemo(
        () =>
            new Map(
                [UNCATEGORIZED, ...categories.map((item) => item.id)].map((id) => [
                    id,
                    filterReviewWordsByCategories(catalog.words, categories, [id]).length,
                ]),
            ),
        [catalog.words, categories],
    );
    const count = filterReviewWordsByCategories(catalog.words, categories, validDraft).length;
    const remainder = count % 100;
    const noun =
        remainder >= 11 && remainder <= 14
            ? "слов"
            : count % 10 === 1
              ? "слово"
              : count % 10 >= 2 && count % 10 <= 4
                ? "слова"
                : "слов";
    const toggle = (id: number) => setDraft(toggleReviewCategoryFilter(validDraft, id, categories));
    const folders = ordered.filter(
        (item) =>
            item.parent_id === null &&
            (matches(item.title) || ordered.some((child) => child.parent_id === item.id && matches(child.title))),
    );
    return (
        <>
            <Dropdown
                className="review-category-filter"
                autoClose="outside"
                show={open}
                onToggle={(show) => {
                    if (show) {
                        setDraft(selected);
                        setSearch("");
                    }
                    setOpen(show);
                }}
            >
                <Dropdown.Toggle id={filterId} className="review-category-filter-toggle" variant="link">
                    <i className="bi bi-funnel" aria-hidden="true" />
                    <span>Категории</span>
                    {!!selected.length && <span className="review-category-filter-badge">{selected.length}</span>}
                    <i className="bi bi-chevron-down" aria-hidden="true" />
                </Dropdown.Toggle>
                {open &&
                    createPortal(
                        <Dropdown.Menu
                            align="end"
                            className="review-category-filter-menu"
                            data-bs-theme="light"
                            popperConfig={{
                                strategy: "fixed",
                                modifiers: [
                                    { name: "offset", options: { offset: [0, 6] } },
                                    { name: "preventOverflow", options: { padding: 8 } },
                                ],
                            }}
                        >
                            <div className="review-category-filter-heading">
                                <h3>Категории</h3>
                                {allowManage && (
                                    <button
                                        type="button"
                                        className="review-category-filter-settings"
                                        title="Управление папками"
                                        aria-label="Управление папками"
                                        aria-haspopup="dialog"
                                        onClick={() => {
                                            setOpen(false);
                                            setManage(true);
                                        }}
                                    >
                                        <i className="bi bi-gear" aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                            <>
                                <div className="review-category-filter-search">
                                    <i className="bi bi-search" aria-hidden="true" />
                                    <input
                                        type="search"
                                        placeholder="Найти категорию"
                                        aria-label="Найти категорию"
                                        value={search}
                                        onChange={(event) => setSearch(event.target.value)}
                                    />
                                </div>
                                <ul className="review-category-filter-tree" aria-label="Папки и подпапки">
                                    {folders.map((folder) => {
                                        const children = ordered.filter((item) => item.parent_id === folder.id);
                                        const checked = validDraft.includes(folder.id);
                                        const partial =
                                            !checked && children.some((item) => validDraft.includes(item.id));
                                        const expanded = expandedFolders.has(folder.id);
                                        return (
                                            <li key={folder.id}>
                                                <div className="review-category-filter-folder">
                                                    <input
                                                        id={`${filterId}-${folder.id}`}
                                                        aria-label={folder.title}
                                                        type="checkbox"
                                                        checked={checked}
                                                        aria-checked={partial ? "mixed" : checked}
                                                        ref={(element) => {
                                                            if (element) element.indeterminate = partial;
                                                        }}
                                                        onChange={() => toggle(folder.id)}
                                                    />
                                                    {children.length ? (
                                                        <button
                                                            type="button"
                                                            className="review-category-folder-expand"
                                                            aria-expanded={expanded}
                                                            aria-controls={`${filterId}-children-${folder.id}`}
                                                            onClick={() =>
                                                                setExpandedFolders((previous) => {
                                                                    const next = new Set(previous);
                                                                    if (next.has(folder.id)) next.delete(folder.id);
                                                                    else next.add(folder.id);
                                                                    return next;
                                                                })
                                                            }
                                                        >
                                                            <i className="bi bi-folder2" aria-hidden="true" />
                                                            <span>{folder.title}</span>
                                                            <i
                                                                className={`bi ${expanded ? "bi-chevron-down" : "bi-chevron-right"} review-category-folder-chevron`}
                                                                aria-hidden="true"
                                                            />
                                                        </button>
                                                    ) : (
                                                        <label
                                                            className="review-category-folder-label"
                                                            htmlFor={`${filterId}-${folder.id}`}
                                                        >
                                                            <i className="bi bi-folder2" aria-hidden="true" />
                                                            <span>{folder.title}</span>
                                                        </label>
                                                    )}
                                                    <small>{counts.get(folder.id) ?? 0}</small>
                                                </div>
                                                {!!children.length && (
                                                    <ul id={`${filterId}-children-${folder.id}`} hidden={!expanded}>
                                                        {children
                                                            .filter(
                                                                (child) =>
                                                                    matches(folder.title) || matches(child.title),
                                                            )
                                                            .map((child) => (
                                                                <li key={child.id}>
                                                                    <label className="review-category-filter-child">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={
                                                                                checked || validDraft.includes(child.id)
                                                                            }
                                                                            onChange={() => toggle(child.id)}
                                                                        />
                                                                        <span>{child.title}</span>
                                                                    </label>
                                                                </li>
                                                            ))}
                                                    </ul>
                                                )}
                                            </li>
                                        );
                                    })}
                                    {matches("Без категории") && (
                                        <li>
                                            <label className="review-category-filter-folder">
                                                <input
                                                    type="checkbox"
                                                    checked={validDraft.includes(UNCATEGORIZED)}
                                                    onChange={() => toggle(UNCATEGORIZED)}
                                                />
                                                <i className="bi bi-folder2" aria-hidden="true" />
                                                <span>Без категории</span>
                                                <small>{counts.get(UNCATEGORIZED) ?? 0}</small>
                                            </label>
                                        </li>
                                    )}
                                    {!folders.length && !matches("Без категории") && (
                                        <li className="review-category-filter-empty">Категории не найдены</li>
                                    )}
                                </ul>
                                <div className="review-category-filter-footer">
                                    <button
                                        type="button"
                                        className="review-category-filter-apply"
                                        onClick={() => {
                                            onApply(validDraft);
                                            setOpen(false);
                                        }}
                                    >
                                        Показать {count} {noun}
                                    </button>
                                </div>
                            </>
                        </Dropdown.Menu>,
                        document.getElementById(filterId)?.closest(".modal-content") ?? document.body,
                    )}
            </Dropdown>
            <ReviewCategoryManager
                categories={categories}
                show={manage}
                onClose={() => {
                    setManage(false);
                    setOpen(true);
                }}
            />
        </>
    );
}

export default function ReviewCategoryBrowser({
    catalog,
    children,
}: {
    catalog: TReviewCatalog;
    children: (controls: ReactNode, results: ReactNode) => ReactNode;
}) {
    const categories = catalog.categories ?? EMPTY_REVIEW_CATEGORIES;
    const [selection, setSelection] = useState<number[]>([]);
    const [showResults, setShowResults] = useState(false);
    const selected = selection.filter((id) => id === UNCATEGORIZED || categories.some((item) => item.id === id));
    const words = filterReviewWordsByCategories(catalog.words, categories, selected);
    const assign = useReviewCategoryAssignment();
    const closeResults = () => {
        setShowResults(false);
        setSelection([]);
    };
    const toggle = (id: number) =>
        setSelection(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
    const results = (
        <Modal
            show={showResults}
            onHide={closeResults}
            centered
            scrollable
            dialogClassName="review-category-results-dialog"
            className="review-category-results-modal"
            aria-labelledby="review-category-results-title"
        >
            <Modal.Header closeButton>
                <Modal.Title id="review-category-results-title">
                    <i className="bi bi-book" aria-hidden="true" /> Слова по категориям
                    <small>Из всех словарей · {words.length}</small>
                </Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <div className="review-category-results-toolbar">
                    <CategoryFilter catalog={catalog} selected={selected} onApply={setSelection} allowManage={false} />
                </div>
                {!!selected.length && (
                    <div className="review-category-chips">
                        {selected.map((id) => (
                            <button
                                key={id}
                                type="button"
                                className="btn btn-sm btn-light"
                                onClick={() => toggle(id)}
                                aria-label={`Убрать фильтр ${id === UNCATEGORIZED ? "Без категории" : reviewCategoryLabel(categories.find((item) => item.id === id)!, categories)}`}
                            >
                                {id === UNCATEGORIZED
                                    ? "Без категории"
                                    : reviewCategoryLabel(categories.find((item) => item.id === id)!, categories)}{" "}
                                ×
                            </button>
                        ))}
                    </div>
                )}
                <div className="mt-3 quizlet-personal-topic-editor">
                    {words.length ? (
                        <ReviewCategoryResultsTable
                            key={words.map((word) => word.id).join(",")}
                            catalog={catalog}
                            words={words}
                            onAssign={assign}
                            onOpenTopic={closeResults}
                        />
                    ) : (
                        <p className="text-muted">Нет слов в выбранных категориях.</p>
                    )}
                </div>
            </Modal.Body>
        </Modal>
    );
    return (
        <>
            {children(
                <CategoryFilter
                    catalog={catalog}
                    selected={selected}
                    onApply={(ids) => {
                        setSelection(ids);
                        setShowResults(true);
                    }}
                />,
                results,
            )}
        </>
    );
}
