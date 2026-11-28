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
