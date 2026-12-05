#!/usr/bin/env python3
"""
DEV TOOL (not used by the site or the GitHub Action). Needs: pip install openpyxl

Reads Will's Excel workbook and writes two seed files:
  seed/criteria_seed.json    the criteria from the "Criteria Performance" sheet, parsed into conditions
  seed/database_25_26.csv    the workbook's "Database" sheet: one row per game with the three criteria
                             inputs (diff, L10 O count, L10 O%), the pick, the final total and the result

It also re-checks every criteria against the Database rows and prints how that compares with the
"Total Games / Games Won" numbers on the sheet. (All 20 match. Two rows, "Changed" / "Add in yellow", say >60% in
their text but only match with >=60%; see PCT_GE_ROWS.)

  python tools/extract_from_workbook.py path/to/CBB_game_totals_25_26.xlsx
"""
import csv
import json
import operator
import re
import sys
from pathlib import Path

import openpyxl

OPS = {">=": operator.ge, "<=": operator.le, ">": operator.gt, "<": operator.lt}

# Sheet rows whose text says ">60%" but whose sheet counts only reproduce with ">=60%" (confirmed with Will).
PCT_GE_ROWS = {19, 22}


def parse(text):
    """'>7, >=7/10, >=70%' -> conditions on diff / l10_over_count / l10_over_pct (order in text: diff, count, pct)."""
    conds = []
    for tok in re.split(r"[,\s]+", text.strip()):
        if not tok:
            continue
        m = re.fullmatch(r"(>=|<=|>|<)(-?\d+(?:\.\d+)?)(/10|%)?", tok)
        if not m:
            raise ValueError(f"can't parse {tok!r} in {text!r}")
        op, num, suffix = m.groups()
        num = float(num)
        if suffix == "%":
            conds.append({"field": "l10_over_pct", "op": op, "value": round(num / 100, 6)})
        elif suffix == "/10":
            conds.append({"field": "l10_over_count", "op": op, "value": int(num)})
        else:
            conds.append({"field": "diff", "op": op, "value": num})
    return conds


def matches(conds, game):
    return all(OPS[c["op"]](game[c["field"]], c["value"]) for c in conds)


def main(path, out_dir="seed"):
    wv = openpyxl.load_workbook(path, data_only=True)
    out = Path(out_dir)
    out.mkdir(exist_ok=True)

    cp = wv["Criteria Performance"]
    criteria = []
    for r in range(3, 23):
        text = cp.cell(r, 3).value
        if text is None:
            continue
        criteria.append({
            "text": text.strip(),
            "direction": str(cp.cell(r, 4).value).strip(),       # 'O' or 'U': NOT derivable from the sign of diff
            "sheet_note": cp.cell(r, 2).value,                    # Will's own Remove / Promote / Demote notes
            "sheet_row": r,
            "sheet_games": cp.cell(r, 5).value, "sheet_won": cp.cell(r, 6).value,
            "conditions": parse(text),
        })
        if r in PCT_GE_ROWS:
            for cond in criteria[-1]["conditions"]:
                if cond["field"] == "l10_over_pct" and cond["op"] == ">":
                    cond["op"] = ">="
            criteria[-1]["text_override"] = "sheet text says >60%, but the sheet counts only match >=60% (confirmed with Will)"

    db = wv["Database"]
    games = []
    for r in range(2, 4000):
        v = [db.cell(r, c).value for c in range(1, 16)]
        if not v[0] or not all(isinstance(v[i], (int, float)) for i in (2, 3, 5)):
            continue
        games.append({"teams": v[0].strip(), "game_line": v[1], "diff": v[2], "l10_over_count": v[3],
                      "l10_under_count": v[4], "l10_over_pct": v[5], "pick": v[6], "game_total": v[7],
                      "result": v[8], "win_loss": v[9]})

    with open(out / "database_25_26.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(games[0]))
        w.writeheader()
        w.writerows({k: (round(x, 6) if isinstance(x, float) else x) for k, x in g.items()} for g in games)

    print(f"{len(games)} games, {len(criteria)} criteria\n")
    print(f"{'criteria':24} dir  {'recomputed':>11} {'sheet':>10}")
    for c in criteria:
        view = [{"diff": g["diff"], "l10_over_count": g["l10_over_count"], "l10_over_pct": g["l10_over_pct"], **g} for g in games]
        hit = [g for g in view if matches(c["conditions"], g)]
        played = sum(1 for g in hit if g["result"] in ("O", "U"))
        won = sum(1 for g in hit if g["result"] == c["direction"])
        c["recomputed_games"], c["recomputed_won"] = played, won
        flag = "" if (played, won) == (c["sheet_games"], c["sheet_won"]) else "  <-- differs"
        print(f"{c['text']:24} {c['direction']:3} {str((played, won)):>11} {str((c['sheet_games'], c['sheet_won'])):>10}{flag}")
    (out / "criteria_seed.json").write_text(json.dumps(criteria, indent=1))
    print(f"\nwrote {out}/criteria_seed.json and {out}/database_25_26.csv")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])