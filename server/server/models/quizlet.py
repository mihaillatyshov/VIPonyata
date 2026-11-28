from typing import Literal

from pydantic import BaseModel, Field, model_validator

from server.models.utils import StrExtraSpaceRemove, StrStrip

QUIZLET_QUIZ_TYPES = ["pair", "flashcards", "writing", "drawing"]


def _apply_writing_defaults(model: "QuizletStartSessionReq | QuizletAssignmentCreateReq"):
    # Письменные режимы используют собственное задание; общие подсказки выдали бы ответ.
    if model.quiz_type in ("writing", "drawing"):
        model.translation_direction = "ru_to_jp"
        model.show_hints = False
    if model.quiz_type == "pair" and model.pair_mode in ("kana_translation", "kanji_kana"):
        model.show_hints = False


class QuizletGroupCreateReq(BaseModel):
    title: StrExtraSpaceRemove
    sort: int = 500


class QuizletSubgroupCreateReq(BaseModel):
    title: StrExtraSpaceRemove
    sort: int = 500


class QuizletWordCreateReq(BaseModel):
    subgroup_id: int
    ru: StrExtraSpaceRemove
    word_jp: StrExtraSpaceRemove
    char_jp: StrExtraSpaceRemove | None = None
    img: StrExtraSpaceRemove | None = None

    @model_validator(mode="after")
    def ensure_jp(self) -> "QuizletWordCreateReq":
        if not self.word_jp and not self.char_jp:
            raise ValueError("word_jp or char_jp must be provided")
        return self


class QuizletWordUpdateReq(BaseModel):
    ru: StrExtraSpaceRemove
    word_jp: StrExtraSpaceRemove
    char_jp: StrExtraSpaceRemove | None = None
    img: StrExtraSpaceRemove | None = None


class QuizletWordsBatchCreateReq(BaseModel):
    words: list[QuizletWordCreateReq]


class QuizletPersonalLessonCreateReq(BaseModel):
    title: StrExtraSpaceRemove


class QuizletPersonalWordBatchReq(BaseModel):
    subgroup_id: int
    deleted_ids: list[int] = []
    created: list[QuizletWordCreateReq] = []
    updated: list[dict] = []                                                                                            # {id: int, char_jp?: str, word_jp: str, ru: str}


class QuizletStartSessionReq(BaseModel):
    pair_mode: Literal["kana_translation", "kanji_translation", "kanji_kana"] | None = None
    quiz_type: StrExtraSpaceRemove
    subgroup_ids: list[int] = []
    user_subgroup_ids: list[int] = []
    show_hints: bool = False
    translation_direction: StrExtraSpaceRemove = "jp_to_ru"
    max_words: int | None = None
    writing_mode: Literal["translation_kana", "kanji_kana"] = "translation_kana"
    drawing_mode: Literal["kanji_kana", "kana_translation", "kanji_translation", "kana_kanji"] = "kanji_kana"
    instruction: StrStrip = Field(default="переведи", max_length=1000)

    @model_validator(mode="after")
    def validate_payload(self) -> "QuizletStartSessionReq":
        if self.quiz_type not in QUIZLET_QUIZ_TYPES:
            raise ValueError("Unsupported quiz_type")
        _apply_writing_defaults(self)
        if len(self.subgroup_ids) == 0 and len(self.user_subgroup_ids) == 0:
            raise ValueError("At least one subgroup must be selected")
        return self


class QuizletPairAttemptReq(BaseModel):
    left_word_id: int
    right_word_id: int


class QuizletFlashcardAnswerReq(BaseModel):
    session_word_id: int
    recognized: bool


class QuizletWritingAnswerReq(BaseModel):
    session_word_id: int
    answer: StrExtraSpaceRemove


class QuizletFlashcardViewedReq(BaseModel):
    session_word_id: int


class QuizletSaveProgressReq(BaseModel):
    queue: list[int]


class QuizletEndSessionReq(BaseModel):
    force_finish: bool = False


class QuizletRetryIncorrectReq(BaseModel):
    source_session_id: int
    only_unanswered: bool = False


class QuizletAssignmentPersonalTargetReq(BaseModel):
    student_id: int
    subgroup_ids: list[int] = []

    @model_validator(mode="after")
    def validate_payload(self) -> "QuizletAssignmentPersonalTargetReq":
        if len(self.subgroup_ids) == 0:
            raise ValueError("At least one personal subgroup must be selected")
        return self


class QuizletAssignmentCreateReq(BaseModel):
    pair_mode: Literal["kana_translation", "kanji_translation", "kanji_kana"] | None = None
    title: StrExtraSpaceRemove
    quiz_type: StrExtraSpaceRemove
    subgroup_ids: list[int] = []
    personal_targets: list[QuizletAssignmentPersonalTargetReq] = []
    show_hints: bool = False
    translation_direction: StrExtraSpaceRemove = "jp_to_ru"
    student_ids: list[int] = []
    writing_mode: Literal["translation_kana", "kanji_kana"] = "translation_kana"
    drawing_mode: Literal["kanji_kana", "kana_translation", "kanji_translation", "kana_kanji"] = "kanji_kana"
    instruction: StrStrip = Field(default="переведи", max_length=1000)

    @model_validator(mode="after")
    def validate_payload(self) -> "QuizletAssignmentCreateReq":
        if self.quiz_type not in QUIZLET_QUIZ_TYPES:
            raise ValueError("Unsupported quiz_type")
        _apply_writing_defaults(self)
        if len(self.subgroup_ids) == 0 and len(self.personal_targets) == 0:
            raise ValueError("At least one subgroup must be selected")
        if len(self.student_ids) == 0:
            raise ValueError("At least one student must be selected")
        if any(item.student_id not in self.student_ids for item in self.personal_targets):
            raise ValueError("Personal targets must match selected students")
        return self


class QuizletAssignmentInstructionReq(BaseModel):
    instruction: StrStrip = Field(max_length=1000)
