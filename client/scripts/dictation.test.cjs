const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

// Exercise the student state transitions and request contract without an audio device.
function harness({ completed = false, preview = false, reject = false, teacher = false, resumed = false } = {}) {
    const slots = [];
    let cursor = 0;
    let data = {
        name: "dictation", url: "/audio.mp3",
        segments: [{ id: "a", startMs: 0, endMs: 1000 }, { id: "b", startMs: 1000, endMs: 2000 }],
        drafts: {}, results: {},
    };
    const result = (answer) => ({ answer, correct: answer === "valid", expected: "valid", entered: [], target: [] });
    if (completed) data.results = { a: result("wrong"), b: result("valid") };
    if (resumed) { data.hints = { a: { answer: "wrong", mistakes_count: 2 } }; data.drafts.a = "wrong"; }
    if (preview || teacher) data.meta_scripts = { a: "script a", b: "script b" };
    const requests = [];
    const hooks = {
        useState(initial) {
            const i = cursor++;
            if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
            return [slots[i], (next) => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }];
        },
        useRef(initial) {
            const i = cursor++;
            if (!(i in slots)) slots[i] = { current: initial };
            return slots[i];
        },
    };
    const exports = {};
    const source = readFileSync(resolve(__dirname, teacher
        ? "../src/components/Activities/Assessment/ProcessingPage/Types/TeacherAssessmentDictation.tsx"
        : "../src/components/Activities/Assessment/Types/StudentAssessmentDictation.tsx"), "utf8");
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports, FormData, Blob, structuredClone,
        fetch: async (url, options) => {
            requests.push({ url, options });
            if (reject) throw new Error("offline");
            return { ok: true, json: async () => ({ filename: "/edited.wav" }) };
        },
        require(name) {
            if (name === "react") return hooks;
            if (name === "libs/TextareaAutosize") return { TextareaAutosize: "textarea" };
            if (name.endsWith("/DictationFeedback")) return { __esModule: true, default: "dictation-feedback", DictationSymbols: "dictation-symbols", DictationMistakeMark: "dictation-mistake-mark" };
            if (name === "react/jsx-runtime") return require(name);
            if (name === "react-router-dom") return { useParams: () => ({ assignmentId: "42" }) };
            if (name.includes("dictationUtils")) return { dictationTime: String };
            if (name.includes("dictationAudioEdit")) {
                const editExports = {};
                vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Activities/Assessment/dictationAudioEdit.ts"), "utf8"), {
                    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
                }).outputText, { exports: editExports });
                return editExports;
            }
            if (name.includes("dictationScript")) {
                const scriptExports = {};
                vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Activities/Assessment/dictationScript.ts"), "utf8"), {
                    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
                }).outputText, { exports: scriptExports });
                return scriptExports;
            }
            if (name === "libs/Status") return { LoadStatus: { DONE: "done", NONE: "none" } };
            if (name.includes("StudentAssessmentTaskContext")) return { useSetAssessmentTaskData: () => ({ data: next }) => { data = next; } };
            if (name.includes("ServerAPI")) return {
                AjaxPost: async (request) => {
                    requests.push(request);
                    if (reject) throw new Error("offline");
                    if (!request.body.reveal && request.body.answer !== "valid") return { hint: { answer: request.body.answer, mistakes_count: 2 } };
                    return { result: result(request.body.answer) };
                },
                getApiErrorMessage: (_, fallback) => fallback,
            };
            return { default: function Child() {} };
        },
    });
    const render = () => { cursor = 0; return exports.default({ data, taskId: 3, taskUUID: "test", onChangeTask: next => { data = next; } }); };
    return { render, requests, data: () => data };
}

function nodes(tree, predicate) {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}
const button = (tree, text) => nodes(tree, node => node.type === "button" && JSON.stringify(node.props.children).includes(text))[0];
const textarea = tree => nodes(tree, node => node.type === "textarea")[0];

