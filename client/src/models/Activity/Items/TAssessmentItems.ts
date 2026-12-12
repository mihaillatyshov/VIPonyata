export enum TAssessmentTaskName {
    TEXT = "text",
    TEST_SINGLE = "test_single",
    TEST_MULTI = "test_multi",
    FIND_PAIR = "find_pair",
    CREATE_SENTENCE = "create_sentence",
    FILL_SPACES_EXISTS = "fill_spaces_exists",
    FILL_SPACES_BY_HAND = "fill_spaces_by_hand",
    CLASSIFICATION = "classification",
    SENTENCE_ORDER = "sentence_order",
    OPEN_QUESTION = "open_question",
    IMG = "img",
    AUDIO = "audio",
    DICTATION = "dictation",
    BLOCK_BEGIN = "block_begin",
    BLOCK_END = "block_end",
}

export interface TAssessmentItemBase {
    name: TAssessmentTaskName;
    meta_task_id?: string;
}

export interface TAssessmentCheckedItemBase {
    mistakes_count: number;
    cheked: boolean;
}

export const ASSESSMENT_IMG_SIZES = ["small", "medium", "large"] as const;
export type TAssessmentImgSize = (typeof ASSESSMENT_IMG_SIZES)[number];

export const ASSESSMENT_TASK_IMAGE_SIZES = ["tiny", "small", "medium"] as const;
export type TAssessmentTaskImageSize = (typeof ASSESSMENT_TASK_IMAGE_SIZES)[number];

export const ASSESSMENT_TASK_IMAGE_POSITIONS = ["top", "bottom", "left", "right"] as const;
export type TAssessmentTaskImagePosition = (typeof ASSESSMENT_TASK_IMAGE_POSITIONS)[number];

export const ASSESSMENT_IMG_TEXT_POSITIONS = ASSESSMENT_TASK_IMAGE_POSITIONS;
export type TAssessmentImgTextPosition = TAssessmentTaskImagePosition;

export const DEFAULT_ASSESSMENT_IMG_SIZE: TAssessmentImgSize = "large";
export const DEFAULT_ASSESSMENT_IMG_TEXT_POSITION: TAssessmentImgTextPosition = "top";
export const DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE: TAssessmentTaskImageSize = "tiny";
export const DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION: TAssessmentTaskImagePosition = "right";

export interface TAssessmentTaskImageAttachment {
    image?: string;
    imageSize?: TAssessmentTaskImageSize;
    imagePosition?: TAssessmentTaskImagePosition;
}

// * ==================================================================================================================
// * ========== Text ==================================================================================================
// * ==================================================================================================================
interface TAssessmentTextBase extends TAssessmentItemBase {
    name: TAssessmentTaskName.TEXT;
    text: string;
}
export type TAssessmentText = TAssessmentTextBase;
export type TTeacherAssessmentText = TAssessmentTextBase;
export type TAssessmentCheckedText = TAssessmentCheckedItemBase;
export type TAssessmentDoneTryText = TAssessmentText & TTeacherAssessmentText;

// * ==================================================================================================================
// * ========== TestSingle ============================================================================================
// * ==================================================================================================================
interface TAssessmentTestSingleBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.TEST_SINGLE;
    options: string[];
    question: string;
}
export interface TAssessmentTestSingle extends TAssessmentTestSingleBase {
    answer: number | null;
}
export interface TTeacherAssessmentTestSingle extends TAssessmentTestSingleBase {
    meta_answer: number | null;
}
export interface TAssessmentCheckedTestSingle extends TAssessmentCheckedItemBase {
    mistake_answer: number | null;
}
export type TAssessmentDoneTryTestSingle = TAssessmentTestSingle & TTeacherAssessmentTestSingle;

// * ==================================================================================================================
// * ========== TestMulti =============================================================================================
// * ==================================================================================================================
interface TAssessmentTestMultiBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.TEST_MULTI;
    options: string[];
    question: string;
}
export interface TAssessmentTestMulti extends TAssessmentTestMultiBase {
    answers: number[];
}
export interface TTeacherAssessmentTestMulti extends TAssessmentTestMultiBase {
    meta_answers: number[];
}
export interface TAssessmentCheckedTestMulti extends TAssessmentCheckedItemBase {
    mistake_answers: number[];
}
export type TAssessmentDoneTryTestMulti = TAssessmentTestMulti & TTeacherAssessmentTestMulti;

