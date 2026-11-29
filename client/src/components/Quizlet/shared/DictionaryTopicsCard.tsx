import "./TopicPicker.css";

interface DictionaryTopicsCardProps {
    title: string;
    topics: Array<{ id: number; title: string }>;
    selectedIds: number[];
    wordCounts: ReadonlyMap<number, number>;
    onToggleAll: () => void;
    onToggleTopic: (id: number) => void;
}

const DictionaryTopicsCard = ({
    title,
    topics,
    selectedIds,
    wordCounts,
    onToggleAll,
    onToggleTopic,
}: DictionaryTopicsCardProps) => {
    const selectedCount = topics.filter((topic) => selectedIds.includes(topic.id)).length;
    const allSelected = topics.length > 0 && selectedCount === topics.length;

    return (
        <div className="topic-picker-dictionary">
            <button
                type="button"
                className="topic-picker-dictionary-title"
                aria-label={`Выбрать все топики: ${title}`}
                aria-pressed={allSelected ? true : selectedCount > 0 ? "mixed" : false}
                disabled={topics.length === 0}
                onClick={onToggleAll}
            >
                <i className="bi bi-folder2" aria-hidden="true" />
                <span>{title}</span>
            </button>
            {topics.length === 0 ? (
                <div className="topic-picker-topics-empty">Нет топиков</div>
            ) : (
                <div className="topic-picker-topic-chips">
                    {topics.map((topic) => (
                        <button
                            key={topic.id}
                            type="button"
                            className={`topic-picker-topic-chip${selectedIds.includes(topic.id) ? " is-selected" : ""}`}
                            aria-pressed={selectedIds.includes(topic.id)}
                            onClick={() => onToggleTopic(topic.id)}
                        >
                            <span>{topic.title}</span>
                            <span className="topic-picker-topic-count">
                                (<i className="bi bi-stack" aria-hidden="true" /> {wordCounts.get(topic.id) ?? 0})
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default DictionaryTopicsCard;