test("first check shows only a count, second reveals feedback, and next clears the field", async () => {
    const h = harness();
    textarea(h.render()).props.onChange({ target: { value: "wrong" } });
    button(h.render(), "Проверить").props.onClick();
    await new Promise(setImmediate);
    const hint = h.render();
    assert.equal(button(hint, "Далее"), undefined);
    assert.equal(textarea(hint).props.disabled, false);
    assert.equal(h.data().hints.a.mistakes_count, 2);
    assert.equal(Object.keys(h.data().results).length, 0);
    assert.equal(nodes(hint, node => !!node.props?.result).length, 0);
    button(hint, "Проверить").props.onClick();
    await new Promise(setImmediate);
    const checked = h.render();
    assert.ok(button(checked, "Далее"));
    assert.equal(textarea(checked), undefined);
    assert.equal(nodes(checked, node => node.type === "dictation-feedback").length, 1);
    assert.equal(nodes(checked, node => node.type === "dictation-feedback")[0].props.inlineAnswer, true);
    button(checked, "Далее").props.onClick();
    assert.equal(textarea(h.render()).props.defaultValue, "");
    assert.equal(h.data().results.a.correct, false);
    assert.equal(h.requests[0].url, "/api/dictation/check");
    assert.equal(h.requests[0].body.kind, "homework");
    assert.equal(h.requests[0].body.activityId, 42);
    assert.equal(h.requests[0].body.taskId, 3);
    assert.equal(h.requests[0].body.reveal, false);
    assert.equal(h.requests[1].body.reveal, true);
});

test("correct first answer completes with one check and allows the next sentence", async () => {
    const h = harness();
    textarea(h.render()).props.onChange({ target: { value: "valid" } });
    button(h.render(), "Проверить").props.onClick();
    await new Promise(setImmediate);
    const checked = h.render();
    assert.equal(h.requests.length, 1);
    assert.equal(button(checked, "Проверить"), undefined);
    assert.ok(button(checked, "Далее"));
    assert.equal(h.data().results.a.correct, true);
    assert.equal(nodes(checked, node => node.type === "dictation-feedback")[0].props.result.correct, true);
    button(checked, "Далее").props.onClick();
    assert.equal(textarea(h.render()).props.defaultValue, "");
});

test("completed dictation has no repeat or next buttons and preserves the results", () => {
    const h = harness({ completed: true });
    const original = JSON.stringify(h.data().results);
    assert.equal(button(h.render(), "Повторить"), undefined);
    assert.equal(h.requests.length, 0);
    assert.equal(JSON.stringify(h.data().results), original);
    assert.equal(button(h.render(), "Результат"), undefined);
    assert.equal(button(h.render(), "Далее"), undefined);
    assert.equal(textarea(h.render()), undefined);
});

test("teacher preview uses its own check endpoint", async () => {
    const h = harness({ preview: true });
    textarea(h.render()).props.onChange({ target: { value: "valid" } });
    button(h.render(), "Проверить").props.onClick();
    await new Promise(setImmediate);
    assert.equal(h.requests[0].url, "/api/dictation/preview");
    assert.equal(h.requests[0].body.script, "script a");
});

test("a saved first check resumes with an editable answer and the next check reveals feedback", async () => {
    const h = harness({ resumed: true });
    assert.equal(textarea(h.render()).props.disabled, false);
    textarea(h.render()).props.onChange({ target: { value: "valid" } });
    button(h.render(), "Проверить").props.onClick();
    await new Promise(setImmediate);
    assert.equal(h.requests[0].body.reveal, true);
    assert.equal(h.requests[0].body.answer, "valid");
    assert.ok(button(h.render(), "Далее"));
});

test("a failed request keeps the answer editable and does not allow proceeding", async () => {
    const h = harness({ reject: true });
    textarea(h.render()).props.onChange({ target: { value: "answer" } });
    button(h.render(), "Проверить").props.onClick();
    await new Promise(setImmediate);
    assert.equal(button(h.render(), "Далее"), undefined);
    assert.equal(textarea(h.render()).props.disabled, false);
    assert.equal(textarea(h.render()).props.defaultValue, "answer");
    assert.equal(Object.keys(h.data().results).length, 0);
});

test("Japanese composition does not submit an answer on Enter", () => {
    const h = harness();
    textarea(h.render()).props.onChange({ target: { value: "answer" } });
    textarea(h.render()).props.onKeyDown({ key: "Enter", ctrlKey: true, nativeEvent: { isComposing: true } });
    assert.equal(h.requests.length, 0);
});

test("Japanese composition keeps the browser buffer until conversion is committed", () => {
    const h = harness({ resumed: true });
    const field = textarea(h.render());
    assert.equal(field.props.value, undefined);
    assert.equal(field.props.defaultValue, "wrong");
    field.props.onCompositionStart();
    field.props.onChange({ target: { value: "あしt" } });
    assert.equal(h.data().drafts.a, "wrong");
    // Some browsers clear native isComposing before the confirmation keydown.
    field.props.onKeyDown({ key: "Enter", ctrlKey: true, nativeEvent: { isComposing: false } });
    button(h.render(), "Проверить").props.onClick();
    assert.equal(h.requests.length, 0);
    field.props.onCompositionEnd({ currentTarget: { value: "明日" } });
    assert.equal(h.data().drafts.a, "明日");
    assert.equal(textarea(h.render()).key, field.key);
});

