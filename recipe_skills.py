"""Audited WoW Forever learn ranks, scoped to exact recipe signatures."""
import json
from collections import Counter
from pathlib import Path


_AUDITED_SKILLS = json.loads(
    Path(__file__).with_name("recipe_skill_overrides.json").read_text(encoding="utf-8")
)["skills"]


def recipe_skill(item_id, profession, output_qty, reagents, stored_rank=None):
    # Keep already populated ranks. A bare legacy 1 cannot be distinguished
    # from the old default unless it matches a verified recipe below.
    if type(stored_rank) is int and stored_rank > 1:
        return stored_rank
    entry = _AUDITED_SKILLS.get(str(item_id))
    if entry is None:
        return None
    audited_profession, audited_yield, audited_reagents, rank = entry
    if audited_profession != profession or audited_yield != (output_qty or 1):
        return None
    counts = Counter()
    for reagent_id, quantity in reagents:
        counts[reagent_id] += quantity
    if [[key, qty] for key, qty in sorted(counts.items())] != audited_reagents:
        return None
    return rank