// * ==================================================================================================================
// * ========== FindPair ==============================================================================================
// * ==================================================================================================================
interface TAssessmentFindPairBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.FIND_PAIR;
}
export interface TAssessmentFindPair extends TAssessmentFindPairBase {
    first: string[];
    second: string[];
    pars_created: number;
}
export interface TTeacherAssessmentFindPair extends TAssessmentFindPairBase {
    meta_first: string[];
    meta_second: string[];
}
export interface TAssessmentCheckedFindPair extends TAssessmentCheckedItemBase {
    mistake_lines: number[];
}
export type TAssessmentDoneTryFindPair = TAssessmentFindPair & TTeacherAssessmentFindPair;

// * ==================================================================================================================
// * ========== CreateSentence ========================================================================================
// * ==================================================================================================================
interface TAssessmentCreateSentenceBase extends TAssessmentItemBase {
    name: TAssessmentTaskName.CREATE_SENTENCE;
}
export interface TAssessmentCreateSentence extends TAssessmentCreateSentenceBase {
    parts: string[];
    answers?: (string | null)[];
    inputs?: string[];
}
export interface TTeacherAssessmentCreateSentence extends TAssessmentCreateSentenceBase {
    meta_parts: string[];
}
export interface TAssessmentCheckedCreateSentence extends TAssessmentCheckedItemBase {
    mistake_parts: number[];
}
export type TAssessmentDoneTryCreateSentence = TAssessmentCreateSentence & TTeacherAssessmentCreateSentence;

// * ==================================================================================================================
// * ========== FillSpacesExists ======================================================================================
// * ==================================================================================================================
export const TAssessmentFillSpacesExistsEmpty = "Пусто";

interface TAssessmentFillSpacesExistsBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.FILL_SPACES_EXISTS;
    separates: string[];
}
export interface TAssessmentFillSpacesExists extends TAssessmentFillSpacesExistsBase {
    answers: (string | null)[];
    inputs: string[];
}
export interface TTeacherAssessmentFillSpacesExists extends TAssessmentFillSpacesExistsBase {
    meta_answers: string[];
    meta_extra_words: string[];
}
export interface TAssessmentCheckedFillSpacesExists extends TAssessmentCheckedItemBase {
    mistake_answers: number[];
}
export type TAssessmentDoneTryFillSpacesExists = TAssessmentFillSpacesExists & TTeacherAssessmentFillSpacesExists;

// * ==================================================================================================================
// * ========== FillSpacesByHand ======================================================================================
// * ==================================================================================================================
interface TAssessmentFillSpacesByHandBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.FILL_SPACES_BY_HAND;
    separates: string[];
}
export interface TAssessmentFillSpacesByHand extends TAssessmentFillSpacesByHandBase {
    answers: string[];
}
export interface TTeacherAssessmentFillSpacesByHand extends TAssessmentFillSpacesByHandBase {
    meta_answers: string[];
}
export interface TAssessmentCheckedFillSpacesByHand extends TAssessmentCheckedItemBase {
    mistake_answers: number[];
}
export type TAssessmentDoneTryFillSpacesByHand = TAssessmentFillSpacesByHand & TTeacherAssessmentFillSpacesByHand;

// * ==================================================================================================================
// * ========== Classification ========================================================================================
// * ==================================================================================================================
interface TAssessmentClassificationBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.CLASSIFICATION;
    inputs: string[];
    titles: string[];
}
export interface TAssessmentClassification extends TAssessmentClassificationBase {
    answers: string[][];
}
export interface TTeacherAssessmentClassification extends TAssessmentClassificationBase {
    meta_answers: string[][];
}
export interface TAssessmentCheckedClassification extends TAssessmentCheckedItemBase {
    mistake_answers: number[][];
}
export type TAssessmentDoneTryClassification = TAssessmentClassification & TTeacherAssessmentClassification;

