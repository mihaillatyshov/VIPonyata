import { DictationResult, DictationSymbol } from "models/Activity/Items/TAssessmentItems";

import { dictationDisplayParts } from "./dictationScript";

export function DictationMistakeMark() {
    return (
        <svg className="dictation-mistake-mark" viewBox="0 0 32 32" role="img" aria-label="Ответ содержит ошибки">
            <circle cx="16" cy="16" r="15" fill="currentColor" fillOpacity="0.1" />
            <path
                d="M11 11L21 21M21 11L11 21"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                pathLength="1"
            />
        </svg>
    );
}

function DictationSuccessMark() {
    return (
        <svg className="dictation-success-mark" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="15" />
            <path
                d="M9.5 16.2L13.8 20.5L22.5 11.7"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength="1"
            />
        </svg>
    );
}

export function DictationSymbols({
    symbols,
    label,
    target = false,
    highlightErrorsOnly = false,
    script,
}: {
    symbols: DictationSymbol[];
    label?: string;
    target?: boolean;
    highlightErrorsOnly?: boolean;
    script?: string;
}) {
    const renderedSymbols = symbols.map((symbol, index) => (
        <span
            key={index}
            className={`dictation-${symbol.status}${symbol.missing ? " dictation-missing" : /\s/u.test(symbol.text) ? " dictation-space" : ""}${!target && symbol.extra ? " dictation-extra" : ""}`}
            aria-label={symbol.missing ? "Пропущен символ" : undefined}
            title={
                symbol.missing
                    ? "Пропущен символ"
                    : symbol.extra
                      ? symbol.status === "warning"
                          ? "Лишняя пунктуация или пробел: не считается ошибкой"
                          : "Лишний символ"
                      : symbol.status === "warning"
                        ? "Пунктуация или пробел: не считается ошибкой"
                        : symbol.status === "error"
                          ? "Расхождение"
                          : undefined
            }
        >
            {symbol.missing ? "＿" : symbol.text}
        </span>
    ));
    const parts = script ? dictationDisplayParts(script) : [];
    const matchesSymbols =
        parts.map((part) => part.base.normalize("NFKC")).join("") === symbols.map((symbol) => symbol.text).join("");
    let offset = 0;
    return (
        <div
            className={`form-control dictation-feedback dictation-feedback--${target ? "target" : "entered"}${highlightErrorsOnly ? " dictation-feedback--errors-only" : ""}`}
            lang="ja"
            role="textbox"
            aria-readonly="true"
            aria-label={label}
            tabIndex={0}
        >
            {target && script && matchesSymbols
                ? parts.map((part, index) => {
                      const length = Array.from(part.base.normalize("NFKC")).length;
                      const base = renderedSymbols.slice(offset, offset + length);
                      offset += length;
                      return part.reading ? (
                          <ruby key={index}>
                              {base}
                              <rt>{part.reading}</rt>
                          </ruby>
                      ) : (
                          <span key={index}>{base}</span>
                      );
                  })
                : renderedSymbols}
        </div>
    );
}

export default function DictationFeedback({
    result,
    inlineAnswer = false,
    compact = false,
}: {
    result: DictationResult;
    inlineAnswer?: boolean;
    compact?: boolean;
}) {
    return (
        <div className={`dictation-review${compact ? " dictation-review--compact" : ""}`} role="status">
            {!inlineAnswer && !compact && <div className="small text-muted mb-2">Твой ответ</div>}
            <fieldset className="dictation-answer-result">
                <legend
                    className={`dictation-answer-status ${result.correct ? "dictation-success" : "dictation-answer-status--error"}`}
                >
                    {result.correct ? <DictationSuccessMark /> : <DictationMistakeMark />}
                    <strong>{result.correct ? "Верно!" : "Есть ошибки"}</strong>
                </legend>
                <DictationSymbols symbols={result.entered} label="Твой ответ" />
            </fieldset>
            {!compact && <hr className="dictation-review-separator" />}
            <div className="dictation-correct-label">
                <DictationSuccessMark />
                <span>Правильный ответ</span>
            </div>
            <DictationSymbols
                symbols={result.target}
                label="Правильный ответ"
                target
                script={result.target_script}
                highlightErrorsOnly={!result.correct}
            />
            {!compact && (
                <div className="dictation-color-legend" aria-label="Обозначения подсветки">
                    <span>
                        <i className="dictation-color-swatch dictation-color-swatch--error" aria-hidden="true" />
                        ошибки и пропуски
                    </span>
                    <span>
                        <i className="dictation-color-swatch dictation-color-swatch--correct" aria-hidden="true" />
                        правильный ответ
                    </span>
                    <span>
                        <i className="dictation-color-swatch dictation-color-swatch--warning" aria-hidden="true" />
                        пунктуация без снижения результата
                    </span>
                </div>
            )}
        </div>
    );
}
