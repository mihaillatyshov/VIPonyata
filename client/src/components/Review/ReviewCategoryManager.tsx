import { ReactNode, useState } from "react";
import Modal from "react-bootstrap/Modal";

import {
    createReviewCategory,
    deleteReviewCategory,
    reviewKeys,
    TReviewCatalog,
    updateReviewCategory,
} from "api/review";
import { TReviewCategory } from "models/TReview";

import {
    closestCenter,
    DndContext,
    DragEndEvent,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";

import { orderedReviewCategories, reviewCategoryLabel } from "./reviewCategories";

function SortableCategory({
    item,
    disabled,
    children,
}: {
    item: TReviewCategory;
    disabled: boolean;
    children: (handle: ReactNode) => ReactNode;
}) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id: item.id,
        disabled,
    });
    return (
        <div
            ref={setNodeRef}
            className={`review-folder-sortable${isDragging ? " is-dragging" : ""}`}
            style={{ transform: CSS.Transform.toString(transform), transition }}
        >
            {children(
                <button
                    ref={setActivatorNodeRef}
                    type="button"
                    className="review-folder-drag-handle"
                    {...attributes}
                    {...listeners}
                    disabled={disabled}
                    title="Перетащить для изменения порядка"
                    aria-label={`Переместить ${item.title}`}
                >
                    <i className="bi bi-grip-vertical" aria-hidden="true" />
                </button>,
            )}
        </div>
    );
}

function CategorySortGroup({
    items,
    disabled,
    onReorder,
    children,
}: {
    items: TReviewCategory[];
    disabled: boolean;
    onReorder: (items: TReviewCategory[]) => Promise<void>;
    children: (item: TReviewCategory, handle: ReactNode) => ReactNode;
}) {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const drop = async ({ active, over }: DragEndEvent) => {
        if (disabled || !over || active.id === over.id) return;
        const from = items.findIndex((item) => item.id === active.id);
        const to = items.findIndex((item) => item.id === over.id);
        if (from < 0 || to < 0) return;
        await onReorder(arrayMove(items, from, to));
    };
    return (
        <div className="review-folder-sort-group">
            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                onDragEnd={drop}
                accessibility={{
                    screenReaderInstructions: {
                        draggable:
                            "Нажмите пробел, чтобы начать перемещение. Стрелками выберите новое место, пробелом сохраните, Escape отмените.",
                    },
                }}
            >
                <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                    {items.map((item) => (
                        <SortableCategory key={item.id} item={item} disabled={disabled}>
                            {(handle) => children(item, handle)}
                        </SortableCategory>
                    ))}
                </SortableContext>
            </DndContext>
        </div>
    );
}

