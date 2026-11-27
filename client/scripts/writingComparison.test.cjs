// Run with node --test scripts/writingComparison.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const exportsObject = {};
vm.runInNewContext(
    ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Quizlet/writingComparison.ts"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports: exportsObject },
);
const { compareWritingAnswer, getWritingComparison, isWritingCorrectionCorrect } = exportsObject;
const mask = (symbols) => symbols.map(({ correct }) => (correct ? "G" : "R")).join("");

for (const [answer, entered, target] of [
    ["そうじする", "GGGGG", "GGGGG"],
    ["そじする", "GGGG", "GRGGG"],
    ["じそうする", "RRRGG", "RRRGG"],
    ["そううじする", "GGRGGG", "GGGGG"],
    ["そうちする", "GGRGG", "GGRGG"],
    ["そうじ", "GGG", "GGGRR"],
]) {
    test(`required alignment: ${answer}`, () => {
        const result = compareWritingAnswer(answer, "そうじする");
        assert.equal(mask(result.entered), entered);
        assert.equal(mask(result.target), target);
        assert.equal(result.entered.map((s) => s.text).join(""), answer);
        assert.equal(result.target.map((s) => s.text).join(""), "そうじする");
    });
}

test("adjacent and internal transpositions keep the following suffix green", () => {
    for (const [answer, expected, colors] of [
        ["うそじする", "そうじする", "RRGGG"],
        ["そうするじ", "そうじする", "GGRRR"],
        ["しゅきゃする", "きゃしゅする", "RRRRGG"],
    ]) {
        const result = compareWritingAnswer(answer, expected);
        assert.equal(mask(result.entered), colors);
        assert.equal(mask(result.target), colors);
    }
});

test("repeated kana cannot be reused to justify extra symbols", () => {
    assert.equal(mask(compareWritingAnswer("ここころ", "こころ").entered), "GGRG");
    const result = compareWritingAnswer("うそうじする", "そうじする");
    assert.equal(mask(result.entered), "RGGGGG");
    assert.equal(mask(result.target), "GGGGG");
});

test("small kana, sokuon and long vowels are meaningful symbols", () => {
    assert.equal(mask(compareWritingAnswer("きやしゆちよ", "きゃしゅちょ").entered), "GRGRGR");
    assert.equal(mask(compareWritingAnswer("きて", "きって").target), "GRG");
    assert.equal(mask(compareWritingAnswer("コヒ", "コーヒー").target), "GRGR");
    assert.equal(isWritingCorrectionCorrect("きや", "きゃ", null), false);
    assert.equal(isWritingCorrectionCorrect("きて", "きって", null), false);
    assert.equal(isWritingCorrectionCorrect("コヒ", "コーヒー", null), false);
});

test("dakuten stays attached, and kana normalization follows server rules", () => {
    for (const answer of ["し\u3099", "ジ", "ｼﾞ", "「 じ。 」"]) {
        assert.equal(isWritingCorrectionCorrect(answer, "じ", null), true);
        const result = compareWritingAnswer(answer, "じ");
        assert.equal(mask(result.entered), "G");
        assert.equal(mask(result.target), "G");
    }
    assert.equal(mask(compareWritingAnswer("し", "じ").entered), "R");
});

test("correction accepts all server variants and kana-only char_jp", () => {
    assert.equal(isWritingCorrectionCorrect("ハジ", "はし / はじ", "橋"), true);
    assert.equal(isWritingCorrectionCorrect("かいます", "かう、かいます", null), true);
    assert.equal(isWritingCorrectionCorrect("こーひー", "", "コーヒー"), true);
    assert.equal(isWritingCorrectionCorrect("橋", "はし", "橋"), false);
    assert.equal(isWritingCorrectionCorrect(" 。 ", "はし", null), false);
    assert.equal(mask(getWritingComparison("はじ", "はし / はじ", "橋").entered), "GG");
    assert.equal(mask(getWritingComparison("コヒー", "", "コーヒー").target), "GRGG");
});

test("empty answers and missing or extra suffixes retain all symbols", () => {
    assert.equal(mask(compareWritingAnswer("", "そうじする").target), "RRRRR");
    assert.equal(mask(compareWritingAnswer("そうじするよ", "そうじする").entered), "GGGGGR");
    assert.equal(mask(compareWritingAnswer("そうじする", "").entered), "RRRRR");
});

