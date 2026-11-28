import json
import sqlite3

from fastapi.testclient import TestClient

from trainer.app import app
from trainer.db import ROOT, connect, initialize, seed


def test_upgrade_copy_of_pre_goal_database(tmp_path, monkeypatch):
    source = tmp_path / "previous.sqlite3"
    upgraded = tmp_path / "upgraded.sqlite3"
    result = json.dumps({"accepted": False, "ai": {"explanation": "Synthetic legacy feedback"}})
    with sqlite3.connect(source) as old:
        old.execute("CREATE TABLE migrations (name TEXT PRIMARY KEY)")
        for path in sorted((ROOT / "migrations").glob("00[1-3]_*.sql")):
            old.executescript(path.read_text())
            old.execute("INSERT INTO migrations VALUES (?)", (path.name,))
        seed(old)
        sid, gid = old.execute("SELECT id,grammar_id FROM sentences LIMIT 1").fetchone()
        old.execute("INSERT INTO exercises(id,sentence_id,language,prompt,refs,mode,created_at,hinted) "
                    "VALUES ('old',?,'it','Un libro.','[]','review',1,1)", (sid,))
        old.execute("INSERT INTO attempts VALUES (1,'old','本',?,2,1,2)", (result,))
        old.execute("INSERT INTO journal VALUES (?,?,2,1)", (gid, result))
        old.execute("INSERT INTO reviews VALUES (?,3,9,2.3,123456)", (sid,))
        old.commit()
        with sqlite3.connect(upgraded) as copy:
            old.backup(copy)
        monkeypatch.setenv("DATABASE_PATH", str(upgraded))
        initialize()
        initialize()
        with connect() as db:
            for table in ("attempts", "journal", "reviews"):
                assert [tuple(r) for r in db.execute(f"SELECT * FROM {table}")] == (
                    old.execute(f"SELECT * FROM {table}").fetchall())
            assert tuple(db.execute("SELECT hinted,goal,retry_of FROM exercises").fetchone()) == (1, None, None)
            assert db.execute("SELECT COUNT(*) FROM revisions").fetchone()[0] == 0
            assert db.execute("PRAGMA foreign_key_check").fetchall() == []
            assert db.execute("SELECT COUNT(*) FROM migrations").fetchone()[0] == len(
                list((ROOT / "migrations").glob("*.sql")))
        monkeypatch.setenv("APP_PASSWORD", "")
        monkeypatch.setenv("DEMO_MODE", "false")
        with TestClient(app) as client:
            attempt, = client.get("/api/history").json()
            journal, = client.get("/api/journal").json()
            assert (attempt["answer"], attempt["result"]) == ("本", result)
            assert (journal["observations"], journal["resolved"]) == (result, 1)