test("teacher row play immediately plays its segment through the existing player", () => {
    const h = harness({ teacher: true });
    const tree = h.render();
    const players = nodes(tree, node => node.props?.controlsRef);
    assert.equal(players.length, 1);
    const played = [];
    players[0].props.controlsRef.current = { playSegment: segment => played.push(segment) };
    nodes(tree, node => node.type === "button" && node.props["aria-label"] === "Прослушать предложение 2")[0].props.onClick();
    assert.deepEqual(played, [h.data().segments[1]]);
    assert.equal(nodes(h.render(), node => node.props?.url === "/audio.mp3").length, 1);
    assert.equal(JSON.stringify(h.render()).includes("Прослушивание фрагмента"), false);
});

test("teacher saves edited audio with remapped sentences and undo restores the original file and scripts", async () => {
    const h = harness({ teacher: true });
    const original = JSON.stringify(h.data());
    const player = nodes(h.render(), node => node.props?.onEditAudio)[0];
    await player.props.onEditAudio(new Blob(["wav"], { type: "audio/wav" }), 500, 1500, true);
    assert.equal(h.requests[0].url, "/api/upload/audio");
    assert.equal(h.requests[0].options.body.get("file").name, "dictation.wav");
    assert.equal(h.data().url, "/edited.wav");
    assert.equal(h.data().segments[0].endMs, 500);
    assert.equal(h.data().segments[1].startMs, 500);
    assert.equal(h.data().meta_scripts.b, "script b");
    button(h.render(), "Отменить изменение разметки").props.onClick();
    assert.equal(JSON.stringify(h.data()), original);
});

test("failed edited-audio upload preserves the original exercise", async () => {
    const h = harness({ teacher: true, reject: true });
    const original = JSON.stringify(h.data());
    await nodes(h.render(), node => node.props?.onEditAudio)[0].props.onEditAudio(new Blob(["wav"]), 0, 1000, true);
    assert.equal(JSON.stringify(h.data()), original);
    assert.ok(nodes(h.render(), node => node.props?.role === "alert").length);
});

test("teacher uses a single annotated editor without a separate reading preview", () => {
    const h = harness({ teacher: true });
    h.data().meta_scripts.a = "<ruby>猫<rt>ねこ</rt></ruby>です";
    let tree = h.render();
    const field = nodes(tree, node => node.props.label === "Скрипт предложения 1")[0];
    assert.equal(field.props.value, "<ruby>猫<rt>ねこ</rt></ruby>です");
    assert.equal(JSON.stringify(tree).includes("С чтениями:"), false);
    field.props.onChange("<ruby>猫<rt>ねこ</rt></ruby>でした");
    assert.equal(h.data().meta_scripts.a, "<ruby>猫<rt>ねこ</rt></ruby>でした");
    tree = h.render();
    nodes(tree, node => node.props.label === "Скрипт предложения 1")[0].props.onChange("<ruby>猫<rt>ネコ</rt></ruby>でした");
    assert.equal(h.data().meta_scripts.a, "<ruby>猫<rt>ネコ</rt></ruby>でした");
});

