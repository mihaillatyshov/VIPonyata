import { readKoreanUnit } from "./handwritingUnits";
import { prepareImage } from "./recognition";

export interface HandwritingLanguage {
    id: string;
    label: string;
    unitLabel: string;
    deleteUnitLabel: string;
    prepareImage: typeof prepareImage;
    createWorker: () => Worker;
    readUnit: (text: string) => string | null;
}

// A new language supplies its own preprocessing, worker/decoder and unit rules.
// No target answer is passed to any recognition provider.
export const handwritingLanguages: readonly HandwritingLanguage[] = [
    {
        id: "ko",
        label: "Корейский",
        unitLabel: "слоговой блок",
        deleteUnitLabel: "Удалить последний слог",
        prepareImage,
        createWorker: () => new Worker(new URL("./recognition.worker.ts", import.meta.url), { type: "module" }),
        readUnit: readKoreanUnit,
    },
];

export const getHandwritingLanguage = (id: string) => handwritingLanguages.find((language) => language.id === id);
