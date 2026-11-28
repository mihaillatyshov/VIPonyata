import { RefObject, useLayoutEffect, useRef } from "react";

import {
    dictationTextSelection,
    renderDictationText,
    restoreDictationSelection,
    serializeDictationText,
} from "./dictationRichText";

interface Props {
    value: string;
    label: string;
    editorRef: RefObject<HTMLDivElement | null>;
    onChange: (value: string) => void;
    onFocus: () => void;
    onSplit: (start: number, end: number) => void;
    onReading: (start: number, end: number) => void;
}

export default function DictationScriptEditor({
    value,
    label,
    editorRef,
    onChange,
    onFocus,
    onSplit,
    onReading,
}: Props) {
    const applied = useRef<string | undefined>(undefined);
    const composing = useRef(false);
    useLayoutEffect(() => {
        if (editorRef.current && !composing.current && applied.current !== value) {
            const selection = dictationTextSelection(editorRef.current);
            const focused = editorRef.current.contains(document.activeElement);
            renderDictationText(editorRef.current, value);
            applied.current = value;
            // External changes (such as adding readings) keep focus in this field.
            if (selection && focused) {
                editorRef.current.focus();
                restoreDictationSelection(editorRef.current, selection.start, selection.end);
            }
        }
    }, [value, editorRef]);
    const save = () => {
        if (!editorRef.current || composing.current) return;
        const next = serializeDictationText(editorRef.current);
        applied.current = next;
        onChange(next);
    };
    const insertText = (text: string) => {
        const selection = document.getSelection();
        if (!selection?.rangeCount) return;
        const range = selection.getRangeAt(0);
        if (!editorRef.current?.contains(range.commonAncestorContainer)) return;
        range.deleteContents();
        const inserted = document.createTextNode(text);
        range.insertNode(inserted);
        range.setStartAfter(inserted);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        save();
    };
    return (
        <div
            ref={editorRef}
            className="form-control dictation-script-rich-input"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={label}
            lang="ja"
            data-furigana-controls
            data-placeholder="Эталонный текст предложения"
            onFocus={onFocus}
            onCompositionStart={() => {
                composing.current = true;
            }}
            onCompositionEnd={() => {
                composing.current = false;
                save();
            }}
            onInput={save}
            onPaste={(event) => {
                event.preventDefault();
                insertText(event.clipboardData.getData("text/plain"));
            }}
            onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || composing.current) return;
                const reading = (event.target as HTMLElement).closest("rt");
                if (reading && event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    reading.blur();
                    editorRef.current?.focus();
                    return;
                }
                const selection = editorRef.current && dictationTextSelection(editorRef.current);
                if (!selection || reading) return;
                if ((event.ctrlKey || event.metaKey) && event.code === "KeyU") {
                    event.preventDefault();
                    event.stopPropagation();
                    onReading(selection.start, selection.end);
                } else if (event.key === "Enter") {
                    event.preventDefault();
                    if (event.shiftKey) insertText("\n");
                    else onSplit(selection.start, selection.end);
                }
            }}
        />
    );
}
