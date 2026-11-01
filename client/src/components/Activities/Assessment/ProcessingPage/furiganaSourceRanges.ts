/** Offsets of base text inside ruby in the raw editor value; tags/readings stay unmarked. */
export const getFuriganaSourceRanges = (value: string): { start: number; end: number }[] => {
    const ranges: { start: number; end: number }[] = [];
    for (const ruby of value.matchAll(/<ruby\b[^>]*>[\s\S]*?<\/ruby\s*>/gi)) {
        let offset = 0;
        let hidden = 0;
        for (const tag of ruby[0].matchAll(/<[^>]*>/g)) {
            const index = tag.index!;
            if (!hidden && index > offset) {
                const text = ruby[0].slice(offset, index);
                const trimmed = text.trim();
                if (trimmed) {
                    const start = ruby.index! + offset + text.indexOf(trimmed);
                    ranges.push({ start, end: start + trimmed.length });
                }
            }
            if (/^<r[tp]\b/i.test(tag[0])) hidden++;
            if (/^<\/r[tp]\s*>/i.test(tag[0])) hidden = Math.max(0, hidden - 1);
            offset = index + tag[0].length;
        }
    }
    return ranges;
};
