"""The words sent to the model. They live in a data file because the website uses them too."""

from __future__ import annotations

import json
from pathlib import Path

PROMPTS: dict[str, str] = json.loads(
    (Path(__file__).parent / "prompts.json").read_text(encoding="utf-8")
)
