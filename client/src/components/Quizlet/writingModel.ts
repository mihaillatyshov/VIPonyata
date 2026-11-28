import type { TQuizletWord, TQuizletWritingMode } from "models/TQuizlet";

import { isPairWordEligible } from "./pairModel";

export const WRITING_MODE_LABELS: Record<TQuizletWritingMode, string> = {
    translation_kana: "Дан перевод",
    kanji_kana: "Дан иероглиф",
};

type Word = Pick<TQuizletWord, "char_jp" | "word_jp" | "ru">;

export function getWritingPrompt(word: Pick<Word, "char_jp" | "ru">, mode: TQuizletWritingMode) {
    return mode === "kanji_kana" ? word.char_jp || "" : word.ru;
}

export function isWritingWordEligible(word: Word, mode: TQuizletWritingMode) {
    return isPairWordEligible(word, mode === "kanji_kana" ? "kanji_kana" : "kana_translation");
}
