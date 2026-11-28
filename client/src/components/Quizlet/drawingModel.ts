import type { TQuizletDrawingMode, TQuizletWord } from "models/TQuizlet";

export const DRAWING_MODE_LABELS: Record<TQuizletDrawingMode, string> = {
    kanji_kana: "Чтение (кана) → кандзи",
    kana_translation: "Перевод → хирагана / катакана",
    kanji_translation: "Перевод → кандзи",
    kana_kanji: "Кандзи → хирагана",
};

type Word = Pick<TQuizletWord, "char_jp" | "word_jp" | "ru">;
const KANJI = /[㐀-䶿一-鿿豈-﫿々]/;

export function getDrawingFields(word: Word, mode: TQuizletDrawingMode) {
    return {
        target: mode === "kana_translation" || mode === "kana_kanji" ? word.word_jp : word.char_jp || "",
        prompt: mode === "kana_kanji" ? word.char_jp || "" : mode === "kanji_kana" ? word.word_jp : word.ru,
    };
}

export function isDrawingWordEligible(word: Word, mode: TQuizletDrawingMode) {
    const { target, prompt } = getDrawingFields(word, mode);
    return (
        Boolean(target.trim() && prompt.trim()) &&
        (mode === "kana_translation" || mode === "kana_kanji" ? !KANJI.test(target) : KANJI.test(target)) &&
        (mode !== "kana_kanji" || KANJI.test(prompt))
    );
}
