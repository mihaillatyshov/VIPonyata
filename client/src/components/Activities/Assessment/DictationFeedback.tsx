import { DictationResult, DictationSymbol } from "models/Activity/Items/TAssessmentItems";

function Symbols({ symbols }: { symbols: DictationSymbol[] }) {
    return (
        <div className="form-control dictation-feedback" lang="ja">
            {symbols.map((symbol, index) => (
                <span
                    key={index}
                    className={`dictation-${symbol.status}${/\s/u.test(symbol.text) ? " dictation-space" : ""}`}
                    title={
                        symbol.status === "warning"
                            ? "Пунктуация или пробел: не считается ошибкой"
                            : symbol.status === "error"
                              ? "Расхождение"
                              : undefined
                    }
                >
                    {symbol.text}
                </span>
            ))}
        </div>
    );
}

export default function DictationFeedback({ result }: { result: DictationResult }) {
    return (
        <div className="mt-3" role="status">
            <strong className={result.correct ? "text-success" : "text-danger"}>
                {result.correct ? "Верно!" : "Есть ошибки"}
            </strong>
            <div className="small text-muted mt-2">Твой ответ</div>
            <Symbols symbols={result.entered} />
            <div className="small text-muted mt-2">Правильный ответ</div>
            <Symbols symbols={result.target} />
            {result.target.map((symbol) => symbol.text).join("") !== result.expected && (
                <div className="small mt-2" lang="ja">
                    В скрипте: {result.expected}
                </div>
            )}
            <div className="small text-muted mt-2">
                Красным — ошибки, жёлтым — пунктуация и пробелы без снижения результата.
            </div>
        </div>
    );
}