// Exercise the actual component handlers with a minimal hook/JSX host. No DOM
// emulation or additional runner is needed for these state-transition checks.
const writingExercise = (isCorrect = false, isLastWord = true, instruction, handwriting = false, initialSnapshot) => {
    const state = [];
    let cursor = 0;
    let calls = 0;
    let completed = 0;
    let handwritingProps;
    const react = {
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = initial;
            return [
                state[index],
                (value) => {
                    state[index] = typeof value === "function" ? value(state[index]) : value;
                },
            ];
        },
        useRef: () => ({ current: null }),
        useMemo: (factory) => factory(),
        useEffect: () => {},
    };
    const jsx = (type, props) => ({ type, props });
    const component = {};
    vm.runInNewContext(
        ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Quizlet/WritingExercise.tsx"), "utf8"), {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                jsx: ts.JsxEmit.ReactJSX,
            },
        }).outputText,
        {
            exports: component,
            require: (name) => {
                if (name === "react") return react;
                if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
                if (name === "./writingComparison") return exportsObject;
                if (name === "./TrainingSessionHeader" || name.endsWith(".css")) return {};
                throw new Error(`Unexpected import: ${name}`);
            },
        },
    );
    const props = {
        initialSnapshot,
        ...(handwriting
            ? {
                  renderInput: (inputProps) => {
                      handwritingProps = inputProps;
                      return null;
                  },
              }
            : {}),
        instruction,
        words: [{ id: 1, ru: "убираться", word_jp: "そうじする", char_jp: "掃除する", is_correct: false }],
        queue: [1],
        totalWords: 1,
        unresolvedCount: 1,
        incorrectAnswers: 0,
        elapsedSeconds: 0,
        onFinishTraining: () => {},
        onComplete: () => {
            completed++;
        },
        onAnswer: async () => {
            calls++;
            return { is_correct: isCorrect, word_jp: "そうじする", char_jp: "掃除する", isLastWord };
        },
    };
    let tree;
    const render = () => {
        cursor = 0;
        tree = component.default(props);
    };
    const find = (predicate, node = tree) => {
        if (!node || typeof node !== "object") return undefined;
        if (Array.isArray(node)) {
            for (const child of node) {
                const match = find(predicate, child);
                if (match) return match;
            }
        } else {
            if (predicate(node)) return node;
            return find(predicate, node.props?.children ?? null);
        }
    };
    render();
    return {
        handwriting: () => handwritingProps,
        submittedAnswer: () =>
            find((node) => node.props?.symbols)
                ?.props.symbols.map(({ text }) => text)
                .join(""),
        instruction: () => find((node) => node.props?.className === "writing-card-instruction").props.children,
        input: () => find((node) => node.type === "input")?.props,
        next: () => find((node) => node.type === "button" && node.props.type === "button")?.props,
        nextInCorrectionRow: () =>
            Boolean(
                find(
                    (node) => node.type === "button" && node.props.type === "button",
                    find((node) => node.props?.className === "writing-entry-row writing-correction-row") ?? null,
                ),
            ),
        shake: () => find((node) => node.props?.className?.startsWith("writing-input-wrapper")).props.className,
        change(value) {
            if (handwriting) handwritingProps.onChange(value);
            else this.input().onChange({ target: { value } });
            render();
        },
        async submit() {
            find((node) => node.type === "form").props.onSubmit({ preventDefault() {} });
            await new Promise(setImmediate);
            render();
        },
        get calls() {
            return calls;
        },
        get completed() {
            return completed;
        },
    };
};

test("a resumed writing correction retains the first answer and can be completed without submitting it again", async () => {
    const snapshot = {
        answer: "",
        correctionAccepted: false,
        lastAnsweredId: 1,
        feedback: {
            word: { id: 1, ru: "убираться", is_correct: false },
            answer: "そうちする",
            word_jp: "そうじする",
            char_jp: null,
            is_correct: false,
            isLastWord: true,
        },
    };
    const exercise = writingExercise(false, true, undefined, true, snapshot);
    assert.equal(exercise.handwriting().correction, true);
    assert.equal(exercise.handwriting().correctionTargets.join(""), "そうじする");
    exercise.change("そうじする");
    await exercise.submit();
    assert.equal(exercise.handwriting().correctionAccepted, true);
    assert.equal(exercise.calls, 0);
    const accepted = writingExercise(false, true, undefined, true, { ...snapshot, correctionAccepted: true });
    await accepted.submit();
    assert.equal(accepted.completed, 1);
    assert.equal(accepted.calls, 0);
});

