import { useState } from "react";

const WordPreview = ({ words }: { words: string[] }) => {
    const [seed] = useState(() => Math.floor(Math.random() * 0x7fffffff));
    const rank = (word: string) => {
        let hash = seed;
        for (const char of word) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
        return hash >>> 0;
    };
    const preview = [...new Set(words.map((word) => word.trim()).filter(Boolean))]
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, 3)
        .join(" · ");

    return (
        <div className="quizlet-catalog-card__accent" title={preview || undefined}>
            <span>{preview}</span>
        </div>
    );
};

export default WordPreview;
