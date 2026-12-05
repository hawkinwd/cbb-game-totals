/* Criteria: matching and performance math. No DOM here, so tests can load it with node.

   A criteria = { id, name, direction: "O"|"U", status: "starred"|"normal"|"hidden", note,
                  conditions: [{ field, op, value }, ...] }   (at most one condition per field)

   Fields (sheet cells):
     diff            K8   model edge
     l10_over_count  K11  "Games over", N out of 10
     l10_over_pct    K10  L10 vs line (o%), stored as a fraction (0.7 = 70%)

   Direction is stored, never derived from the sign of diff (some criteria are contrarian).
*/
(function (root) {
  "use strict";

  var FIELDS = ["diff", "l10_over_count", "l10_over_pct"];   // also the display order
  var OPS = [">", ">=", "<", "<="];
  var STATUSES = ["starred", "normal", "hidden"];
  var BREAK_EVEN = 110 / 210;   // 52.38% at -110
  var KELLY_B = 0.85;

  // Strict like the sheet; the tiny tolerance only absorbs float noise (e.g. 0.1 * 7 vs 0.7).
  function compare(x, op, v) {
    if (x === null || x === undefined || isNaN(x)) return false;
    var d = x - v;
    if (Math.abs(d) < 1e-9) d = 0;
    if (op === ">") return d > 0;
    if (op === ">=") return d >= 0;
    if (op === "<") return d < 0;
    if (op === "<=") return d <= 0;
    return false;
  }

  // inputs = { diff, l10_over_count, l10_over_pct }
  function matches(c, inputs) {
    if (!c.conditions || !c.conditions.length) return false;
    return c.conditions.every(function (k) { return compare(inputs[k.field], k.op, k.value); });
  }

  // The day file's game -> criteria inputs. No pick (no line / under 5 games) -> nothing can match.
  function gameInputs(g) {
    if (!g.pick) return { diff: null, l10_over_count: null, l10_over_pct: null };
    return { diff: g.diff, l10_over_count: g.g_known ? g.g_over : null, l10_over_pct: g.l10 };
  }

  function num(v) { return String(Math.round(v * 1e4) / 1e4); }

  // '>7, >=7/10, >=70%' like the sheet
  function text(c) {
    return FIELDS.map(function (f) {
      var k = (c.conditions || []).filter(function (x) { return x.field === f; })[0];
      if (!k) return null;
      if (f === "l10_over_count") return k.op + num(k.value) + "/10";
      if (f === "l10_over_pct") return k.op + num(k.value * 100) + "%";
      return k.op + num(k.value);
    }).filter(Boolean).join(", ");
  }

  function label(c) { return c.name ? c.name : text(c); }

  // data = { fields: [...], rows: [[...], ...] }  (history_25_26.json / results.json)
  // Games = matched games with an O/U result (pushes left out). Won = result equals the direction.
  function performance(c, data) {
    var fi = {};
    data.fields.forEach(function (f, i) { fi[f] = i; });
    var games = 0, won = 0;
    data.rows.forEach(function (r) {
      var res = r[fi.result];
      if (res !== "O" && res !== "U") return;
      var inputs = { diff: r[fi.diff], l10_over_count: r[fi.l10_over_count], l10_over_pct: r[fi.l10_over_pct] };
      if (!matches(c, inputs)) return;
      games++;
      if (res === c.direction) won++;
    });
    if (!games) return { games: 0, won: 0, lost: 0, pct: null, units: null, vsBreakEven: null };
    var p = won / games;
    return {
      games: games, won: won, lost: games - won, pct: p,
      // Sheet's recommended units: q = 1 - win%, b = 0.85, (((b * win%) - q) / b) * 100
      units: ((KELLY_B * p - (1 - p)) / KELLY_B) * 100,
      vsBreakEven: p - BREAK_EVEN
    };
  }

  // Returns an error message, or null if the criteria is fine to save.
  function validate(c) {
    if (c.direction !== "O" && c.direction !== "U") return "Pick O or U.";
    if (STATUSES.indexOf(c.status) < 0) return "Bad status.";
    if (!c.conditions || !c.conditions.length) return "Add at least one condition.";
    var seen = {};
    for (var i = 0; i < c.conditions.length; i++) {
      var k = c.conditions[i];
      if (FIELDS.indexOf(k.field) < 0 || OPS.indexOf(k.op) < 0) return "Bad condition.";
      if (seen[k.field]) return "One condition per field.";
      seen[k.field] = true;
      if (typeof k.value !== "number" || !isFinite(k.value)) return "Every condition needs a number.";
      if (k.field === "l10_over_count" && (k.value < 0 || k.value > 10)) return "Games over is out of 10.";
      if (k.field === "l10_over_pct" && (k.value < 0 || k.value > 1)) return "L10 o% must be 0–100.";
    }
    return null;
  }

  var api = {
    FIELDS: FIELDS, OPS: OPS, STATUSES: STATUSES, BREAK_EVEN: BREAK_EVEN,
    compare: compare, matches: matches, gameInputs: gameInputs, text: text, label: label,
    performance: performance, validate: validate
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Criteria = api;
})(this);
