import { useLayoutEffect, useRef, type RefObject } from "react";

import { getFuriganaSourceRanges } from "./furiganaSourceRanges";

import "./FuriganaSourceHighlight.css";

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Paints only backgrounds above native fields, preserving typing, selection, IME and undo. */
export const useFuriganaSourceHighlight = (rootRef: RefObject<HTMLDivElement | null>) => {
    const refresh = useRef<(() => void) | null>(null);

    useLayoutEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        const layers = new Map<TextField, HTMLDivElement>();
        let frame = 0;
        let disposed = false;
        const update = () => {
            const fields = new Set<TextField>();
            root.querySelectorAll<TextField>('textarea, input[type="text"], input:not([type])').forEach((field) => {
                if (field.closest("[data-furigana-controls]")) return;
                const ranges = getFuriganaSourceRanges(field.value);
                if (!ranges.length) return;
                const rect = field.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                fields.add(field);
                let layer = layers.get(field);
                if (!layer) {
                    layer = document.createElement("div");
                    layer.className = "furigana-source-highlight";
                    layer.setAttribute("aria-hidden", "true");
                    document.body.append(layer);
                    layers.set(field, layer);
                    resize.observe(field);
                }
                const style = getComputedStyle(field);
                Object.assign(layer.style, {
                    left: `${rect.left}px`,
                    top: `${rect.top}px`,
                    width: `${rect.width}px`,
                    height: `${rect.height}px`,
                    borderWidth: style.borderWidth,
                    borderRadius: style.borderRadius,
                    padding: style.padding,
                    fontFamily: style.fontFamily,
                    fontSize: style.fontSize,
                    fontWeight: style.fontWeight,
                    fontStyle: style.fontStyle,
                    lineHeight: style.lineHeight,
                    letterSpacing: style.letterSpacing,
                    wordSpacing: style.wordSpacing,
                    textAlign: style.textAlign,
                    textIndent: style.textIndent,
                    textTransform: style.textTransform,
                    tabSize: style.tabSize,
                    direction: style.direction,
                });
                // Clip against scroll containers (including table cells) and the viewport.
                let left = Math.max(0, rect.left);
                let top = Math.max(0, rect.top);
                let right = Math.min(window.innerWidth, rect.right);
                let bottom = Math.min(window.innerHeight, rect.bottom);
                let zIndex = 1;
                for (let parent = field.parentElement; parent; parent = parent.parentElement) {
                    const parentStyle = getComputedStyle(parent);
                    zIndex = Math.max(zIndex, (Number.parseInt(parentStyle.zIndex) || 0) + 1);
                    // Root overflow is propagated to the viewport. Its document-space box
                    // moves on page scroll and must not clip a fixed overlay a second time.
                    if (parent === document.body || parent === document.documentElement) continue;
                    const parentRect = parent.getBoundingClientRect();
                    if (/(auto|scroll|hidden|clip)/.test(parentStyle.overflowX)) {
                        left = Math.max(left, parentRect.left + parent.clientLeft);
                        right = Math.min(right, parentRect.left + parent.clientLeft + parent.clientWidth);
                    }
                    if (/(auto|scroll|hidden|clip)/.test(parentStyle.overflowY)) {
                        top = Math.max(top, parentRect.top + parent.clientTop);
                        bottom = Math.min(bottom, parentRect.top + parent.clientTop + parent.clientHeight);
                    }
                }
                layer.style.zIndex = `${zIndex}`;
                layer.style.visibility = right > left && bottom > top ? "visible" : "hidden";
                layer.style.clipPath = `inset(${Math.max(0, top - rect.top)}px ${Math.max(0, rect.right - right)}px ${Math.max(0, rect.bottom - bottom)}px ${Math.max(0, left - rect.left)}px)`;
                const content = document.createElement("div");
                content.style.whiteSpace =
                    field instanceof HTMLTextAreaElement && field.wrap !== "off" ? "pre-wrap" : "pre";
                content.style.overflowWrap = style.overflowWrap;
                content.style.wordBreak = style.wordBreak;
                content.style.transform = `translate(${-field.scrollLeft}px, ${-field.scrollTop}px)`;
                // Use the native content width so wrapping accounts for a textarea's scrollbar.
                content.style.width = `${field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`;
                if (field instanceof HTMLInputElement) {
                    layer.style.display = "flex";
                    layer.style.alignItems = "center";
                    content.style.flexShrink = "0";
                }
                let offset = 0;
                for (const range of ranges) {
                    content.append(document.createTextNode(field.value.slice(offset, range.start)));
                    const mark = document.createElement("mark");
                    mark.textContent = field.value.slice(range.start, range.end);
                    content.append(mark);
                    offset = range.end;
                }
                content.append(
                    document.createTextNode(field.value.slice(offset) + (field.value.endsWith("\n") ? " " : "")),
                );
                layer.replaceChildren(content);
            });
            for (const [field, layer] of layers) {
                if (!fields.has(field)) {
                    resize.unobserve(field);
                    layer.remove();
                    layers.delete(field);
                }
            }
        };
        const schedule = () => {
            if (frame || disposed) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                update();
            });
        };
        const resize = new ResizeObserver(schedule);
        resize.observe(root);
        const mutation = new MutationObserver(schedule);
        mutation.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
        root.addEventListener("input", schedule);
        root.addEventListener("focusin", schedule);
        root.addEventListener("focusout", schedule);
        window.addEventListener("scroll", schedule, true);
        window.addEventListener("resize", schedule);
        document.fonts.addEventListener("loadingdone", schedule);
        refresh.current = schedule;
        update();
        return () => {
            disposed = true;
            cancelAnimationFrame(frame);
            refresh.current = null;
            resize.disconnect();
            mutation.disconnect();
            root.removeEventListener("input", schedule);
            root.removeEventListener("focusin", schedule);
            root.removeEventListener("focusout", schedule);
            window.removeEventListener("scroll", schedule, true);
            window.removeEventListener("resize", schedule);
            document.fonts.removeEventListener("loadingdone", schedule);
            layers.forEach((layer) => layer.remove());
        };
    }, [rootRef]);

    useLayoutEffect(() => {
        refresh.current?.();
    });
};
