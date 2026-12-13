export const REVIEW_TOPIC_FIELDS = ["source", "word_jp", "ru", "note", "examples"] as const;
export type ReviewTopicField = (typeof REVIEW_TOPIC_FIELDS)[number];
export const OPTIONAL_REVIEW_TOPIC_FIELDS = ["categories", "source", "note", "examples"] as const;
export type OptionalReviewTopicField = (typeof OPTIONAL_REVIEW_TOPIC_FIELDS)[number];
export const getReviewTopicColumnsStorageKey = (topicId: number): string => `review_topic_hidden_columns_v1:${topicId}`;

export const readReviewHiddenColumns = (raw: string | null): OptionalReviewTopicField[] => {
    try {
        const value: unknown = JSON.parse(raw ?? "null");
        return Array.isArray(value) ? OPTIONAL_REVIEW_TOPIC_FIELDS.filter((field) => value.includes(field)) : [];
    } catch {
        return [];
    }
};

export const getVisibleReviewTopicFields = (
    hidden: readonly (ReviewTopicField | OptionalReviewTopicField)[],
): ReviewTopicField[] =>
    REVIEW_TOPIC_FIELDS.filter((field) => field === "word_jp" || field === "ru" || !hidden.includes(field));
