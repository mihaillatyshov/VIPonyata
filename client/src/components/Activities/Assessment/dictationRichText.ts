import { dictationScriptParts } from "./dictationScript";

export function renderDictationText(root: HTMLElement, script: string) {
    const fragment = root.ownerDocument.createDocumentFragment();
    for (const part of dictationScriptParts(script)) {
        if (part.reading === undefined) {
            fragment.append(part.base);
            continue;
        }
        const ruby = root.ownerDocument.createElement("ruby");
        ruby.dataset.originalBase = part.base;
        const base = root.ownerDocument.createElement("span");
        base.textContent = part.base;
        const reading = root.ownerDocument.createElement("rt");
        reading.contentEditable = "true";
        reading.tabIndex = 0;
        reading.setAttribute("role", "textbox");
        reading.setAttribute("aria-label", `Чтение: ${part.base}`);
        reading.textContent = part.reading;
        ruby.append(base, reading);
        fragment.append(ruby);
    }
    root.replaceChildren(fragment);
}

function textWithoutReadings(node: Node): string {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";
    const element = node as HTMLElement;
    if (element.tagName === "RT" || element.tagName === "RP") return "";
    if (element.tagName === "BR") return "\n";
    return Array.from(node.childNodes, textWithoutReadings).join("");
}

export function serializeDictationText(root: HTMLElement): string {
    const read = (node: Node): string => {
        if (node.nodeType === 3) return node.textContent ?? "";
        if (node.nodeType !== 1) return "";
        const element = node as HTMLElement;
        if (element.tagName === "BR") return "\n";
        if (element.tagName === "RT" || element.tagName === "RP") return "";
        if (element.tagName === "RUBY") {
            const base = textWithoutReadings(element);
            const reading = element.querySelector("rt")?.textContent?.replace(/[<>\r\n]/g, "") ?? "";
            // Editing a word invalidates its old reading; editing rt keeps the word intact.
            if (element.dataset.originalBase !== base) {
                element.querySelector("rt")?.remove();
                return base;
            }
            return `<ruby>${base}<rt>${reading}</rt></ruby>`;
        }
        const text = Array.from(element.childNodes, read).join("");
        return element.tagName === "DIV" || element.tagName === "P" ? `${text}\n` : text;
    };
    return Array.from(root.childNodes, read).join("");
}

export function dictationTextSelection(root: HTMLElement): { start: number; end: number } | null {
    const selection = root.ownerDocument.getSelection();
    if (!selection?.rangeCount) return null;
    const selected = selection.getRangeAt(0);
    if (!root.contains(selected.startContainer) || !root.contains(selected.endContainer)) return null;
    const offset = (container: Node, index: number) => {
        const prefix = root.ownerDocument.createRange();
        prefix.selectNodeContents(root);
        prefix.setEnd(container, index);
        const holder = root.ownerDocument.createElement("span");
        holder.append(prefix.cloneContents());
        return textWithoutReadings(holder).length;
    };
    return {
        start: offset(selected.startContainer, selected.startOffset),
        end: offset(selected.endContainer, selected.endOffset),
    };
}

export function restoreDictationSelection(root: HTMLElement, start: number, end: number) {
    const locate = (offset: number): { node: Node; offset: number } => {
        const walker = root.ownerDocument.createTreeWalker(root, 4);
        let node: Node | null,
            last: Node | null = null;
        while ((node = walker.nextNode())) {
            if (node.parentElement?.closest("rt, rp")) continue;
            const length = node.textContent?.length ?? 0;
            if (offset <= length) return { node, offset };
            offset -= length;
            last = node;
        }
        return last ? { node: last, offset: last.textContent?.length ?? 0 } : { node: root, offset: 0 };
    };
    const from = locate(start),
        to = locate(end);
    const range = root.ownerDocument.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    const selection = root.ownerDocument.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
}
