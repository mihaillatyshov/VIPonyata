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
    let containsRuby = false;
    for (const match of value.matchAll(/<ruby\b[^>]*>[\s\S]*?<\/ruby\s*>/gi)) {
        const rubyStart = match.index!;
        const rubyEnd = rubyStart + match[0].length;
        if ((start >= rubyStart && end <= rubyEnd && start < rubyEnd) || (start < rubyEnd && end > rubyStart)) {
            if (start <= rubyStart && end >= rubyEnd) {
                containsRuby = true;
                continue;
            }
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
    if (containsRuby) {
        const ruby = value.slice(start, end);
        return { start, end, text: removeFuriganaRuby(ruby), ruby };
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
    const trimmed = reading.trim().normalize("NFC");
    if (!isJapaneseReading(trimmed)) throw new Error("Введите чтение хираганой или катаканой");
    return alignFurigana(selection.text, trimmed);
};

const toHiragana = (text: string) =>
    text.normalize("NFC").replace(/[ァ-ヶ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));

/** Kana in the word anchors the reading; only kanji runs receive ruby. */
const alignFurigana = (text: string, reading: string): string => {
    const parts = text.match(/[\p{Script=Han}々〆]+|[^\p{Script=Han}々〆]+/gu) ?? [];
    const normalizedReading = toHiragana(reading);
    const memo = new Map<string, string[][]>();
    const align = (partIndex: number, readingIndex: number): string[][] => {
        if (partIndex === parts.length) return readingIndex === reading.length ? [[]] : [];
        const key = `${partIndex}:${readingIndex}`;
        const cached = memo.get(key);
        if (cached) return cached;
        const part = parts[partIndex];
        const results: string[][] = [];
        if (/^[\p{Script=Han}々〆]+$/u.test(part)) {
            for (let end = readingIndex + 1; end <= reading.length; end++) {
                for (const tail of align(partIndex + 1, end)) {
                    results.push([`<ruby>${part}<rt>${reading.slice(readingIndex, end)}</rt></ruby>`, ...tail]);
                    if (results.length === 2) break;
                }
                if (results.length === 2) break;
            }
        } else if (normalizedReading.startsWith(toHiragana(part), readingIndex)) {
            for (const tail of align(partIndex + 1, readingIndex + toHiragana(part).length)) results.push([part, ...tail]);
        }
        memo.set(key, results);
        return results;
    };
    const results = align(0, 0);
    if (results.length !== 1) {
        throw new Error("Не удалось отделить чтение иероглифов от каны. Проверьте полное чтение выделенного слова");
    }
    return results[0].join("");
};