test("fragment playback preserves pitch, uses only its range, and stops when changing sentences", async () => {
    const slots = [], effects = [], calls = [];
    const playerWindow = new EventTarget();
    let cursor = 0;
    const hooks = {
        useRef(value) { const i = cursor++; if (!(i in slots)) slots[i] = { current: value }; return slots[i]; },
        useState(value) { const i = cursor++; if (!(i in slots)) slots[i] = value; return [slots[i], next => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }]; },
        useEffect(effect, deps) {
            const i = cursor++;
            if (!slots[i] || deps.some((value, j) => !Object.is(value, slots[i].deps[j]))) {
                const previous = slots[i];
                slots[i] = { deps };
                effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = effect(); });
            }
        },
        useImperativeHandle(ref, create) { cursor++; if (ref) ref.current = create(); },
        useMemo(create) { cursor++; return create(); },
    };
    class AudioContext {
        currentTime = 0;
        state = "running";
        destination = {};
        async resume() {}
        async close() { this.state = "closed"; }
        async decodeAudioData() { return { duration: 10, sampleRate: 1000, length: 10000, numberOfChannels: 1, getChannelData: () => new Float32Array(10000) }; }
        createBufferSource() {
            return { connect() {}, disconnect() {}, playbackRate: { value: 1 },
                start: (...args) => calls.push(["start", ...args]), stop: () => calls.push(["stop"]) };
        }
    }
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Activities/Assessment/DictationAudio.tsx"), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports, AudioContext, AbortController, Blob, URL, CustomEvent, window: playerWindow,
        fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }),
        requestAnimationFrame: () => 1, cancelAnimationFrame() {},
        require(name) {
            if (name === "react") return hooks;
            if (name === "react/jsx-runtime") return require(name);
            if (name.includes("dictationUtils")) return { dictationTime: String };
            if (name.includes("dictationClip")) {
                const clipExports = {};
                vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, "../src/components/Activities/Assessment/dictationClip.ts"), "utf8"), {
                    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
                }).outputText, { exports: clipExports, Blob });
                return clipExports;
            }
            return {};
        },
    });
    const media = { duration: 10, currentTime: 0, paused: true, preservesPitch: false, playbackRate: 1,
        pause() { this.paused = true; calls.push(["pause"]); },
        async play() { this.paused = false; calls.push(["play", this.src, this.currentTime]); } };
    const controlsRef = { current: null };
    const render = range => {
        cursor = 0;
        const tree = exports.default({ url: "/audio.mp3", range, controlsRef, editing: !range,
            segments: [{ id: "first", startMs: 0, endMs: 4000 }, { id: "second", startMs: 4000, endMs: 10000 }],
            onRemove: index => calls.push(["remove", index]),
            onEditAudio: async () => {},
        });
        nodes(tree, node => node.type === "audio")[0].props.ref.current = media;
        while (effects.length) effects.shift()();
        return tree;
    };
    const range = { id: "a", startMs: 2500, endMs: 4750 };
    let tree = render(range);
    nodes(tree, node => node.type === "audio")[0].props.onLoadedMetadata();
    await new Promise(setImmediate);
    tree = render(range);
    const play = nodes(tree, node => node.type === "button" && node.props["aria-label"] === "Воспроизвести")[0];
    assert.equal(play.props.disabled, false);
    play.props.onClick();
    await new Promise(setImmediate);
    assert.equal(calls.at(-1)[0], "play");
    assert.ok(media.src.startsWith("blob:"));
    assert.equal(media.currentTime, 0);
    assert.equal(media.preservesPitch, true);
    const clipBytes = await (await fetch(media.src)).arrayBuffer();
    const header = new DataView(clipBytes);
    assert.equal(header.getUint32(24, true), 1000);
    assert.equal(header.getUint32(40, true) / 2 / 1000, 2.25);
    const speedSlider = nodes(render(range), node => node.type === "input" && node.props["aria-label"] === "Скорость воспроизведения")[0];
    assert.equal(speedSlider.props.type, "range");
    assert.equal(speedSlider.props.min, 0.5);
    assert.equal(speedSlider.props.max, 2);
    assert.equal(speedSlider.props.step, 0.01);
    speedSlider.props.onChange({ target: { value: "0.5" } });
    assert.equal(media.playbackRate, 0.5);
    assert.equal(media.preservesPitch, true);
    render({ id: "b", startMs: 4750, endMs: 6000 });
    assert.deepEqual(calls.at(-1), ["pause"]);
    assert.equal(media.currentTime, 4.75);
    // The editor keeps the full timeline, but row play schedules just the requested segment.
    render(undefined);
    controlsRef.current.playSegment(range);
    await new Promise(setImmediate);
    assert.equal(calls.at(-1)[0], "play");
    assert.equal(media.currentTime, 0);
    assert.equal(media.playbackRate, 0.5);
    assert.equal(media.preservesPitch, true);
    const editor = render(undefined);
    nodes(editor, node => node.type === "button" && node.props["aria-label"] === "Вперёд на 0,5 секунды")[0].props.onClick();
    assert.equal(media.currentTime, 0.5);
    nodes(render(undefined), node => node.type === "button" && node.props["aria-label"] === "Граница предложений 1 и 2")[0].props.onFocus();
    nodes(render(undefined), node => node.type === "button" && node.props["aria-label"] === "Удалить выбранный маркер")[0].props.onClick();
    assert.deepEqual(calls.at(-1), ["remove", 0]);
    nodes(render(undefined), node => node.type === "button" && node.props["aria-label"] === "Обрезать")[0].props.onClick();
    const cropping = render(undefined);
    const close = nodes(cropping, node => node.type === "button" && node.props["aria-label"] === "Закрыть обрезку")[0];
    assert.equal(close.props["aria-keyshortcuts"], "Escape");
    const escape = new Event("keydown", { cancelable: true });
    Object.defineProperty(escape, "key", { value: "Escape" });
    playerWindow.dispatchEvent(escape);
    assert.equal(escape.defaultPrevented, true);
    assert.equal(nodes(render(undefined), node => node.props?.["aria-label"] === "Закрыть обрезку").length, 0);
});
