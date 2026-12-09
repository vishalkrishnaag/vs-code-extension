// Load current TypeScript in memory so this check never depends on stale out/ files.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const vscode = require('./vscode-stub');
vscode.Diagnostic = class {
  constructor(range, message, severity) { Object.assign(this, { range, message, severity }); }
};
const previousLoad = Module._load;
const previousTs = Module._extensions['.ts'];
Module._load = function(name, parent, main) {
  if (name === 'vscode') return vscode;
  if (name === './mlRanking') return {};
  return previousLoad.call(this, name, parent, main);
};
const transpile = text => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText;
Module._extensions['.ts'] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, 'utf8')), filename);
const filename = path.resolve(__dirname, '../src/extension.ts');
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = Module._nodeModulePaths(path.dirname(filename));
try {
  mod._compile(transpile(fs.readFileSync(filename, 'utf8') +
    '\nexport { parseRuntimeCheckResult, diagnosticFiles, dedupeDiagnostics };'), filename);
} finally {
  Module._load = previousLoad;
  Module._extensions['.ts'] = previousTs;
}
const { parseRuntimeCheckResult, diagnosticFiles, dedupeDiagnostics } = mod.exports;
const entry = path.resolve('main.fx');
const imported = path.resolve('lib.fx');
const document = { uri: vscode.Uri.file(entry), lineCount: 1, lineAt: () => ({ text: 'x' }) };
const diagnostic = file => ({ path: file, severity: 'error', message: 'bad syntax',
  start: { line: 30, column: 4 }, end: { line: 30, column: 7 } });
const result = parseRuntimeCheckResult(document, JSON.stringify({ path: entry,
  diagnostics: [diagnostic(imported), diagnostic(path.resolve('other.fx'))] }));
assert.strictEqual(diagnosticFiles.get(result.diagnostics[0]).fsPath, imported);
assert.strictEqual(result.diagnostics[0].range.start.line, 29);
assert.strictEqual(result.diagnostics[0].range.start.character, 3);
assert.strictEqual(dedupeDiagnostics(result.diagnostics).length, 2);
const legacy = diagnostic(undefined);
const old = parseRuntimeCheckResult(document, JSON.stringify({ path: imported, diagnostics: [legacy] }));
assert.strictEqual(diagnosticFiles.get(old.diagnostics[0]).fsPath, imported);
const local = parseRuntimeCheckResult(document, JSON.stringify({ diagnostics: [diagnostic(entry)] }));
assert.strictEqual(local.diagnostics[0].range.start.line, 0);
console.log('diagnostic routing checks passed');
