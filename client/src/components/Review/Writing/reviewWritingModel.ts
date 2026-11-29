import type { TReviewCatalog } from "api/review";
import {
    getWritingVariants,
    normalizeWritingAnswer,
    shouldAutoRecognizeUnit,
} from "components/Quizlet/writingComparison";
import type { TReviewLanguage, TReviewWord, TReviewWordStatus } from "models/TReview";

import type { ReviewTrainingHistoryEntry } from "../ReviewTrainingHistory";
import type { ReviewWritingProgress } from "./reviewWritingStorage";

export type ReviewWritingWord = Pick<TReviewWord, "id" | "word_jp" | "ru"> & { language: TReviewLanguage };
export interface ReviewWritingAnswer {
    wordId: number;
    answer: string;
    isCorrect: boolean;
    destinationStatus?: TReviewWordStatus;
}

// Use the first dictionary variant for the length hint; recognition never sees it.
export function getReviewWritingSlotCount(word: string, language: string) {
    const first = normalizeWritingAnswer(getWritingVariants(word, null)[0] ?? "");
    return Math.max(1, Array.from(new Intl.Segmenter(language, { granularity: "grapheme" }).segment(first)).length);
}

export function getReviewWritingAutoRecognizeSlots(word: string, language: string): boolean[] {
    const first = normalizeWritingAnswer(getWritingVariants(word, null)[0] ?? "");
    return Array.from(new Intl.Segmenter(language, { granularity: "grapheme" }).segment(first), ({ segment }) =>
        shouldAutoRecognizeUnit(segment, language),
    );
}

export function getReviewWritingPrefilledSlots(word: string, language: string): (string | null)[] {
    const first = (getWritingVariants(word, null)[0] ?? "").normalize("NFKC");
    return Array.from(new Intl.Segmenter(language, { granularity: "grapheme" }).segment(first))
        .filter(({ segment }) => normalizeWritingAnswer(segment) !== "")
        .map(({ segment }) => (language === "ja" && "ゔヴ々〆〇".includes(segment) ? segment : null));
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

export function getSelectedReviewWritingWords(catalog: TReviewCatalog, topicIds: number[]): ReviewWritingWord[] {
    return (["ja", "ko"] as const).flatMap((language) =>
        getReviewWritingWords(catalog, language, topicIds).map(({ id, word_jp, ru }) => ({
            id,
            word_jp,
            ru,
            language,
        })),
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

export function getReviewWritingHistoryEntry(
    progress: ReviewWritingProgress,
    topics: TReviewCatalog["topics"],
    endedAt = Date.now(),
): ReviewTrainingHistoryEntry {
    const stats = getReviewWritingStats(progress.words, progress.answers);
    const answers = [...new Map(progress.answers.map((answer) => [answer.wordId, answer])).values()];
    const destinationCounts = answers.every((answer) => answer.destinationStatus !== undefined)
        ? answers.reduce(
              (counts, answer) => {
                  counts[answer.destinationStatus!] += 1;
                  return counts;
              },
              { shaky: 0, passive: 0, active: 0 },
          )
        : undefined;
    return {
        id: `${progress.mode ?? "drawing"}_${progress.startedAt}`,
        mode: progress.mode ?? "drawing",
        startedAt: progress.startedAt,
        endedAt,
        elapsedSeconds: progress.elapsed,
        reviewedWords: stats.correct + stats.incorrect,
        skippedWords: stats.skipped,
        incorrectAnswers: stats.incorrect,
        totalWords: progress.words.length,
        direction: "ru_to_jp",
        easyCount: stats.correct,
        partialCount: 0,
        forgotCount: stats.incorrect,
        topicTitles: topics.filter((topic) => progress.topicIds.includes(topic.id)).map((topic) => topic.title),
        repeatedTopics: topics
            .filter((topic) => progress.topicIds.includes(topic.id))
            .map(({ id, title }) => ({ id, title })),
        destinationCounts,
    };
}
