/* data.js から、Apps Script 用の定義（Definition.gs）を作る */
function makeDefinition(D) {
  var q = D.QUESTIONS.map(function (x) {
    var o = x.from ? D.QUESTIONS.filter(function (y) { return y.id === x.from; })[0].options : x.options;
    var r = { id: x.id, type: x.type, text: x.text }; if (x.group) r.group = x.group;
    if (o) r.options = o.map(function (y) { return y.only ? [y.id, y.label, 1] : [y.id, y.label]; });
    return r;
  });
  return '/* このファイルは tools/export-definition.html で作ったものです。直接書きかえないでください。 */\nvar DEF = {\n  questionVersion: ' + JSON.stringify(D.QUESTION_VERSION) + ',\n  logicVersion: ' + JSON.stringify(D.LOGIC_VERSION)
    + ',\n  categories: ' + JSON.stringify(D.CATEGORIES.map(function (c) { return [c.id, c.label]; })) + ',\n  questions: [\n    ' + q.map(function (x) { return JSON.stringify(x); }).join(',\n    ') + '\n  ]\n};\n';
}
if (typeof module !== 'undefined') module.exports = makeDefinition;
