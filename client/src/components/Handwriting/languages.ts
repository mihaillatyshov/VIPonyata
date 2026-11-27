import { readJapaneseUnit, readKoreanUnit } from "./handwritingUnits";
import { prepareJapaneseImage } from "./japaneseRecognition";
import { prepareImage } from "./recognition";

export interface HandwritingLanguage {
    id: string;
    label: string;
    unitLabel: string;
    deleteUnitLabel: string;
    slotLabel: string;
    slotsLabel: string;
    autoRecognize: boolean;
    extraSymbols?: string;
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
        slotLabel: "Слог",
        slotsLabel: "Слоги ответа",
        autoRecognize: true,
        prepareImage,
        createWorker: () => new Worker(new URL("./recognition.worker.ts", import.meta.url), { type: "module" }),
        readUnit: readKoreanUnit,
    },
    {
        id: "ja",
        label: "Японский",
        unitLabel: "символ",
        deleteUnitLabel: "Удалить последний символ",
        slotLabel: "Символ",
        slotsLabel: "Символы ответа",
        autoRecognize: false,
        // These common signs are absent from the released model's 6507 classes.
        extraSymbols: "ぁぃぅぇぉゎゕゖゔァゥォャュョッヮヵヶヴー々〆〇",
        prepareImage: prepareJapaneseImage,
        createWorker: () => new Worker(new URL("./japaneseRecognition.worker.ts", import.meta.url), { type: "module" }),
        readUnit: readJapaneseUnit,
    },
];

export const getHandwritingLanguage = (id: string) => handwritingLanguages.find((language) => language.id === id);
