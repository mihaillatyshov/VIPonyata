import type { TQuizletSessionWord } from "models/TQuizlet";

export function getQuizletResultsStats(words: TQuizletSessionWord[]) {
    const remaining = words.filter((word) => word.correct_attempts + word.incorrect_attempts === 0);
    const incorrect = words.filter((word) => word.incorrect_attempts > 0);
    return {
        correct: words.length - remaining.length - incorrect.length,
        incorrect: incorrect.length,
        skipped: remaining.length,
        retry: words.filter((word) => word.incorrect_attempts > 0 || word.correct_attempts === 0),
    };
}
