export type TReviewWordStatus = "shaky" | "passive" | "active";
export type TReviewLanguage = "ja" | "ko";
export type TReviewHiddenColumn = "categories" | "source" | "note" | "examples";

export interface TReviewCategory {
    id: number;
    parent_id: number | null;
    title: string;
    sort: number;
}

export interface TReviewDictionary {
    id: number;
    title: string;
    language: TReviewLanguage;
    sort: number;
    owner_id: number;
    created_at: string;
}

export interface TReviewTopic {
    hidden_columns?: TReviewHiddenColumn[] | null;
    id: number;
    title: string;
    sort: number;
    dictionary_id: number;
    created_at: string;
}

export interface TReviewWord {
    category_ids?: number[];
    id: number;
    source: string | null;
    word_jp: string;
    ru: string;
    note: string | null;
    examples: string | null;
    status: TReviewWordStatus;
    stage: 1 | 2 | 3;
    is_frozen: boolean;
    topic_id: number;
    created_at: string;
}