// * ==================================================================================================================
// * ========== SentenceOrder =========================================================================================
// * ==================================================================================================================
interface TAssessmentSentenceOrderBase extends TAssessmentItemBase {
    name: TAssessmentTaskName.SENTENCE_ORDER;
}
export interface TAssessmentSentenceOrder extends TAssessmentSentenceOrderBase {
    parts: string[];
}
export interface TTeacherAssessmentSentenceOrder extends TAssessmentSentenceOrderBase {
    meta_parts: string[];
}
export interface TAssessmentCheckedSentenceOrder extends TAssessmentCheckedItemBase {
    mistake_parts: number[];
}
export type TAssessmentDoneTrySentenceOrder = TAssessmentSentenceOrder & TTeacherAssessmentSentenceOrder;

// * ==================================================================================================================
// * ========== OpenQuestion ==========================================================================================
// * ==================================================================================================================
interface TAssessmentOpenQuestionBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.OPEN_QUESTION;
    question: string;
}
export interface TAssessmentOpenQuestion extends TAssessmentOpenQuestionBase {
    answer: string;
}
export interface TTeacherAssessmentOpenQuestion extends TAssessmentOpenQuestionBase {
    meta_answer: string;
}
export type TAssessmentCheckedOpenQuestion = TAssessmentCheckedItemBase;
export type TAssessmentDoneTryOpenQuestion = TAssessmentOpenQuestion & TTeacherAssessmentOpenQuestion;

// * ==================================================================================================================
// * ========== Img ===================================================================================================
// * ==================================================================================================================
interface TAssessmentImgBase extends TAssessmentItemBase {
    name: TAssessmentTaskName.IMG;
    description?: string | null;
    url: string;
    imageSize?: TAssessmentImgSize;
    textPosition?: TAssessmentImgTextPosition;
}
export type TAssessmentImg = TAssessmentImgBase;
export type TTeacherAssessmentImg = TAssessmentImgBase;
export type TAssessmentCheckedImg = TAssessmentCheckedItemBase;
export type TAssessmentDoneTryImg = TAssessmentImg & TTeacherAssessmentImg;

// * ==================================================================================================================
// * ========== Audio =================================================================================================
// * ==================================================================================================================
interface TAssessmentAudioBase extends TAssessmentItemBase, TAssessmentTaskImageAttachment {
    name: TAssessmentTaskName.AUDIO;
    description?: string | null;
    url: string;
}
export type TAssessmentAudio = TAssessmentAudioBase;
export type TTeacherAssessmentAudio = TAssessmentAudioBase;
export type TAssessmentCheckedAudio = TAssessmentCheckedItemBase;
export type TAssessmentDoneTryAudio = TAssessmentAudio & TTeacherAssessmentAudio;

// * ==================================================================================================================
// * ========== BlockBegin ============================================================================================
// * ==================================================================================================================
interface TAssessmentBlockBeginBase extends TAssessmentItemBase {
    name: TAssessmentTaskName.BLOCK_BEGIN;
}
export type TAssessmentBlockBegin = TAssessmentBlockBeginBase;
export type TTeacherAssessmentBlockBegin = TAssessmentBlockBeginBase;
export type TAssessmentCheckedBlockBegin = TAssessmentCheckedItemBase;
export type TAssessmentDoneTryBlockBegin = TAssessmentBlockBegin & TTeacherAssessmentBlockBegin;

// * ==================================================================================================================
// * ========== BlockEnd ============================================================================================
// * ==================================================================================================================
interface TAssessmentBlockEndBase extends TAssessmentItemBase {
    name: TAssessmentTaskName.BLOCK_END;
}
export type TAssessmentBlockEnd = TAssessmentBlockEndBase;
export type TTeacherAssessmentBlockEnd = TAssessmentBlockEndBase;
export type TAssessmentCheckedBlockEnd = TAssessmentCheckedItemBase;
export type TAssessmentDoneTryBlockEnd = TAssessmentBlockEnd & TTeacherAssessmentBlockEnd;

