export type WritingSymbol = { text: string; correct: boolean };
type Unit = { text: string; key: string };

// This controls scheduling only; recognition never receives the expected symbol.
export function shouldAutoRecognizeUnit(text: string, language: string): boolean {
    return (
        language === "ko" ||
        (language === "ja" && /^[\p{Script=Hiragana}\p{Script=Katakana}\u3099\u309aー]+$/u.test(text))
    );
}

// Keep this normalization in sync with server/quizlet_writing.py.
export const normalizeWritingAnswer = (value: string): string =>
    value
        .normalize("NFKC")
        .replace(/[\s。．.!！?？〜~「」]/gu, "")
        .replace(/[ァ-ヶ]/gu, (char) => String.fromCodePoint(char.codePointAt(0)! - 0x60));

const units = (value: string): Unit[] => {
    const normalized = value.normalize("NFKC").replace(/[\s。．.!！?？〜~「」]/gu, "");
    // Graphemes keep combining dakuten attached. Small kana (including っ) and
    // long-vowel marks remain distinct symbols: きゃ must not equal きや or き.
    return Array.from(new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(normalized), ({ segment }) => ({
        text: segment,
        key: normalizeWritingAnswer(segment),
    }));
};

export const compareWritingAnswer = (answer: string, expected: string) => {
    const a = units(answer);
    const b = units(expected);
    const costs = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
    const steps = Array.from({ length: a.length + 1 }, () =>
        Array<{ a: number; b: number; correct: boolean }>(b.length + 1),
    );
    for (let i = a.length; i >= 0; i--) {
        for (let j = b.length; j >= 0; j--) {
            if (i === a.length && j === b.length) continue;
            let best = Infinity;
            const offer = (countA: number, countB: number, cost: number, correct = false) => {
                const total = cost + costs[i + countA][j + countB];
                if (total < best) {
                    best = total;
                    steps[i][j] = { a: countA, b: countB, correct };
                }
            };
            if (i < a.length && j < b.length) {
                if (a[i].key === b[j].key) offer(1, 1, 0, true);
                // Generalized transposition: an equal-length permuted fragment is
                // one error region, including any internal matches. Prefer it to
                // an equally cheap delete/insert path that would mark moved kana green.
                const balance = new Map<string, number>();
                const add = (key: string, delta: number) => {
                    const value = (balance.get(key) ?? 0) + delta;
                    if (value === 0) balance.delete(key);
                    else balance.set(key, value);
                };
                for (let size = 1; size <= Math.min(a.length - i, b.length - j); size++) {
                    add(a[i + size - 1].key, 1);
                    add(b[j + size - 1].key, -1);
                    if (
                        size > 1 &&
                        balance.size === 0 &&
                        a[i].key !== b[j].key &&
                        a[i + size - 1].key !== b[j + size - 1].key
                    ) {
                        offer(size, size, size - 1);
                    }
                }
                offer(1, 1, a[i].key === b[j].key ? 0 : 1, a[i].key === b[j].key);
            }
            if (i < a.length) offer(1, 0, 1);
            if (j < b.length) offer(0, 1, 1);
            costs[i][j] = best;
        }
    }
    const entered: WritingSymbol[] = [];
    const target: WritingSymbol[] = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
        const step = steps[i][j];
        entered.push(...a.slice(i, i + step.a).map(({ text }) => ({ text, correct: step.correct })));
        target.push(...b.slice(j, j + step.b).map(({ text }) => ({ text, correct: step.correct })));
        i += step.a;
        j += step.b;
    }
    return { entered, target, distance: costs[0][0] };
};

export const getWritingVariants = (wordJp: string, charJp: string | null): string[] =>
    [wordJp, ...(charJp && !/[㐀-䶿一-鿿豈-﫿々]/u.test(charJp) ? [charJp] : [])]
        .flatMap((value) => value.split(/[/／,，、;；]/u))
        .map((value) => value.trim())
        .filter((value) => normalizeWritingAnswer(value) !== "");

export const isWritingCorrectionCorrect = (answer: string, wordJp: string, charJp: string | null): boolean => {
    const normalized = normalizeWritingAnswer(answer);
    return (
        normalized !== "" &&
        getWritingVariants(wordJp, charJp).some((variant) => normalizeWritingAnswer(variant) === normalized)
    );
};

export const getWritingComparison = (answer: string, wordJp: string, charJp: string | null) =>
    getWritingVariants(wordJp, charJp)
        .map((variant) => compareWritingAnswer(answer, variant))
        .sort((a, b) => a.distance - b.distance)[0] ?? compareWritingAnswer(answer, wordJp);