export default function ReviewCategoryManager({
    categories,
    show,
    onClose,
}: {
    categories: TReviewCategory[];
    show: boolean;
    onClose: () => void;
}) {
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);

    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<number | null>(null);
    const [title, setTitle] = useState("");
    const [deleting, setDeleting] = useState<number | null>(null);
    const [creating, setCreating] = useState<{ parent: number | null; key: number } | null>(null);
    const [newCategoryTitle, setNewCategoryTitle] = useState("");
    const [pendingOrder, setPendingOrder] = useState<TReviewCategory[] | null>(null);
    const [expandedFolders, setExpandedFolders] = useState<Set<number>>(() => new Set());
    const pending = busy;
    const dragDisabled = pending || editing !== null || deleting !== null || creating !== null || !!search.trim();
    const ordered = orderedReviewCategories(pendingOrder ?? categories);
    const query = search.trim().toLocaleLowerCase();
    const visible = ordered.filter((item) => {
        if (!query || reviewCategoryLabel(item, categories).toLocaleLowerCase().includes(query)) return true;
        return (
            item.parent_id === null &&
            ordered.some((child) => child.parent_id === item.id && child.title.toLocaleLowerCase().includes(query))
        );
    });
    const perform = async (action: () => Promise<unknown>) => {
        setBusy(true);
        setError("");
        try {
            await action();
        } catch {
            setError("Не удалось сохранить изменения. Попробуйте ещё раз.");
        } finally {
            try {
                await queryClient.invalidateQueries({ queryKey: reviewKeys.catalog() });
            } catch {
                setError("Не удалось обновить категории. Попробуйте ещё раз.");
            }
            setBusy(false);
        }
    };
    const reorder = async (siblings: TReviewCategory[]) => {
        const sorts = new Map(siblings.map((item, index) => [item.id, (index + 1) * 10]));
        setPendingOrder(categories.map((item) => (sorts.has(item.id) ? { ...item, sort: sorts.get(item.id)! } : item)));
        try {
            await perform(async () => {
                const results = await Promise.allSettled(
                    siblings
                        .filter((item) => item.sort !== sorts.get(item.id))
                        .map((item) => updateReviewCategory(item, item.title, sorts.get(item.id)!)),
                );
                if (results.some((result) => result.status === "rejected")) throw new Error("Reorder failed");
            });
        } finally {
            setPendingOrder(null);
        }
    };
    const create = (parent: number | null) => {
        setCreating({ parent, key: Date.now() });
        setNewCategoryTitle("");
        setSearch("");
        setError("");
        setEditing(null);
        setDeleting(null);
        if (parent !== null)
            setExpandedFolders((previous) => {
                const next = new Set(previous);
                next.add(parent);
                return next;
            });
    };
    const renderNewCategory = (parentId: number | null) =>
        creating?.parent === parentId && (
            <div
                key={creating.key}
                className={`review-folder-manager-item review-folder-new-category${parentId !== null ? " is-child" : ""}`}
            >
                <div className="review-folder-manager-row">
                    <span className="review-folder-drag-placeholder" aria-hidden="true" />
                    {parentId === null && <span className="review-folder-collapse-placeholder" aria-hidden="true" />}
                    <i
                        className={`bi ${parentId === null ? "bi-folder2" : "bi-folder"} review-folder-row-icon`}
                        aria-hidden="true"
                    />
                    <form
                        className="review-folder-rename-form"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (!newCategoryTitle.trim() || pending) return;
                            void perform(async () => {
                                const sort =
                                    parentId === null
                                        ? Math.min(
                                              10,
                                              ...categories
                                                  .filter((item) => item.parent_id === null)
                                                  .map((item) => item.sort),
                                          ) - 10
                                        : undefined;
                                const { category } = await createReviewCategory(
                                    newCategoryTitle.trim(),
                                    parentId,
                                    sort,
                                );
                                queryClient.setQueryData<TReviewCatalog>(
                                    reviewKeys.catalog(),
                                    (old) =>
                                        old && {
                                            ...old,
                                            categories: [...(old.categories ?? []), category],
                                        },
                                );
                                setCreating(null);
                                setNewCategoryTitle("");
                            });
                        }}
                    >
                        <input
                            autoFocus
                            className="form-control form-control-sm"
                            aria-label={parentId === null ? "Название новой папки" : "Название новой подпапки"}
                            placeholder={parentId === null ? "Название папки" : "Название подпапки"}
                            maxLength={128}
                            required
                            disabled={pending}
                            value={newCategoryTitle}
                            onChange={(event) => setNewCategoryTitle(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Escape") {
                                    event.stopPropagation();
                                    setCreating(null);
                                }
                            }}
                        />
                        <button
                            type="submit"
                            className="review-folder-icon-button is-accent"
                            title={parentId === null ? "Создать папку" : "Создать подпапку"}
                            aria-label={parentId === null ? "Создать папку" : "Создать подпапку"}
                            disabled={pending || !newCategoryTitle.trim()}
                        >
                            <i className="bi bi-check-lg" aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            className="review-folder-icon-button"
                            title="Отменить"
                            aria-label={parentId === null ? "Отменить создание папки" : "Отменить создание подпапки"}
                            disabled={pending}
                            onClick={() => setCreating(null)}
                        >
                            <i className="bi bi-x" aria-hidden="true" />
                        </button>
                    </form>
                </div>
            </div>
        );
    const renderRow = (item: TReviewCategory, dragHandle: ReactNode) => {
        const isEditing = editing === item.id;
        const hasChildren = categories.some((child) => child.parent_id === item.id);
        const expanded = expandedFolders.has(item.id);
        const expansionDisabled = pending || editing !== null || deleting !== null || creating?.parent === item.id;
        const toggleExpanded = () =>
            setExpandedFolders((previous) => {
                const next = new Set(previous);
                if (next.has(item.id)) next.delete(item.id);
                else next.add(item.id);
                return next;
            });
        return (
            <div key={item.id} className={`review-folder-manager-item${item.parent_id !== null ? " is-child" : ""}`}>
                <div className="review-folder-manager-row">
                    {dragHandle}
                    {item.parent_id === null &&
                        (hasChildren ? (
                            <button
                                type="button"
                                className={`review-folder-collapse-button${expanded ? "" : " is-collapsed"}`}
                                aria-label={`${expanded ? "Свернуть" : "Раскрыть"} подпапки ${item.title}`}
                                title={expanded ? "Свернуть подпапки" : "Раскрыть подпапки"}
                                aria-expanded={expanded}
                                aria-controls={`review-folder-children-${item.id}`}
                                disabled={expansionDisabled}
                                onClick={toggleExpanded}
                            >
                                <i className="bi bi-chevron-down" aria-hidden="true" />
                            </button>
                        ) : (
                            <span className="review-folder-collapse-placeholder" aria-hidden="true" />
                        ))}
                    <i
                        className={`bi ${item.parent_id === null ? "bi-folder2" : "bi-folder"} review-folder-row-icon`}
                        aria-hidden="true"
                    />
                    {isEditing ? (
                        <form
                            className="review-folder-rename-form"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (!title.trim() || pending) return;
                                void perform(async () => {
                                    await updateReviewCategory(item, title.trim());
                                    setEditing(null);
                                });
                            }}
                        >
                            <input
                                autoFocus
                                className="form-control form-control-sm"
                                value={title}
                                maxLength={128}
                                required
                                disabled={pending}
                                aria-label={`Название категории ${reviewCategoryLabel(item, categories)}`}
                                onChange={(event) => setTitle(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Escape") {
                                        event.stopPropagation();
                                        setEditing(null);
                                    }
                                }}
                            />
                            <button
                                type="submit"
                                className="review-folder-icon-button is-accent"
                                disabled={pending || !title.trim()}
                                aria-label="Сохранить название"
                                title="Сохранить название"
                            >
                                <i className="bi bi-check-lg" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                className="review-folder-icon-button"
                                disabled={pending}
                                aria-label="Отменить переименование"
                                onClick={() => setEditing(null)}
                            >
                                <i className="bi bi-x" aria-hidden="true" />
                            </button>
                        </form>
                    ) : (
                        <>
                            {item.parent_id === null && hasChildren ? (
                                <button
                                    type="button"
                                    className="review-folder-row-title review-folder-title-expand"
                                    title={reviewCategoryLabel(item, categories)}
                                    aria-expanded={expanded}
                                    aria-controls={`review-folder-children-${item.id}`}
                                    disabled={expansionDisabled}
                                    onClick={toggleExpanded}
                                >
                                    {item.title}
                                </button>
                            ) : (
                                <span className="review-folder-row-title" title={reviewCategoryLabel(item, categories)}>
                                    {item.title}
                                </span>
                            )}
                            <div className="review-folder-row-actions">
                                {item.parent_id === null && (
                                    <button
                                        type="button"
                                        className="review-folder-icon-button"
                                        disabled={pending}
                                        title="Добавить подпапку"
                                        aria-label={`Добавить подпапку в ${item.title}`}
                                        onClick={() => create(item.id)}
                                    >
                                        <i className="bi bi-folder-plus" aria-hidden="true" />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="review-folder-icon-button"
                                    disabled={pending}
                                    title="Переименовать"
                                    aria-label={`Переименовать ${item.title}`}
                                    onClick={() => {
                                        setEditing(item.id);
                                        setTitle(item.title);
                                        setDeleting(null);
                                    }}
                                >
                                    <i className="bi bi-pencil" aria-hidden="true" />
                                </button>

                                <button
                                    type="button"
                                    className="review-folder-icon-button is-danger"
                                    disabled={pending}
                                    title="Удалить"
                                    aria-label={`Удалить категорию ${item.title}`}
                                    onClick={() => setDeleting(item.id)}
                                >
                                    <i className="bi bi-trash3" aria-hidden="true" />
                                </button>
                            </div>
                        </>
                    )}
                </div>
                {deleting === item.id && (
                    <div className="review-folder-delete-panel">
                        <div>
                            <strong>Удалить «{item.title}»?</strong>
                            <p>
                                {item.parent_id === null ? "Подпапки тоже будут удалены. " : ""}Слова сохранятся в
                                топиках.
                            </p>
                        </div>
                        <div>
                            <button
                                type="button"
                                className="btn btn-sm btn-light"
                                disabled={pending}
                                onClick={() => setDeleting(null)}
                            >
                                Отмена
                            </button>
                            <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={pending}
                                onClick={() => {
                                    void perform(async () => {
                                        await deleteReviewCategory(item.id);
                                        setDeleting(null);
                                    });
                                }}
                            >
                                Удалить
                            </button>
                        </div>
                    </div>
                )}
            </div>
        );
    };
    return (
        <Modal
            show={show}
            onHide={() => {
                if (!pending) onClose();
            }}
            centered
            scrollable
            dialogClassName="review-category-manager-dialog"
            className="review-category-manager-modal"
            data-bs-theme="light"
            aria-labelledby="review-category-manager-title"
            backdrop={pending ? "static" : true}
            keyboard={!pending}
            onExited={() => {
                setSearch("");
                setEditing(null);
                setDeleting(null);
                setCreating(null);
                setError("");
            }}
        >
            <Modal.Header>
                <div className="review-folder-manager-heading">
                    <span className="review-folder-manager-emblem">
                        <i className="bi bi-folder2-open" aria-hidden="true" />
                    </span>
                    <div>
                        <Modal.Title id="review-category-manager-title">Управление папками</Modal.Title>
                        <p>Общие для всех словарей и топиков</p>
                    </div>
                </div>
                <button
                    type="button"
                    className="review-folder-icon-button"
                    aria-label="Закрыть управление папками"
                    disabled={pending}
                    onClick={onClose}
                >
                    <i className="bi bi-x-lg" aria-hidden="true" />
                </button>
            </Modal.Header>
            <Modal.Body>
                <div className="review-folder-manager-toolbar">
                    <div className="review-folder-manager-search">
                        <i className="bi bi-search" aria-hidden="true" />
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Найти папку"
                            aria-label="Найти папку"
                        />
                    </div>
                    <button
                        type="button"
                        className="review-folder-primary-button"
                        disabled={pending}
                        onClick={() => create(null)}
                    >
                        <i className="bi bi-plus-lg" aria-hidden="true" /> Новая папка
                    </button>
                </div>
                {error && (
                    <div className="review-folder-manager-error" role="alert">
                        {error}
                    </div>
                )}
                <div className="review-folder-manager-list" aria-label="Папки и подпапки" aria-busy={pending}>
                    {renderNewCategory(null)}
                    <CategorySortGroup
                        items={visible.filter((item) => item.parent_id === null)}
                        disabled={dragDisabled}
                        onReorder={reorder}
                    >
                        {(item, handle) => (
                            <>
                                {renderRow(item, handle)}
                                <div
                                    id={`review-folder-children-${item.id}`}
                                    className="review-folder-children"
                                    hidden={!expandedFolders.has(item.id)}
                                >
                                    <CategorySortGroup
                                        items={visible.filter((child) => child.parent_id === item.id)}
                                        disabled={dragDisabled}
                                        onReorder={reorder}
                                    >
                                        {renderRow}
                                    </CategorySortGroup>
                                    {renderNewCategory(item.id)}
                                </div>
                            </>
                        )}
                    </CategorySortGroup>
                    {!visible.length && !creating && (
                        <div className="review-folder-manager-empty">
                            <i className="bi bi-folder2" aria-hidden="true" />
                            <p>{query ? "Папки не найдены" : "Создайте первую папку"}</p>
                        </div>
                    )}
                </div>
            </Modal.Body>
            <Modal.Footer>
                <span className="review-folder-manager-note">
                    {pending
                        ? "Сохранение…"
                        : query
                          ? "Чтобы изменить порядок, очистите поиск"
                          : `Папки: ${categories.filter((item) => item.parent_id === null).length} · Подпапки: ${categories.filter((item) => item.parent_id !== null).length}`}
                </span>
                <button type="button" className="review-folder-primary-button" disabled={pending} onClick={onClose}>
                    Готово
                </button>
            </Modal.Footer>
        </Modal>
    );
}
