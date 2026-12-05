"""Turns the workbook seed files into what the site reads.

  default_criteria()  the 20 criteria from the "Criteria Performance" sheet, as the app stores them
  history()           last season's games (the "Database" sheet), only the columns criteria look at
"""
import csv
import json

from . import config

# Will's notes on the sheet -> how the criteria starts out in the app.
#   starred: shows on the game card    normal: shows when the card is opened    hidden: never on cards
STATUS_FROM_NOTE = {"Remove": "hidden", "Demote": "normal"}

# Column order shared by history_25_26.json and results.json (this season).
ROW_FIELDS = ["diff", "l10_over_count", "l10_over_pct", "result"]


def default_criteria(path=None):
    rows = json.loads((path or config.SEED_CRITERIA).read_text(encoding="utf-8"))
    return [{
        "id": f"sheet-{c['sheet_row']}",
        "name": "",
        "direction": c["direction"],
        "conditions": c["conditions"],
        "status": STATUS_FROM_NOTE.get(c["sheet_note"], "starred"),
        "note": c["sheet_note"],
    } for c in rows]


def history(path=None):
    rows = []
    with open(path or config.SEED_HISTORY, newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            rows.append([float(r["diff"]), int(r["l10_over_count"]), float(r["l10_over_pct"]), r["result"]])
    return {"season": "2025-26", "fields": ROW_FIELDS, "rows": rows}
