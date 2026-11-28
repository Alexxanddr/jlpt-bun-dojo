"""Run synthetic translation contrasts through the product's answer handler."""
import asyncio
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from trainer.ai import AIError
from trainer.app import answer
from trainer.db import connect, initialize
from trainer.models import AnswerRequest

CASES = Path(__file__).with_name("grading-pairs.json")
CONFIG = Path(__file__).with_name("grading-config.json")


async def benchmark():
    config = json.loads(CONFIG.read_bytes())
    with connect() as db:
        db.execute("INSERT INTO settings(id,value) VALUES (1,?)", (json.dumps(config),))
    rows = []
    for pair in json.loads(CASES.read_bytes()):
        refs = json.dumps(pair["references"], ensure_ascii=False)
        with connect() as db:
            db.execute("INSERT INTO sentences VALUES (?,?,?,?,?,?)",
                       (pair["id"], pair["grammar"], pair["it"], pair["en"], refs, "Synthetic eval"))
        for language in ("it", "en"):
            for index, sample in enumerate(pair["answers"], 1):
                case = f"{pair['id']}-{language}-{index}"
                prompt = pair[language]
                with connect() as db:
                    db.execute("INSERT INTO exercises(id,sentence_id,language,prompt,refs,mode,created_at) "
                               "VALUES (?,?,?,?,?,'cram',?)",
                               (case, pair["id"], language, prompt, refs, time.time()))
                row = dict(id=case, prompt=prompt, answer=sample["answer"], expected=sample["valid"],
                           label_status=pair["label_status"], expected_uses_target=sample.get("uses_target"))
                started = time.monotonic()
                try:
                    result = await answer(AnswerRequest(exercise_id=case, answer=sample["answer"]))
                    row.update(accepted=result["accepted"], uses_target=result.get("uses_target"),
                               ai=result["ai"], findings=result["checks"]["findings"])
                except AIError as exc:
                    row["error"] = str(exc)
                row["seconds"] = round(time.monotonic() - started, 3)
                rows.append(row)
    summary = {}
    for expected, name in [(True, "valid_rejected"), (False, "invalid_accepted")]:
        scored = [r for r in rows if r["expected"] == expected and "accepted" in r]
        errors = sum(r["accepted"] != expected for r in scored)
        summary[name] = {"errors": errors, "scored": len(scored), "rate": errors / len(scored) if scored else None}
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    return dict(revision=revision, config=config, corpus_sha256=hashlib.sha256(CASES.read_bytes()).hexdigest(),
                provider_errors=sum("error" in r for r in rows), summary=summary, cases=rows)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        os.environ["DATABASE_PATH"] = str(Path(directory) / "benchmark.sqlite3")
        initialize()
        report = asyncio.run(benchmark())
    print(json.dumps(report, ensure_ascii=False, indent=2))
    sys.exit(1 if report["provider_errors"] else 0)