// * ==================================================================================================================
// * ========== Combinations ==========================================================================================
// * ==================================================================================================================
export interface DictationSegment {
    id: string;
    startMs: number;
    endMs: number;
}
export interface DictationSymbol {
    text: string;
    status: "correct" | "warning" | "error";
    missing?: boolean;
    extra?: boolean;
}
export interface DictationResult {
    correction?: DictationResult;
    correct: boolean;
    answer: string;
    expected: string;
    target_script?: string;
    entered: DictationSymbol[];
    target: DictationSymbol[];
}
export interface DictationHint {
    answer: string;
    mistakes_count: number;
}
export interface TAssessmentDictation extends TAssessmentItemBase {
    name: TAssessmentTaskName.DICTATION;
    url: string;
    segments: DictationSegment[];
    drafts: Record<string, string>;
    hints?: Record<string, DictationHint>;
    results: Record<string, DictationResult>;
}
export interface TTeacherAssessmentDictation extends TAssessmentItemBase {
    audioName?: string;
    name: TAssessmentTaskName.DICTATION;
    url: string;
    segments: DictationSegment[];
    meta_scripts: Record<string, string>;
}
export type TAssessmentDoneTryDictation = TAssessmentDictation & TTeacherAssessmentDictation;

export interface TGetAssessmentStudentTypeByName {
    [TAssessmentTaskName.TEXT]: TAssessmentText;
    [TAssessmentTaskName.TEST_SINGLE]: TAssessmentTestSingle;
    [TAssessmentTaskName.TEST_MULTI]: TAssessmentTestMulti;
    [TAssessmentTaskName.FIND_PAIR]: TAssessmentFindPair;
    [TAssessmentTaskName.CREATE_SENTENCE]: TAssessmentCreateSentence;
    [TAssessmentTaskName.FILL_SPACES_EXISTS]: TAssessmentFillSpacesExists;
    [TAssessmentTaskName.FILL_SPACES_BY_HAND]: TAssessmentFillSpacesByHand;
    [TAssessmentTaskName.CLASSIFICATION]: TAssessmentClassification;
    [TAssessmentTaskName.SENTENCE_ORDER]: TAssessmentSentenceOrder;
    [TAssessmentTaskName.OPEN_QUESTION]: TAssessmentOpenQuestion;
    [TAssessmentTaskName.IMG]: TAssessmentImg;
    [TAssessmentTaskName.AUDIO]: TAssessmentAudio;
    [TAssessmentTaskName.DICTATION]: TAssessmentDictation;
    [TAssessmentTaskName.BLOCK_BEGIN]: TAssessmentBlockBegin;
    [TAssessmentTaskName.BLOCK_END]: TAssessmentBlockEnd;
}

export interface TGetAssessmentTeacherTypeByName {
    [TAssessmentTaskName.TEXT]: TTeacherAssessmentText;
    [TAssessmentTaskName.TEST_SINGLE]: TTeacherAssessmentTestSingle;
    [TAssessmentTaskName.TEST_MULTI]: TTeacherAssessmentTestMulti;
    [TAssessmentTaskName.FIND_PAIR]: TTeacherAssessmentFindPair;
    [TAssessmentTaskName.CREATE_SENTENCE]: TTeacherAssessmentCreateSentence;
    [TAssessmentTaskName.FILL_SPACES_EXISTS]: TTeacherAssessmentFillSpacesExists;
    [TAssessmentTaskName.FILL_SPACES_BY_HAND]: TTeacherAssessmentFillSpacesByHand;
    [TAssessmentTaskName.CLASSIFICATION]: TTeacherAssessmentClassification;
    [TAssessmentTaskName.SENTENCE_ORDER]: TTeacherAssessmentSentenceOrder;
    [TAssessmentTaskName.OPEN_QUESTION]: TTeacherAssessmentOpenQuestion;
    [TAssessmentTaskName.IMG]: TTeacherAssessmentImg;
    [TAssessmentTaskName.AUDIO]: TTeacherAssessmentAudio;
    [TAssessmentTaskName.DICTATION]: TTeacherAssessmentDictation;
    [TAssessmentTaskName.BLOCK_BEGIN]: TTeacherAssessmentBlockBegin;
    [TAssessmentTaskName.BLOCK_END]: TTeacherAssessmentBlockEnd;
}

