export const REVIEW_CARD_BLOCK_SIZE = 20;
export const REVIEW_DRAWING_BLOCK_SIZE = 10;

export type ReviewBlockResult = "remember" | "partial" | "forgot";

export interface ReviewBlock {
    number: number;
    wordIds: number[];
    remainingWordIds: number[];
    retryWordIds: number[];
    answers: { wordId: number; result: ReviewBlockResult; answer?: string }[];
    startedElapsed: number;
}

export function createReviewBlock(wordIds: number[], size: number, number = 1, startedElapsed = 0): ReviewBlock {
    const uniqueIds = [...new Set(wordIds)];
    return {
        number,
        wordIds: uniqueIds.slice(0, size),
        remainingWordIds: uniqueIds.slice(size),
        retryWordIds: [],
        answers: [],
        startedElapsed,
    };
}

export function answerReviewBlock(
    block: ReviewBlock,
    wordId: number,
    result: ReviewBlockResult,
    answer?: string,
): ReviewBlock {
    if (!block.wordIds.includes(wordId) || block.answers.some((answer) => answer.wordId === wordId)) return block;
    return {
        ...block,
        answers: [...block.answers, { wordId, result, ...(answer === undefined ? {} : { answer }) }],
        retryWordIds: result === "remember" ? block.retryWordIds : [...block.retryWordIds, wordId],
    };
}

export function hasNextReviewBlock(block: ReviewBlock): boolean {
    return block.retryWordIds.length + block.remainingWordIds.length > 0;
}

export function nextReviewBlock(block: ReviewBlock, size: number, elapsed: number): ReviewBlock {
    return createReviewBlock([...block.retryWordIds, ...block.remainingWordIds], size, block.number + 1, elapsed);
}

/** Validate persisted blocks and remove words no longer present in the catalog. */
export function sanitizeReviewBlock(value: ReviewBlock, availableIds: Set<number>, size: number): ReviewBlock {
    const validIds = (ids: unknown): ids is number[] =>
        Array.isArray(ids) && ids.every(Number.isInteger) && new Set(ids).size === ids.length;
    if (
        !value ||
        !Number.isInteger(value.number) ||
        value.number < 1 ||
        !Number.isFinite(value.startedElapsed) ||
        value.startedElapsed < 0 ||
        !validIds(value.wordIds) ||
        value.wordIds.length > size ||
        !validIds(value.remainingWordIds) ||
        !validIds(value.retryWordIds) ||
        value.remainingWordIds.some((id) => value.wordIds.includes(id)) ||
        !Array.isArray(value.answers) ||
        value.answers.some(
            (answer) =>
                !answer ||
                !value.wordIds.includes(answer.wordId) ||
                !["remember", "partial", "forgot"].includes(answer.result) ||
                (answer.answer !== undefined && typeof answer.answer !== "string"),
        ) ||
        new Set(value.answers.map((answer) => answer.wordId)).size !== value.answers.length ||
        value.retryWordIds.some(
            (id) => !value.answers.some((answer) => answer.wordId === id && answer.result !== "remember"),
        ) ||
        value.answers.some((answer) => answer.result !== "remember" && !value.retryWordIds.includes(answer.wordId))
    )
        throw new Error("Invalid review block");
    return {
        ...value,
        wordIds: value.wordIds.filter((id) => availableIds.has(id)),
        remainingWordIds: value.remainingWordIds.filter((id) => availableIds.has(id)),
        retryWordIds: value.retryWordIds.filter((id) => availableIds.has(id)),
        answers: value.answers.filter((answer) => availableIds.has(answer.wordId)),
    };
}
