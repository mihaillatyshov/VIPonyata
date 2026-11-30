export interface DictationScriptPart {
    base: string;
    reading?: string;
    raw: string;
    start: number;
    end: number;
}

export function dictationScriptParts(script: string): DictationScriptPart[] {
    const parts: DictationScriptPart[] = [];
    let offset = 0,
        position = 0;
    const add = (raw: string, base: string, reading?: string) => {
        if (!raw) return;
        parts.push({ raw, base, reading, start: position, end: position + base.length });
        position += base.length;
    };
    for (const match of script.matchAll(
        /<ruby>([\s\S]*?)<rt>([\s\S]*?)<\/rt><\/ruby>|([\p{Script=Han}々〆]+)【([^【】]+)】/gu,
    )) {
        add(script.slice(offset, match.index), script.slice(offset, match.index));
        add(match[0], match[1] ?? match[3], match[2] ?? match[4]);
        offset = match.index! + match[0].length;
    }
    add(script.slice(offset), script.slice(offset));
    return parts;
}

export const dictationBaseText = (script: string) =>
    dictationScriptParts(script)
        .map((part) => part.base)
        .join("");

// Use the same kana anchors as the editor's server-side reading generator.
// Normalize legacy whole-word ruby only for display; keep the grading script intact.
export function dictationDisplayParts(script: string): { base: string; reading?: string }[] {
    const kanaKey = (text: string) =>
        text.normalize("NFC").replace(/[ァ-ヶ]/gu, (char) => String.fromCodePoint(char.codePointAt(0)! - 0x60));
    const kanji = /^[\p{Script=Han}々〆]+$/u;
    return dictationScriptParts(script).flatMap((part) => {
        if (!part.reading || kanji.test(part.base)) return [{ base: part.base, reading: part.reading }];
        const bases = part.base.split(/([\p{Script=Han}々〆]+)/u).filter(Boolean);
        const reading = Array.from(part.reading);
        const memo = new Map<string, { base: string; reading?: string }[][]>();
        const align = (index: number, offset: number): { base: string; reading?: string }[][] => {
            if (index === bases.length) return offset === reading.length ? [[]] : [];
            const key = `${index}:${offset}`;
            const cached = memo.get(key);
            if (cached) return cached;
            const base = bases[index];
            const results: { base: string; reading?: string }[][] = [];
            if (!kanji.test(base)) {
                const length = Array.from(base).length;
                if (kanaKey(reading.slice(offset, offset + length).join("")) === kanaKey(base)) {
                    for (const tail of align(index + 1, offset + length)) results.push([{ base }, ...tail]);
                }
            } else {
                for (let end = offset + 1; end <= reading.length && results.length < 2; end++) {
                    for (const tail of align(index + 1, end)) {
                        results.push([{ base, reading: reading.slice(offset, end).join("") }, ...tail]);
                        if (results.length === 2) break;
                    }
                }
            }
            memo.set(key, results);
            return results;
        };
        const matches = align(0, 0);
        return matches.length === 1 ? matches[0] : [{ base: part.base }];
    });
}

export function sliceDictationScript(script: string, start: number, end = Infinity): string {
    return dictationScriptParts(script)
        .map((part) => {
            if (part.end <= start || part.start >= end) return "";
            if (part.start >= start && part.end <= end) return part.raw;
            return part.base.slice(Math.max(0, start - part.start), Math.min(part.base.length, end - part.start));
        })
        .join("");
}

// Retain readings for unchanged words; remove a reading when its word is edited.
export function editDictationScript(previous: string, next: string): string {
    const before = dictationBaseText(previous),
        after = dictationBaseText(next);
    let prefix = 0,
        suffix = 0;
    while (prefix < Math.min(before.length, after.length) && before[prefix] === after[prefix]) prefix++;
    while (
        suffix < Math.min(before.length, after.length) - prefix &&
        before[before.length - suffix - 1] === after[after.length - suffix - 1]
    )
        suffix++;
    const fresh = dictationScriptParts(next).filter((part) => part.reading !== undefined);
    const retained = dictationScriptParts(previous)
        .filter((part) => part.reading !== undefined)
        .flatMap((part) => {
            const unchanged = part.end <= prefix || part.start >= before.length - suffix;
            const shift = part.end <= prefix ? 0 : after.length - before.length;
            const mapped = { ...part, start: part.start + shift, end: part.end + shift };
            return unchanged && !fresh.some((item) => item.start < mapped.end && item.end > mapped.start)
                ? [mapped]
                : [];
        });
    let result = "",
        offset = 0;
    for (const part of [...retained, ...fresh].sort((a, b) => a.start - b.start)) {
        result += after.slice(offset, part.start) + part.raw;
        offset = part.end;
    }
    return result + after.slice(offset);
}
