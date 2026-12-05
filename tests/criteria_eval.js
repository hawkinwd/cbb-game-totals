// Helper for test_all.py: runs docs/criteria.js over a JSON file of {criteria, data, games}
// and prints the results as JSON. Usage: node tests/criteria_eval.js input.json
const fs = require("fs");
const path = require("path");
const C = require(path.join(__dirname, "..", "docs", "criteria.js"));
const inp = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
console.log(JSON.stringify({
  performance: inp.criteria.map((c) => C.performance(c, inp.data)),
  text: inp.criteria.map((c) => C.text(c)),
  fires: (inp.games || []).map((g) => inp.criteria.filter((c) => C.matches(c, C.gameInputs(g))).map((c) => c.id)),
  invalid: (inp.invalid || []).map((c) => C.validate(c)),
}));
