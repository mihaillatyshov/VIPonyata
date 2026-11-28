const regularKana = Array.from("あいうえおつやゆよわかけアイウエオツヤユヨワカケ");
const smallKana = Array.from("ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ");

export function setJapaneseKanaSize(text: string, small: boolean): string {
    const source = small ? regularKana : smallKana;
    const target = small ? smallKana : regularKana;
    const index = source.indexOf(text);
    return index < 0 ? text : target[index];
}

export function readKoreanUnit(text: string): string | null {
    const normalized = text.trim().normalize("NFC");
    const units = Array.from(new Intl.Segmenter("ko", { granularity: "grapheme" }).segment(normalized));
    // Hangul letters must be combined into a full syllable block before submission.
    if (units.length !== 1 || /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\ud7b0-\ud7ff]/u.test(normalized)) return null;
    return normalized;
}

export function readJapaneseUnit(text: string): string | null {
    const normalized = text.trim().normalize("NFC");
    const units = Array.from(new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(normalized));
    return units.length === 1 && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆〇]/u.test(normalized)
        ? normalized
        : null;
}
