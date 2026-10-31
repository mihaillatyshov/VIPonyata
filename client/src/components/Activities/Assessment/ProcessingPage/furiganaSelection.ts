export interface FuriganaSelection {
    start: number;
    end: number;
    text: string;
    // Preserve existing markup until the teacher explicitly toggles it off.
    ruby?: string;
}

export const isJapaneseReading = (text: string) =>
    /^[\p{Script=Hiragana}\p{Script=Katakana}ー・\s]+$/u.test(text.trim());

export const getFuriganaSelection = (value: string, start: number, end: number): FuriganaSelection => {
    for (const match of value.matchAll(/<ruby\b[^>]*>[\s\S]*?<\/ruby\s*>/gi)) {
        const rubyStart = match.index!;
        const rubyEnd = rubyStart + match[0].length;
        if ((start >= rubyStart && end <= rubyEnd && start < rubyEnd) || (start < rubyEnd && end > rubyStart)) {
            if (start < rubyStart || end > rubyEnd) {
                throw new Error("Выделите одно слово, не захватывая соседнюю фуригану");
            }
            return {
                start: rubyStart,
                end: rubyEnd,
                text: match[0].replace(/<r[tp]\b[^>]*>[\s\S]*?<\/r[tp]\s*>/gi, "").replace(/<[^>]*>/g, ""),
                ruby: match[0],
            };
        }
    }
    const text = value.slice(start, end);
    if (!text) throw new Error("Сначала выделите слово с иероглифами, включая окуригану");
    if (text.length > 200) throw new Error("Выделите не больше 200 символов");
    // Never insert a ruby inside an HTML tag/attribute or around markup.
    const before = value.slice(0, start);
    if (before.lastIndexOf("<") > before.lastIndexOf(">") || /[<>&]/.test(text)) {
        throw new Error("Выделите только текст слова, без HTML-разметки");
    }
    if (
        !/[\p{Script=Han}々〆]/u.test(text) ||
        !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ー・\s、。！？「」『』（）]+$/u.test(text)
    ) {
        throw new Error("Выделите японское слово с иероглифами, включая окуригану");
    }
    return { start, end, text };
};

export const removeFuriganaRuby = (ruby: string) =>
    ruby.replace(/<r[tp]\b[^>]*>[\s\S]*?<\/r[tp]\s*>/gi, "").replace(/<\/?(?:ruby|rb)\b[^>]*>/gi, "");

export const makeFuriganaRuby = (selection: FuriganaSelection, reading: string) => {
    const trimmed = reading.trim();
    if (!isJapaneseReading(trimmed)) throw new Error("Введите чтение хираганой или катаканой");
    return selection.ruby
        ? selection.ruby.replace(/(<rt\b[^>]*>)[\s\S]*?(<\/rt\s*>)/i, `$1${trimmed}$2`)
        : `<ruby>${selection.text}<rt>${trimmed}</rt></ruby>`;
};