export interface TGetAssessmentCheckTypeByName {
    [TAssessmentTaskName.TEXT]: TAssessmentCheckedText;
    [TAssessmentTaskName.TEST_SINGLE]: TAssessmentCheckedTestSingle;
    [TAssessmentTaskName.TEST_MULTI]: TAssessmentCheckedTestMulti;
    [TAssessmentTaskName.FIND_PAIR]: TAssessmentCheckedFindPair;
    [TAssessmentTaskName.CREATE_SENTENCE]: TAssessmentCheckedCreateSentence;
    [TAssessmentTaskName.FILL_SPACES_EXISTS]: TAssessmentCheckedFillSpacesExists;
    [TAssessmentTaskName.FILL_SPACES_BY_HAND]: TAssessmentCheckedFillSpacesByHand;
    [TAssessmentTaskName.CLASSIFICATION]: TAssessmentCheckedClassification;
    [TAssessmentTaskName.SENTENCE_ORDER]: TAssessmentCheckedSentenceOrder;
    [TAssessmentTaskName.OPEN_QUESTION]: TAssessmentCheckedOpenQuestion;
    [TAssessmentTaskName.IMG]: TAssessmentCheckedImg;
    [TAssessmentTaskName.AUDIO]: TAssessmentCheckedAudio;
    [TAssessmentTaskName.DICTATION]: TAssessmentCheckedItemBase;
    [TAssessmentTaskName.BLOCK_BEGIN]: TAssessmentCheckedBlockBegin;
    [TAssessmentTaskName.BLOCK_END]: TAssessmentCheckedBlockEnd;
}

export interface TGetAssessmentDoneTryTypeByName {
    [TAssessmentTaskName.TEXT]: TAssessmentDoneTryText;
    [TAssessmentTaskName.TEST_SINGLE]: TAssessmentDoneTryTestSingle;
    [TAssessmentTaskName.TEST_MULTI]: TAssessmentDoneTryTestMulti;
    [TAssessmentTaskName.FIND_PAIR]: TAssessmentDoneTryFindPair;
    [TAssessmentTaskName.CREATE_SENTENCE]: TAssessmentDoneTryCreateSentence;
    [TAssessmentTaskName.FILL_SPACES_EXISTS]: TAssessmentDoneTryFillSpacesExists;
    [TAssessmentTaskName.FILL_SPACES_BY_HAND]: TAssessmentDoneTryFillSpacesByHand;
    [TAssessmentTaskName.CLASSIFICATION]: TAssessmentDoneTryClassification;
    [TAssessmentTaskName.SENTENCE_ORDER]: TAssessmentDoneTrySentenceOrder;
    [TAssessmentTaskName.OPEN_QUESTION]: TAssessmentDoneTryOpenQuestion;
    [TAssessmentTaskName.IMG]: TAssessmentDoneTryImg;
    [TAssessmentTaskName.AUDIO]: TAssessmentDoneTryAudio;
    [TAssessmentTaskName.DICTATION]: TAssessmentDoneTryDictation;
    [TAssessmentTaskName.BLOCK_BEGIN]: TAssessmentDoneTryBlockBegin;
    [TAssessmentTaskName.BLOCK_END]: TAssessmentDoneTryBlockEnd;
}

export type TStudentAssessmentAnyItem = TGetAssessmentStudentTypeByName[keyof TGetAssessmentStudentTypeByName];
export type TTeacherAssessmentAnyItem = TGetAssessmentTeacherTypeByName[keyof TGetAssessmentTeacherTypeByName];
export type TAssessmentAnyCheckedItem = TGetAssessmentCheckTypeByName[keyof TGetAssessmentCheckTypeByName];
export type TAssessmentAnyDoneTryItem = TGetAssessmentDoneTryTypeByName[keyof TGetAssessmentDoneTryTypeByName];

export type TStudentAssessmentItems = TStudentAssessmentAnyItem[];
export type TTeacherAssessmentItems = TTeacherAssessmentAnyItem[];
export type TAssessmentCheckedItems = TAssessmentAnyCheckedItem[];

