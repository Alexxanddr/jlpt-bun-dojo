"""Serve the real trainer for browser tests, with a scripted evaluator and disposable DB."""
import os
import socket
import tempfile
from pathlib import Path
from unittest.mock import patch

import uvicorn

from tests.test_ai import evaluation
from trainer.ai import AIClient, AIError
from trainer.app import app


async def evaluate(self, language, prompt, answer, grammar, checks):
    if answer == "失敗":
        raise AIError("provider_failed")
    result = evaluation()
    if language == "en":
        result.explanation = "The sentence conveys the meaning."
        result.valid_variants = []
    return result


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory, socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        origin = f"http://127.0.0.1:{listener.getsockname()[1]}"
        os.environ.update(DATABASE_PATH=str(Path(directory) / "trainer.db"), APP_ORIGIN=origin,
                          APP_PASSWORD="", DEMO_MODE="false", OPENAI_BASE_URL=origin,
                          GENERATION_PROVIDER="openai", EVALUATION_PROVIDER="openai",
                          OPENAI_API_KEY="", OPENROUTER_API_KEY="")
        with patch.object(AIClient, "evaluate", evaluate):
            print(origin, flush=True)
            uvicorn.Server(uvicorn.Config(app, log_level="warning")).run(sockets=[listener])
