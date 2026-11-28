from trainer.models import PracticeGoal

DEMONSTRATIVES = {
    "これ", "それ", "あれ", "どれ", "この", "その", "あの", "どの", "ここ", "そこ", "あそこ", "どこ",
    "こちら", "そちら", "あちら", "どちら", "こっち", "そっち", "あっち", "どっち",
    "こう", "そう", "ああ", "どう", "こんな", "そんな", "あんな", "どんな",
}

PARTICLES = {
    "は", "が", "を", "に", "へ", "で", "と", "も", "の", "から", "まで", "より", "や", "か", "ね", "よ",
}


def goal_progress(goal: PracticeGoal, tokens: list[dict]) -> dict:
    particles = [t["surface"] for t in tokens if t["pos"][0] == "助詞"]
    demonstratives = [t["surface"] for t in tokens
                      if t["surface"] in DEMONSTRATIVES and (
                          t["pos"][0] in {"代名詞", "連体詞"} or t["pos"][:2] == ["副詞", "指示"]
                          or t["surface"] in {"こう", "そう", "ああ", "どう"} and t["pos"][0] == "副詞"
                      )]
    sentences = 0
    has_content = False
    for token in tokens:
        if token["surface"] in {"。", "!", "?", "."}:
            sentences += has_content
            has_content = False
        elif token["pos"][0] not in {"補助記号", "空白"}:
            has_content = True
    single_sentence = sentences + has_content == 1
    target = goal.particles
    met = target is None or (
        target.minimum <= len(particles) <= target.maximum
        and (not target.distinct or len(set(particles)) == len(particles))
    )
    return {"met": single_sentence and met and (not goal.demonstratives or bool(demonstratives)),
            "single_sentence": single_sentence,
            "particles": particles, "demonstratives": demonstratives}


def compatible_weaknesses(goal: PracticeGoal, context: list[dict]) -> list[dict]:
    return [w for w in context if w["kind"] != "grammar"
            or (goal.particles is not None and w["target"] in PARTICLES)
            or (goal.demonstratives and w["target"] in DEMONSTRATIVES)]


def used_weaknesses(context: list[dict], refs: list[list[dict]]) -> list[dict]:
    return [w for w in context if all(any(
        w["target"] in (t["surface"], t["lemma"], t["normalized"]) for t in tokens
    ) for tokens in refs)]
