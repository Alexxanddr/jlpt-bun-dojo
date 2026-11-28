import pytest

from trainer.models import ParticleGoal, PracticeGoal
from trainer.practice_goal import FAMILIES, deictic_prompt, goal_progress, next_demonstrative
from trainer.tokenizer import tokenize


def test_sudachi_counts_occurrences_and_distinct_forms():
    tokens = tokenize("家には私の本と友達の本があります。")
    particles = ["に", "は", "の", "と", "の", "が"]
    for distinct in (False, True):
        goal = PracticeGoal(particles=ParticleGoal(minimum=6, maximum=6, distinct=distinct))
        progress = goal_progress(goal, tokens)
        assert progress["particles"] == particles
        assert len(set(progress["particles"])) == 5
        assert progress["met"] is (not distinct)


@pytest.mark.parametrize("level,first", [("easy", "これ"), ("standard", "この"), ("challenging", "ここ")])
def test_all_twelve_forms_rotate_with_real_morphology(level, first):
    recent = []
    seen = []
    for _ in range(12):
        form = next_demonstrative(level, recent)
        ref = form + ("本" if form in FAMILIES[1].split() else "") + "です。"
        assert goal_progress(PracticeGoal(demonstratives=True), tokenize(ref))["demonstratives"] == [form]
        recent.insert(0, [ref])
        seen.append(form)
    assert seen[0] == first
    assert set(seen) == set(" ".join(FAMILIES).split())
    assert next_demonstrative(level, recent) == first


@pytest.mark.parametrize("language,prompt,cue", [
    ("it", "Quanto costa quel libro?", "Chi ascolta tiene il libro in mano."),
    ("en", "How much is that book?", "The listener is holding the book."),
])
def test_listener_book_cue(language, prompt, cue):
    assert deictic_prompt(prompt, language, "その") == f"({cue}) {prompt}"
    assert deictic_prompt(prompt, language, "この") is None


def test_focused_prompt_checks_source_and_every_reference():
    from trainer.practice_goal import focused_prompt

    goal = PracticeGoal(demonstratives=True)
    refs = ["その本は高いです。", "この本は高いです。"]
    _, issues = focused_prompt(goal, "That book is expensive.", refs, "en", "その", [])
    assert [i["code"] for i in issues] == ["generated_missed_goal"]
    _, issues = focused_prompt(goal, "本", refs[:1], "en", "その", [])
    assert {i["code"] for i in issues} == {"invalid_source_sentence", "missing_source_demonstrative"}
    _, issues = focused_prompt(goal, "That book is expensive.", ["そのbookは高いです。"], "en", "その", [])
    assert "invalid_japanese_reference" in [i["code"] for i in issues]
