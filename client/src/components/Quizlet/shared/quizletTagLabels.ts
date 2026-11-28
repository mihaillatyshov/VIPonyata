import type { TQuizletDrawingMode, TQuizletPairMode, TQuizletWritingMode } from "models/TQuizlet";

export interface QuizletModeDetails {
    quiz_type?: string | null;
    translation_direction?: string | null;
    pair_mode?: TQuizletPairMode | null;
    writing_mode?: TQuizletWritingMode | null;
    drawing_mode?: TQuizletDrawingMode | null;
}

export const getQuizletModeTags = (item: QuizletModeDetails): string[] => {
    switch (item.quiz_type) {
        case "writing":
            return ["Напечатай", item.writing_mode === "kanji_kana" ? "Из кандзи" : "Из перевода"];
        case "drawing":
            return [
                "Нарисуй",
                {
                    kanji_kana: "Кана → кандзи",
                    kana_translation: "Перевод → кана",
                    kanji_translation: "Перевод → кандзи",
                    kana_kanji: "Кандзи → кана",
                }[item.drawing_mode ?? "kanji_kana"],
            ];
        case "pair":
            return [
                "Пары",
                ...(item.pair_mode
                    ? [
                          {
                              kana_translation: "Кана → перевод",
                              kanji_translation: "Кандзи → перевод",
                              kanji_kana: "Кандзи → кана",
                          }[item.pair_mode],
                      ]
                    : []),
            ];
        case "flashcards":
            return [
                "Карточки",
                ...(item.translation_direction
                    ? [item.translation_direction === "ru_to_jp" ? "Перевод → японский" : "Японский → перевод"]
                    : []),
            ];
        default:
            return item.quiz_type ? [item.quiz_type] : [];
    }
};
