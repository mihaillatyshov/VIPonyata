import { CSSProperties, ReactNode, useState } from "react";

import {
    closestCenter,
    DndContext,
    DragEndEvent,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import {
    arrayMove,
    rectSortingStrategy,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import QuizletSearch from "../shared/QuizletSearch";
import { matchesQuizletSearch } from "../shared/quizletSearchUtils";
import WordPreview from "../shared/QuizletWordPreview";
import { useOutsideClickDismiss } from "../shared/useOutsideClickDismiss";
import { isCardInteractiveTarget } from "./teacherQuizletUtils";

interface EditableCardItem {
    id: number;
    title: string;
}

const SortableCard = ({
    id,
    title,
    disabled,
    children,
}: {
    id: number;
    title: string;
    disabled: boolean;
    children: (handle: ReactNode) => ReactNode;
}) => {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id,
        disabled,
    });

    return (
        <div
            ref={setNodeRef}
            className="col"
            style={{
                transform: CSS.Transform.toString(transform),
                transition,
                position: "relative",
                zIndex: isDragging ? 1 : undefined,
                opacity: isDragging ? 0.7 : undefined,
            }}
        >
            {children(
                <button
                    ref={setActivatorNodeRef}
                    type="button"
                    className="btn btn-sm btn-link p-1 text-muted quizlet-card-drag-handle"
                    {...attributes}
                    {...listeners}
                    disabled={disabled}
                    title="Перетащить для изменения порядка"
                    aria-label={`Изменить порядок: ${title}`}
                    onClick={(event) => event.stopPropagation()}
                >
                    <i className="bi bi-grip-vertical" aria-hidden="true" />
                </button>,
            )}
        </div>
    );
};

const CONFIRM_WRAP_CLASS = "quizlet-topic-delete-confirm-wrap";

interface EditableCardGridProps<T extends EditableCardItem> {
    items: T[];
    createPlaceholder: string;
    createRowStyle?: CSSProperties;
    createForm?: ReactNode;
    createExtras?: ReactNode;
    embedded?: boolean;
    emptyText: string;
    isTitleBold?: boolean;
    renderMeta: (item: T) => ReactNode;
    getPreviewWords: (item: T) => string[];
    getSearchText?: (item: T) => Array<string | null | undefined>;
    heading?: string;
    description?: string;
    createButtonLabel?: string;
    navigation?: ReactNode;
    toolbarAction?: ReactNode;
    afterToolbar?: ReactNode;
    inlineCreate?: boolean;
    onOpen: (item: T) => void;
    onCreate: (title: string) => Promise<unknown>;
    onRename: (item: T, title: string) => Promise<unknown>;
    onReorder: (items: T[]) => Promise<unknown>;
    onDelete: (item: T) => void;
}

