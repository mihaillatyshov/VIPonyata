import type { TReviewCatalog } from "api/review";
import { getWritingVariants, normalizeWritingAnswer } from "components/Quizlet/writingComparison";
import type { TReviewWord } from "models/TReview";

export type ReviewWritingWord = Pick<TReviewWord, "id" | "word_jp" | "ru">;
export interface ReviewWritingAnswer {
    wordId: number;
    answer: string;
    isCorrect: boolean;
}

// Use the first dictionary variant for the length hint; recognition never sees it.
export function getReviewWritingSlotCount(word: string, language: string) {
    const first = normalizeWritingAnswer(getWritingVariants(word, null)[0] ?? "");
    return Math.max(1, Array.from(new Intl.Segmenter(language, { granularity: "grapheme" }).segment(first)).length);
}

export function getReviewWritingWords(catalog: TReviewCatalog, language: string, topicIds: number[]) {
    const dictionaries = new Set(
        catalog.dictionaries
            .filter((dictionary) => dictionary.language === language)
            .map((dictionary) => dictionary.id),
    );
    const topics = new Set(
        catalog.topics
            .filter((topic) => dictionaries.has(topic.dictionary_id) && topicIds.includes(topic.id))
            .map((topic) => topic.id),
    );
    return catalog.words.filter(
        (word) => topics.has(word.topic_id) && word.ru.trim() && getWritingVariants(word.word_jp, null).length > 0,
    );
}

export function toggleReviewWritingTopics(selected: number[], topicIds: number[]) {
    if (topicIds.length === 0) return selected;
    const allSelected = topicIds.every((id) => selected.includes(id));
    return allSelected ? selected.filter((id) => !topicIds.includes(id)) : [...new Set([...selected, ...topicIds])];
}

export function getReviewWritingStats(words: ReviewWritingWord[], answers: ReviewWritingAnswer[]) {
    const answered = new Map(answers.map((answer) => [answer.wordId, answer]));
    return {
        correct: words.filter((word) => answered.get(word.id)?.isCorrect === true).length,
        incorrect: words.filter((word) => answered.get(word.id)?.isCorrect === false).length,
        skipped: words.filter((word) => !answered.has(word.id)).length,
        retry: words.filter((word) => answered.get(word.id)?.isCorrect !== true),
    };
}
