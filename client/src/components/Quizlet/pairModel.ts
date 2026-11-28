import type { TQuizletPairMode, TQuizletWord } from "models/TQuizlet";

export const PAIR_MODE_LABELS: Record<TQuizletPairMode, string> = {
    kana_translation: "Кана → перевод",
    kanji_translation: "Кандзи → перевод",
    kanji_kana: "Кандзи → кана",
};

type Word = Pick<TQuizletWord, "char_jp" | "word_jp" | "ru">;
const KANJI = /[㐀-䶿一-鿿豈-﫿々]/;

export function getPairFields(word: Word, mode: TQuizletPairMode) {
    return {
        left: mode === "kana_translation" ? word.word_jp : word.char_jp || "",
        right: mode === "kanji_kana" ? word.word_jp : word.ru,
    };
}

export function isPairWordEligible(word: Word, mode: TQuizletPairMode) {
    const { left, right } = getPairFields(word, mode);
    return (
        Boolean(left.trim() && right.trim()) &&
        (mode === "kana_translation" ? !KANJI.test(left) : KANJI.test(left)) &&
        (mode !== "kanji_kana" || !KANJI.test(right))
    );
}
