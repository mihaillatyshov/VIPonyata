import { TReviewCategory, TReviewWord } from "models/TReview";

export const UNCATEGORIZED = 0;
export const EMPTY_REVIEW_CATEGORIES: TReviewCategory[] = [];

export function toggleReviewWordCategory(
    selected: number[],
    categoryId: number,
    categories: TReviewCategory[],
): number[] {
    const category = categories.find((item) => item.id === categoryId);
    if (category?.parent_id === null) {
        const branch = new Set([
            categoryId,
            ...categories.filter((item) => item.parent_id === categoryId).map((item) => item.id),
        ]);
        if (selected.some((id) => branch.has(id))) return selected.filter((id) => !branch.has(id));
    }
    return selected.includes(categoryId) ? selected.filter((id) => id !== categoryId) : [...selected, categoryId];
}

export function toggleReviewCategoryFilter(
    selected: number[],
    categoryId: number,
    categories: TReviewCategory[],
): number[] {
    const category = categories.find((item) => item.id === categoryId);
    const next = new Set(selected);
    if (category?.parent_id === null) {
        const wasSelected = next.has(categoryId);
        for (const child of categories.filter((item) => item.parent_id === categoryId)) next.delete(child.id);
        if (wasSelected) next.delete(categoryId);
        else next.add(categoryId);
    } else if (category?.parent_id != null && next.has(category.parent_id)) {
        // Deselecting an inherited child switches the filter to the other subfolders.
        next.delete(category.parent_id);
        for (const sibling of categories.filter((item) => item.parent_id === category.parent_id)) {
            if (sibling.id !== categoryId) next.add(sibling.id);
        }
        next.delete(categoryId);
    } else if (next.has(categoryId)) next.delete(categoryId);
    else next.add(categoryId);
    return [...next];
}

export function orderedReviewCategories(categories: TReviewCategory[]): TReviewCategory[] {
    const siblings = (parent: number | null) =>
        categories.filter((item) => item.parent_id === parent).sort((a, b) => a.sort - b.sort || a.id - b.id);
    return siblings(null).flatMap((parent) => [parent, ...siblings(parent.id)]);
}

export function reviewCategoryLabel(category: TReviewCategory, categories: TReviewCategory[]): string {
    const parent = categories.find((item) => item.id === category.parent_id);
    return parent ? `${parent.title} → ${category.title}` : category.title;
}

export function filterReviewWordsByCategories(
    words: TReviewWord[],
    categories: TReviewCategory[],
    selected: number[],
): TReviewWord[] {
    if (!selected.length) return words;
    const available = new Set(categories.map((item) => item.id));
    const included = new Set(selected.filter((id) => available.has(id)));
    for (const category of categories) {
        if (category.parent_id !== null && included.has(category.parent_id)) included.add(category.id);
    }
    return words.filter((word) => {
        const ids = (word.category_ids ?? []).filter((id) => available.has(id));
        return (!ids.length && selected.includes(UNCATEGORIZED)) || ids.some((id) => included.has(id));
    });
}