type TTeacherAssessmentTaskDefaultDataAliases = {
    [key in TAssessmentTaskName]: () => TGetAssessmentTeacherTypeByName[key];
};
const teacherAssessmentTaskDefaultDataAliases: TTeacherAssessmentTaskDefaultDataAliases = {
    text: () => ({ name: TAssessmentTaskName.TEXT, text: "" }),
    test_single: () => ({
        name: TAssessmentTaskName.TEST_SINGLE,
        meta_answer: null,
        options: [],
        question: "",
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    test_multi: () => ({
        name: TAssessmentTaskName.TEST_MULTI,
        meta_answers: [],
        options: [],
        question: "",
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    find_pair: () => ({
        name: TAssessmentTaskName.FIND_PAIR,
        meta_first: [],
        meta_second: [],
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    create_sentence: () => ({ name: TAssessmentTaskName.CREATE_SENTENCE, meta_parts: [] }),
    fill_spaces_exists: () => ({
        name: TAssessmentTaskName.FILL_SPACES_EXISTS,
        meta_answers: [],
        meta_extra_words: [],
        separates: [""],
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    fill_spaces_by_hand: () => ({
        name: TAssessmentTaskName.FILL_SPACES_BY_HAND,
        meta_answers: [],
        separates: [""],
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    classification: () => ({
        name: TAssessmentTaskName.CLASSIFICATION,
        inputs: [],
        titles: [],
        meta_answers: [],
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    sentence_order: () => ({ name: TAssessmentTaskName.SENTENCE_ORDER, meta_parts: [] }),
    open_question: () => ({
        name: TAssessmentTaskName.OPEN_QUESTION,
        meta_answer: "",
        question: "",
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    img: () => ({
        name: TAssessmentTaskName.IMG,
        url: "",
        imageSize: DEFAULT_ASSESSMENT_IMG_SIZE,
        textPosition: DEFAULT_ASSESSMENT_IMG_TEXT_POSITION,
    }),
    dictation: () => ({ name: TAssessmentTaskName.DICTATION, url: "", segments: [], meta_scripts: {} }),
    audio: () => ({
        name: TAssessmentTaskName.AUDIO,
        url: "",
        imageSize: DEFAULT_ASSESSMENT_TASK_IMAGE_SIZE,
        imagePosition: DEFAULT_ASSESSMENT_TASK_IMAGE_POSITION,
    }),
    block_begin: () => ({ name: TAssessmentTaskName.BLOCK_BEGIN }),
    block_end: () => ({ name: TAssessmentTaskName.BLOCK_END }),
};

export const getTeacherAssessmentTaskDefaultData = (name: TAssessmentTaskName): TTeacherAssessmentAnyItem => {
    return teacherAssessmentTaskDefaultDataAliases[name]();
};

type TAssessmentTaskRusNameAliases = { [key in TAssessmentTaskName]: string };
export const assessmentTaskRusNameAliases: TAssessmentTaskRusNameAliases = {
    text: "Текст",
    test_single: "Тест с одним ответом",
    test_multi: "Тест со множеством ответов",
    find_pair: "Найди пары",
    create_sentence: "Создай предложение",
    fill_spaces_exists: "Заполнить пропуски известными словами",
    fill_spaces_by_hand: "Заполнить пропуски своими словами",
    classification: "Распределить по колонкам",
    sentence_order: "Последовательность предложений",
    open_question: "Открытый вопрос",
    img: "Картинка",
    audio: "Аудио",
    dictation: "Диктант",
    block_begin: "Начало блока",
    block_end: "Конец блока",
};

export const studentAssessmentTaskRusNameAliases: TAssessmentTaskRusNameAliases = {
    text: "Прочитай текст",
    test_single: "Выбери только 1 ответ",
    test_multi: "Выбери ВСЕ верные ответы",
    find_pair: "Соедини",
    create_sentence: "Создай предложение",
    fill_spaces_exists: "Заполни пропуски этим",
    fill_spaces_by_hand: "Заполни пропуски",
    classification: "Распредели по колонкам",
    sentence_order: "Расставь в верном порядке",
    open_question: "Ответь на вопрос",
    img: "Картинка :3",
    audio: "Прослушай аудио",
    dictation: "Аудиодиктант",
    block_begin: "Начало блока",
    block_end: "Конец блока",
};
