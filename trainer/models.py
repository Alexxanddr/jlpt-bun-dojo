from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Language = Literal["it", "en"]
Score = Annotated[int, Field(strict=True, ge=0, le=100)]
Text = Annotated[str, Field(min_length=1, max_length=2000)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", serialize_by_alias=True)


class Generated(StrictModel):
    prompt: Annotated[str, Field(min_length=1, max_length=300,
        description="One sentence or situation in the requested Italian or English source language.")]
    references: Annotated[list[Text], Field(min_length=1, max_length=3,
        description="Japanese-only translations of the SAME prompt; no English, Italian, romaji, labels or commentary.")]


class ExerciseReview(StrictModel):
    verdict: Literal["ready", "ambiguous_prompt", "meaning_mismatch", "unnatural_or_advanced", "wrong_level"]


class Scores(StrictModel):
    grammar: Score
    vocabulary: Score
    register_score: Score = Field(alias="register")
    intent: Score


class PriorityCorrection(StrictModel):
    fragment: Text
    replacement: Annotated[str, Field(max_length=500)]
    reason: Text
    intended_meaning: Text | None


class ValidVariant(StrictModel):
    sentence: Text
    reason: Text


class Evaluation(StrictModel):
    scores: Scores
    accepted: bool = Field(strict=True)
    uses_target: bool = Field(strict=True)
    explanation: Text
    priority: PriorityCorrection | None
    optional_style: Text | None
    prompt_ambiguity: Text | None
    suggestions: Annotated[list[Text], Field(max_length=8)]
    corrections: Annotated[list[Text], Field(max_length=3)]
    valid_variants: Annotated[list[ValidVariant], Field(max_length=3)]


class ParticleGoal(StrictModel):
    minimum: int = Field(default=4, strict=True, ge=1, le=20)
    maximum: int = Field(default=5, strict=True, ge=1, le=20)
    distinct: bool = False

    @model_validator(mode="after")
    def validate_range(self):
        if self.minimum > self.maximum:
            raise ValueError("Invalid particle range")
        return self


class PracticeGoal(StrictModel):
    particles: ParticleGoal | None = None
    demonstratives: bool = False

    @model_validator(mode="after")
    def validate_focus(self):
        if self.particles is None and not self.demonstratives:
            raise ValueError("A practice goal needs a focus")
        return self


class ExerciseRequest(StrictModel):
    language: Language = "it"
    category: str = Field(default="", max_length=60)
    mode: Literal["new", "review", "cram", "targeted"] = "new"
    generate: bool = False
    goal: PracticeGoal | None = None
    difficulty: Literal["easy", "standard", "challenging"] = "standard"


class AnswerRequest(StrictModel):
    exercise_id: str = Field(min_length=1, max_length=64)
    answer: str = Field(min_length=1, max_length=500)
    hinted: bool = False
    attempt: int = Field(default=1, strict=True, ge=1, le=2)


class Settings(StrictModel):
    language: Language = "it"
    ui_language: Language = "it"
    category: str = Field(default="", max_length=60)
    generation_provider: Literal["openai", "openrouter", "opencode"] = "openai"
    evaluation_provider: Literal["openai", "openrouter", "opencode"] = "openai"
    generation_model: str = Field(default="local-model", min_length=1, max_length=200)
    evaluation_model: str = Field(default="local-model", min_length=1, max_length=200)
    generation_temperature: float = Field(default=0.2, ge=0, le=2)
    evaluation_temperature: float = Field(default=0.2, ge=0, le=2)
    generation_max_tokens: int = Field(default=2000, ge=128, le=128000)
    evaluation_max_tokens: int = Field(default=2000, ge=128, le=128000)
    openai_base_url: str = Field(default="http://localhost:1234/v1", min_length=1, max_length=500)
    openai_api_key: str = Field(default="", max_length=1000, exclude=True, repr=False)
    openrouter_api_key: str = Field(default="", max_length=1000, exclude=True, repr=False)
    mcp_enabled: bool = False
