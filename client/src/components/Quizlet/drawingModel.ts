import type { TQuizletDrawingMode, TQuizletWord } from "models/TQuizlet";

export const DRAWING_MODE_LABELS: Record<TQuizletDrawingMode, string> = {
    kanji_kana: "Пиши kanji — задание kana",
    kana_translation: "Пиши kana — задание перевод",
    kanji_translation: "Пиши kanji — задание перевод",
};

type Word = Pick<TQuizletWord, "char_jp" | "word_jp" | "ru">;
const KANJI = /[㐀-䶿一-鿿豈-﫿々]/;

export function getDrawingFields(word: Word, mode: TQuizletDrawingMode) {
    return {
        target: mode === "kana_translation" ? word.word_jp : word.char_jp || "",
        prompt: mode === "kanji_kana" ? word.word_jp : word.ru,
    };
}

export function isDrawingWordEligible(word: Word, mode: TQuizletDrawingMode) {
    const { target, prompt } = getDrawingFields(word, mode);
    return (
        Boolean(target.trim() && prompt.trim()) &&
        (mode === "kana_translation" ? !KANJI.test(target) : KANJI.test(target))
    );
}
