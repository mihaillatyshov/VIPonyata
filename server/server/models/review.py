from typing import Literal

from pydantic import BaseModel, Field

from server.models.utils import StrExtraSpaceRemove


class ReviewDictionaryCreateReq(BaseModel):
    title: StrExtraSpaceRemove
    sort: int = 500
    language: Literal["ja", "ko"] = "ja"


class ReviewTopicCreateReq(BaseModel):
    dictionary_id: int | None = None
    title: StrExtraSpaceRemove
    sort: int = 500


class ReviewTopicColumnsReq(BaseModel):
    hidden_columns: list[Literal["categories", "source", "note", "examples"]] = Field(max_length=4)
    only_if_unset: bool = False


class ReviewWordCreateReq(BaseModel):
    topic_id: int
    source: StrExtraSpaceRemove | None = None
    word_jp: StrExtraSpaceRemove
    ru: StrExtraSpaceRemove
    note: str | None = None
    examples: str | None = None
    category_ids: list[int] = Field(default_factory=list)


class ReviewCategoryCreateReq(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    parent_id: int | None = None
    sort: int | None = None


class ReviewCategoryUpdateReq(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    sort: int


class ReviewWordCategoriesReq(BaseModel):
    category_ids: list[int]


class ReviewWordUpdateReq(BaseModel):
    source: StrExtraSpaceRemove | None = None
    word_jp: StrExtraSpaceRemove
    ru: StrExtraSpaceRemove
    note: str | None = None
    examples: str | None = None


ReviewWordMemoryStatus = Literal["shaky", "passive", "active"]
ReviewWordSessionResult = Literal["remember", "partial", "forgot"]


class ReviewWordMemoryStateUpdateReq(BaseModel):
    is_frozen: bool


class ReviewTrainingSessionResultReq(BaseModel):
    word_id: int
    result: ReviewWordSessionResult


class ReviewTrainingSessionResultsReq(BaseModel):
    results: list[ReviewTrainingSessionResultReq]
    mode: Literal["cards", "drawing", "listening", "typing"] = "cards"
