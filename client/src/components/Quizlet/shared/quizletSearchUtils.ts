import { TQuizletCatalog } from "api/quizlet";
import { TQuizletWord } from "models/TQuizlet";

export const matchesQuizletSearch = (query: string, values: Array<string | null | undefined>) => {
    const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/ё/g, "е");
    const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
    const text = normalize(values.filter(Boolean).join(" "));
    return terms.every((term) => text.includes(term));
};

export const getQuizletWordSearchText = (words: TQuizletWord[]) =>
    words.flatMap((word) => [word.ru, word.char_jp, word.word_jp]);

export const getCatalogSearchText = (catalog: TQuizletCatalog, topicIds: Set<number>) => {
    const wordIds = new Set(
        catalog.subgroup_words.filter((link) => topicIds.has(link.subgroup_id)).map((link) => link.word_id),
    );
    return [
        ...catalog.subgroups.filter((topic) => topicIds.has(topic.id)).map((topic) => topic.title),
        ...getQuizletWordSearchText(catalog.words.filter((word) => wordIds.has(word.id))),
    ];
};
