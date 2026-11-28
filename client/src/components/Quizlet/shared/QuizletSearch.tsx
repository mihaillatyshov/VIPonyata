const QuizletSearch = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <div className="quizlet-search">
        <i className="bi bi-search" aria-hidden="true" />
        <input
            type="search"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Найти тему или слово..."
            aria-label="Найти тему или слово"
        />
        {value && (
            <button type="button" onClick={() => onChange("")} aria-label="Очистить поиск">
                <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
        )}
    </div>
);

export default QuizletSearch;