/** Сетка карточек учителя (уроки или темы): создание, переименование, порядок, удаление с подтверждением. */
const EditableCardGrid = <T extends EditableCardItem>({
    items,
    createPlaceholder,
    createRowStyle,
    createForm,
    createExtras,
    embedded = false,
    emptyText,
    isTitleBold = false,
    renderMeta,
    getPreviewWords,
    getSearchText,
    heading,
    description,
    createButtonLabel,
    navigation,
    toolbarAction,
    afterToolbar,
    inlineCreate = false,
    onOpen,
    onCreate,
    onRename,
    onReorder,
    onDelete,
}: EditableCardGridProps<T>) => {
    const [pendingItems, setPendingItems] = useState<T[] | null>(null);
    const [orderError, setOrderError] = useState("");
    const [search, setSearch] = useState("");
    const [showCreateForm, setShowCreateForm] = useState(false);
    const displayedItems = (pendingItems ?? items).filter((item) =>
        matchesQuizletSearch(search, [item.title, ...(getSearchText?.(item) ?? getPreviewWords(item))]),
    );
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const handleDragEnd = async ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id || pendingItems) return;
        const from = items.findIndex((item) => item.id === active.id);
        const to = items.findIndex((item) => item.id === over.id);
        if (from < 0 || to < 0) return;
        const ordered = arrayMove(items, from, to);
        setPendingItems(ordered);
        setOrderError("");
        try {
            await onReorder(ordered);
        } catch {
            setOrderError("Не удалось сохранить порядок. Попробуйте ещё раз.");
        } finally {
            setPendingItems(null);
        }
    };

    const [newTitle, setNewTitle] = useState("");
    const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
    const [menuId, setMenuId] = useState<number | null>(null);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [titleDraft, setTitleDraft] = useState("");

    useOutsideClickDismiss(confirmDeleteId !== null, `.${CONFIRM_WRAP_CLASS}`, () => setConfirmDeleteId(null));
    useOutsideClickDismiss(menuId !== null, ".quizlet-card-actions", () => {
        setMenuId(null);
        setConfirmDeleteId(null);
    });

    const handleCreate = async () => {
        const title = newTitle.trim();
        if (title.length === 0) return;
        await onCreate(title);
        setNewTitle("");
    };

    const commitRename = async (item: T) => {
        const nextTitle = titleDraft.trim();
        if (nextTitle.length === 0 || nextTitle === item.title) {
            setTitleDraft(item.title);
            setEditingId(null);
            return;
        }
        await onRename(item, nextTitle);
        setEditingId(null);
    };

    const handleCardClick = (event: React.MouseEvent<HTMLDivElement>, item: T) => {
        if (editingId === item.id || isCardInteractiveTarget(event.target, event.currentTarget)) {
            return;
        }
        onOpen(item);
    };

    const handleCardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, item: T) => {
        if (editingId === item.id || isCardInteractiveTarget(event.target, event.currentTarget)) {
            return;
        }
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen(item);
        }
    };

    const creationForm = createForm ?? (
        <div
            className={`mb-3 d-flex gap-2 align-items-center quizlet-personal-topic-create-row${inlineCreate ? " quizlet-inline-create" : ""}`}
            style={createRowStyle}
        >
            <input
                className="form-control quizlet-personal-topic-create-input"
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder={createPlaceholder}
                aria-label={createPlaceholder}
                onKeyDown={(event) => {
                    if (event.key === "Enter") {
                        handleCreate();
                    }
                }}
            />
            {createExtras}
            <button
                className="btn btn-success btn-sm quizlet-personal-topic-create-btn"
                onClick={handleCreate}
                aria-label="Добавить"
            >
                +
            </button>
        </div>
    );

    return (
        <div className={embedded ? undefined : "quizlet-main-container"}>
            <div
                className={`quizlet-dictionary-toolbar${navigation ? " quizlet-dictionary-toolbar--browse" : ""}${inlineCreate ? " quizlet-dictionary-toolbar--inline-create" : ""}`}
            >
                {navigation}
                {inlineCreate && creationForm}
                {heading && (
                    <div className="quizlet-dictionary-toolbar__heading">
                        <h2>{heading}</h2>
                        {description && <p>{description}</p>}
                    </div>
                )}
                <QuizletSearch value={search} onChange={setSearch} />
                {toolbarAction}
                {createButtonLabel && (
                    <button
                        type="button"
                        className="btn quizlet-dictionary-add"
                        aria-expanded={showCreateForm}
                        onClick={() => setShowCreateForm(!showCreateForm)}
                    >
                        <i className="bi bi-plus-lg" aria-hidden="true" />
                        {createButtonLabel}
                    </button>
                )}
            </div>
            {afterToolbar}
            {!inlineCreate && (!createButtonLabel || showCreateForm) && creationForm}

            {orderError && (
                <div className="alert alert-danger" role="alert">
                    {orderError}
                </div>
            )}

            {items.length === 0 && <p className="text-muted small mb-0">{emptyText}</p>}
            {items.length > 0 && displayedItems.length === 0 && (
                <p className="quizlet-search-empty" role="status">
                    Ничего не найдено. Попробуйте другое название или слово.
                </p>
            )}

            {items.length > 0 && (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                    <SortableContext items={displayedItems.map((item) => item.id)} strategy={rectSortingStrategy}>
                        <div
                            className="row row-cols-1 row-cols-sm-2 row-cols-md-4 g-2 pt-1"
                            aria-busy={pendingItems !== null}
                        >
                            {displayedItems.map((item) => (
                                <SortableCard
                                    key={item.id}
                                    id={item.id}
                                    title={item.title}
                                    disabled={pendingItems !== null}
                                >
                                    {(dragHandle) => (
                                        <div
                                            className="quizlet-topic-card-btn h-100"
                                            role="button"
                                            tabIndex={0}
                                            onClick={(event) => handleCardClick(event, item)}
                                            onKeyDown={(event) => handleCardKeyDown(event, item)}
                                        >
                                            <div
                                                className={`card quizlet-topic-card quizlet-catalog-card quizlet-catalog-card--color-${item.id % 6} h-100`}
                                            >
                                                <div className="card-body d-flex flex-column">
                                                    <div className="quizlet-topic-card__header">
                                                        {dragHandle}
                                                        <div className="quizlet-topic-card__header-main">
                                                            {editingId === item.id ? (
                                                                <input
                                                                    className="form-control form-control-sm"
                                                                    value={titleDraft}
                                                                    onChange={(event) =>
                                                                        setTitleDraft(event.target.value)
                                                                    }
                                                                    autoFocus
                                                                    onBlur={() => commitRename(item)}
                                                                    onKeyDown={(event) => {
                                                                        if (event.key === "Enter") {
                                                                            commitRename(item);
                                                                        }
                                                                        if (event.key === "Escape") {
                                                                            setTitleDraft(item.title);
                                                                            setEditingId(null);
                                                                        }
                                                                    }}
                                                                />
                                                            ) : (
                                                                <span
                                                                    className={`quizlet-topic-card__title${isTitleBold ? " fw-semibold" : ""}`}
                                                                >
                                                                    {item.title}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div
                                                            className={`d-flex gap-2 align-items-center flex-shrink-0 quizlet-card-actions ${CONFIRM_WRAP_CLASS}`}
                                                            onKeyDown={(event) => {
                                                                if (event.key === "Escape") {
                                                                    setMenuId(null);
                                                                    setConfirmDeleteId(null);
                                                                }
                                                            }}
                                                        >
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm btn-link p-0 quizlet-card-menu-toggle"
                                                                title="Действия"
                                                                aria-label={`Действия: ${item.title}`}
                                                                aria-expanded={menuId === item.id}
                                                                onClick={() => {
                                                                    setMenuId(menuId === item.id ? null : item.id);
                                                                    setConfirmDeleteId(null);
                                                                }}
                                                            >
                                                                <i className="bi bi-three-dots" aria-hidden="true" />
                                                            </button>
                                                            {menuId === item.id && (
                                                                <div className="quizlet-card-menu">
                                                                    <button
                                                                        type="button"
                                                                        className="quizlet-card-menu__item"
                                                                        onClick={() => {
                                                                            setEditingId(item.id);
                                                                            setTitleDraft(item.title);
                                                                            setMenuId(null);
                                                                            setConfirmDeleteId(null);
                                                                        }}
                                                                    >
                                                                        <i
                                                                            className="bi bi-pencil"
                                                                            aria-hidden="true"
                                                                        />
                                                                        Переименовать
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="quizlet-card-menu__item"
                                                                        onClick={() => {
                                                                            if (confirmDeleteId !== item.id) {
                                                                                setConfirmDeleteId(item.id);
                                                                                return;
                                                                            }
                                                                            setConfirmDeleteId(null);
                                                                            setMenuId(null);
                                                                            onDelete(item);
                                                                        }}
                                                                    >
                                                                        <i
                                                                            className="bi bi-trash3"
                                                                            aria-hidden="true"
                                                                        />
                                                                        {confirmDeleteId === item.id
                                                                            ? "Точно удалить?"
                                                                            : "Удалить"}
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <WordPreview words={getPreviewWords(item)} />
                                                    <span className="quizlet-topic-card__count text-muted">
                                                        {renderMeta(item)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </SortableCard>
                            ))}
                        </div>
                    </SortableContext>
                </DndContext>
            )}
        </div>
    );
};

export default EditableCardGrid;
