import asyncio

from evals.grade import benchmark
from tests.test_ai import evaluation
from trainer.ai import AIClient, AIError


def test_benchmark_separates_model_errors_local_override_and_missing_verdict(client, monkeypatch):
    async def evaluate(self, language, prompt, answer, grammar, checks):
        assert self.settings.evaluation_temperature == 0
        if language == "it" and answer == "先生ではありません。":
            raise AIError("provider_failed")
        result = evaluation()
        result.accepted = answer != "7時に起きます。"
        result.uses_target = answer != "学校へ行きます。"
        return result

    monkeypatch.setattr(AIClient, "evaluate", evaluate)
    report = asyncio.run(benchmark())
    assert len(report["cases"]) == 38
    assert report["provider_errors"] == 1
    assert report["summary"]["valid_rejected"] == {"errors": 2, "scored": 21, "rate": 2/21}
    assert report["summary"]["invalid_accepted"] == {"errors": 14, "scored": 16, "rate": 14/16}

    school = {row["answer"]: row for row in report["cases"] if row["id"].startswith("destination-it-")}
    assert school["学校に行きます。"]["expected"] is True
    assert school["学校へ行きます。"]["expected"] is True
    assert school["学校へ行きます。"]["expected_uses_target"] is False
    assert school["学校へ行きます。"]["accepted"] is True
    assert school["学校へ行きます。"]["uses_target"] is False
    assert school["学校に行きます。"]["uses_target"] is True
    assert school["学校から行きます。"]["expected"] is False
