interface BoldEdit {
    start: number;
    end: number;
    replacement: string;
    selectionStart: number;
    selectionEnd: number;
}

/** Toggle only the selected range; existing Markdown/HTML elsewhere is never rewritten. */
export const toggleBoldSelection = (value: string, start: number, end: number): BoldEdit => {
    if (start === end) throw new Error("Сначала выделите текст для жирного начертания");
    for (const tag of value.matchAll(/<[^>]*>/g)) {
        if (
            (start > tag.index! && start < tag.index! + tag[0].length) ||
            (end > tag.index! && end < tag.index! + tag[0].length)
        ) {
            throw new Error("Выделите текст, не захватывая часть HTML-тега");
        }
    }
    const selected = value.slice(start, end);
    const unwrapped = (outerStart: number, outerEnd: number, text: string): BoldEdit => ({
        start: outerStart,
        end: outerEnd,
        replacement: text,
        selectionStart: outerStart,
        selectionEnd: outerStart + text.length,
    });
    for (const delimiter of ["**", "__"]) {
        if (
            selected.startsWith(delimiter) &&
            selected.endsWith(delimiter) &&
            selected.length > 4 &&
            !selected.slice(2, -2).includes(delimiter)
        ) {
            return unwrapped(start, end, selected.slice(2, -2));
        }
        if (
            value.slice(Math.max(0, start - 2), start) === delimiter &&
            value.slice(end, end + 2) === delimiter &&
            !selected.includes(delimiter)
        ) {
            return unwrapped(start - 2, end + 2, selected);
        }
    }
    const stack: { name: string; start: number; contentStart: number }[] = [];
    for (const tag of value.matchAll(/<\/?(strong|b)\b[^>]*>/gi)) {
        const name = tag[1].toLowerCase();
        if (!tag[0].startsWith("</")) {
            stack.push({ name, start: tag.index!, contentStart: tag.index! + tag[0].length });
        } else if (stack.at(-1)?.name === name) {
            const opening = stack.pop()!;
            const outerEnd = tag.index! + tag[0].length;
            if (
                (start === opening.start && end === outerEnd) ||
                (start === opening.contentStart && end === tag.index!)
            ) {
                return unwrapped(opening.start, outerEnd, value.slice(opening.contentStart, tag.index!));
            }
        }
    }
    // A selected fragment must not introduce crossing HTML tags when wrapped in strong.
    const selectedTags: string[] = [];
    for (const tag of selected.matchAll(/<(\/?)([a-z][\w:-]*)\b[^>]*>/gi)) {
        const name = tag[2].toLowerCase();
        if (
            /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(name) ||
            tag[0].endsWith("/>")
        )
            continue;
        if (!tag[1]) selectedTags.push(name);
        else if (selectedTags.pop() !== name)
            throw new Error("Выделите текст внутри одного элемента или вместе с его тегами");
    }
    if (selectedTags.length) throw new Error("Выделите текст внутри одного элемента или вместе с его тегами");
    return {
        start,
        end,
        replacement: `<strong>${selected}</strong>`,
        selectionStart: start + "<strong>".length,
        selectionEnd: end + "<strong>".length,
    };
};