test("tracing hints appear only during correction and do not fill mistaken answer slots", async () => {
    const exercise = writingExercise(false, true, undefined, true);
    assert.equal(exercise.handwriting().correctionTargets, null);
    exercise.change("そうちする");
    await exercise.submit();
    assert.equal(exercise.handwriting().correction, true);
    assert.equal(exercise.handwriting().correctionTargets.join(""), "そうじする");
    assert.equal(exercise.handwriting().correctionSlots[2], null);
    assert.equal(exercise.handwriting().value, "");
    exercise.change("そうじする");
    await exercise.submit();
    assert.equal(exercise.handwriting().correctionAccepted, true);
    assert.equal(exercise.handwriting().correctionTargets, null);
});

test("teacher instruction replaces the default and remains visible after checking", async () => {
    assert.equal(writingExercise().instruction(), "переведи");
    const instruction = "Напиши て-форму.\nОбрати внимание на っ.";
    const exercise = writingExercise(false, true, instruction);
    assert.equal(exercise.instruction(), instruction);
    exercise.change("そじする");
    await exercise.submit();
    assert.equal(exercise.instruction(), instruction);
    assert.equal(writingExercise(false, true, "  ").instruction(), "переведи");
});

test("first answer clears the input while preserving feedback and requiring correction", async () => {
    const exercise = writingExercise();
    exercise.change("そうちする");
    await exercise.submit();
    assert.equal(exercise.input().value, "");
    assert.equal(exercise.submittedAnswer(), "そうちする");
    assert.equal(exercise.input()["aria-invalid"], false);
    assert.equal(exercise.input().readOnly, false);
    assert.equal(exercise.next(), undefined);
    assert.equal(exercise.completed, 0);
    const firstShake = exercise.shake();
    exercise.change("そうちする");
    await exercise.submit();
    assert.notEqual(exercise.shake(), firstShake);
    assert.equal(exercise.input()["aria-invalid"], true);
    assert.equal(exercise.input().value, "そうちする");
    assert.equal(exercise.next(), undefined);
    const retryShake = exercise.shake();
    await exercise.submit();
    assert.notEqual(exercise.shake(), retryShake);
    assert.equal(exercise.input().value, "そうちする");
    assert.equal(exercise.calls, 1);
    exercise.change("ソウジスル");
    await exercise.submit();
    assert.equal(exercise.next().disabled, false);
    assert.equal(exercise.nextInCorrectionRow(), true);
    assert.equal(exercise.input().value, "ソウジスル");
    assert.equal(exercise.input().readOnly, true);
    assert.match(exercise.input().className, /is-correct/);
    assert.equal(exercise.input()["aria-invalid"], false);
    assert.equal(exercise.calls, 1); // Correction does not rewrite attempt statistics.
    assert.equal(exercise.completed, 0);
    await exercise.submit();
    assert.equal(exercise.completed, 1);
});

test("first correct answer allows proceeding without a correction", async () => {
    const exercise = writingExercise(true);
    exercise.change("そうじする");
    await exercise.submit();
    assert.equal(exercise.input(), undefined);
    assert.equal(exercise.submittedAnswer(), "そうじする");
    assert.equal(exercise.next().disabled, false);
    exercise.next().onClick();
    assert.equal(exercise.completed, 1);
});

test("correction state resets when advancing to the next word; IME Enter is guarded", async () => {
    const exercise = writingExercise(false, false);
    let prevented = false;
    exercise.input().onKeyDown({
        key: "Enter",
        nativeEvent: { isComposing: true },
        preventDefault() {
            prevented = true;
        },
    });
    assert.equal(prevented, true);
    assert.equal(exercise.calls, 0);
    exercise.change("そじする");
    await exercise.submit();
    exercise.change("そうじする");
    await exercise.submit();
    await exercise.submit();
    assert.equal(exercise.input().value, "");
    assert.equal(exercise.input().readOnly, false);
    assert.equal(exercise.completed, 0);
});
