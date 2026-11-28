import re

from trainer.language import matches_language
from trainer.models import PracticeGoal
from trainer.tokenizer import tokenize

DEMONSTRATIVES = {
    "これ", "それ", "あれ", "どれ", "この", "その", "あの", "どの", "ここ", "そこ", "あそこ", "どこ",
    "こちら", "そちら", "あちら", "どちら", "こっち", "そっち", "あっち", "どっち",
    "こう", "そう", "ああ", "どう", "こんな", "そんな", "あんな", "どんな",
}

PARTICLES = {
    "は", "が", "を", "に", "へ", "で", "と", "も", "の", "から", "まで", "より", "や", "か", "ね", "よ",
}


# Start with objects, noun modifiers or places, then cover the remaining families.
FAMILIES = ("これ それ あれ どれ", "この その あの どの", "ここ そこ あそこ どこ")
LEVELS = {
    "easy": "One clause, one fact, familiar roles and basic particles; one obvious reading.",
    "standard": "One clause with two details (place, time, companion or object); vary particle roles "
                "and allow natural topic omission or word order.",
    "challenging": "Two linked N5 propositions with distinct details; combine familiar particle roles "
                   "and allow plausible alternative phrasing or clause order when meaning permits.",
}

# Reviewed for these difficulty profiles. Other corpus rows remain available in ordinary practice.
REVIEWED = {
    "easy": ("seed-possession", "seed-request", "seed-adjective-negative", "seed-copula", "seed-object",
             "seed-destination", "seed-question", "seed-easy-school", "tatoeba-219639-i-adjective"),
    "standard": ("seed-location", "seed-from-to", "seed-existence", "seed-past-negative",
                 "seed-standard-bakery",
                 "seed-standard-library", "seed-standard-lunch", "seed-standard-train",
                 "seed-standard-park", "seed-standard-music", "seed-standard-water",
                 "seed-standard-letter", "seed-standard-bus", "seed-standard-school",
                 "seed-standard-tea", "seed-standard-picture", "seed-standard-breakfast"),
    "challenging": ("seed-because", "seed-challenging-tea"),
}

CUES = {
    "en": ("The speaker points to something close to them.", "The speaker points to something by the listener.",
           "The speaker points to something far from both people.", "Several possibilities are in view."),
    "it": ("Chi parla indica qualcosa vicino a sé.", "Chi parla indica qualcosa vicino a chi ascolta.",
           "Chi parla indica qualcosa lontano da entrambi.", "Ci sono più possibilità."),
}
SOURCE_FORMS = {
    "en": (r"this|these", r"that|those", r"that|those", r"which",
           r"here", r"there", r"there", r"where"),
    "it": (r"quest[oaie]?", r"quel(?:l[oaie]?|le|li)?|quei|quegli|codest[oaie]",
           r"quel(?:l[oaie]?|le|li)?|quei|quegli", r"qual[ei]?",
           r"qui|qua", r"lì|là", r"lì|là", r"dove?"),
}


def next_demonstrative(difficulty, recent_refs):
    start = ("easy", "standard", "challenging").index(difficulty)
    forms = " ".join(FAMILIES[start:] + FAMILIES[:start]).split()
    # Most recent use wins the largest rank; an unseen form is always first.
    last_seen = {token["surface"]: index for index, refs in enumerate(reversed(recent_refs), 1)
                 for token in tokenize(refs[0]) if token["surface"] in forms}
    return min(forms, key=lambda form: last_seen.get(form, 0))


def deictic_prompt(prompt, language, target):
    family, position = next((family, forms.split().index(target)) for family, forms in enumerate(FAMILIES)
                            if target in forms.split())
    if not re.search(r"\b(?:" + SOURCE_FORMS[language][position + 4 if family == 2 else position] + r")\b",
                     prompt, re.IGNORECASE):
        return None
    cue = CUES[language][position]
    if target == "その" and re.search(r"\b(book|libro)\b", prompt, re.IGNORECASE):
        cue = {"it": "Chi ascolta tiene il libro in mano.", "en": "The listener is holding the book."}[language]
    return f"({cue}) {prompt}"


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


def focused_prompt(goal, prompt, references, language, target, recent_refs):
    issues = []
    for ref in references:
        progress = goal_progress(goal, tokenize(ref))
        if not progress["met"] or (target and target not in progress["demonstratives"]):
            issues.append({"code": "generated_missed_goal", **progress})
    if any(ref in previous for previous in recent_refs for ref in references):
        issues.append({"code": "repeated_reference"})
    if (not matches_language(prompt, language) or not re.search("[a-zA-ZÀ-ÿ]", prompt)
            or re.search(r"[ぁ-ヿ一-龯]|[.!?]\s+\S", prompt)):
        issues.append({"code": "invalid_source_sentence"})
    if any(not re.fullmatch(r"[ぁ-ヿ一-龯々〆〇０-９0-9。、，！？,.!?\s]+", ref) for ref in references):
        issues.append({"code": "invalid_japanese_reference"})
    if target:
        contextual = deictic_prompt(prompt, language, target)
        if contextual:
            prompt = contextual
        else:
            issues.append({"code": "missing_source_demonstrative", "target": target})
    if len(prompt) > 300:
        issues.append({"code": "source_too_long"})
    return prompt, issues
