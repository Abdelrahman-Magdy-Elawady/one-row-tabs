// Adds One Row Tabs to VS Code's workbench.html, and takes it out again.
// Everything we add sits between two markers, so removing it gives back the original file byte for byte.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const START = '<!-- one-row-tabs:start -->';
const END = '<!-- one-row-tabs:end -->';
const FILES = ['one-row-tabs.js', 'one-row-tabs.css'];
const UI = path.join(__dirname, 'ui');

function findPage(appRoot) {
  for (const dir of ['electron-browser', 'electron-sandbox']) {
    const page = path.join(appRoot, 'out', 'vs', 'code', dir, 'workbench', 'workbench.html');
    if (fs.existsSync(page)) return page;
  }
  throw new Error(`workbench.html was not found in ${appRoot}`);
}

function strip(html) {
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  return start < 0 || end < start ? html : html.slice(0, start) + html.slice(end + END.length);
}

function inject(html) {
  const hash = crypto.createHash('sha256');
  for (const file of FILES) hash.update(fs.readFileSync(path.join(UI, file)));
  const v = hash.digest('hex').slice(0, 10);
  const clean = strip(html);
  const at = clean.lastIndexOf('</html>');
  if (at < 0) throw new Error('workbench.html has a layout this version does not know');
  const block = `${START}<link rel="stylesheet" href="./${FILES[1]}?v=${v}"><script src="./${FILES[0]}?v=${v}" defer></script>${END}`;
  return clean.slice(0, at) + block + clean.slice(at);
}

// Write next to the target and rename, so a crash can never leave half a workbench.html behind.
function replaceFile(file, content) {
  const temp = `${file}.one-row-tabs.tmp`;
  fs.writeFileSync(temp, content);
  try {
    fs.renameSync(temp, file);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}

function isApplied(appRoot) {
  const html = fs.readFileSync(findPage(appRoot), 'utf8');
  return html === inject(html);
}

function apply(appRoot) {
  const page = findPage(appRoot);
  const html = inject(fs.readFileSync(page, 'utf8'));
  for (const file of FILES) replaceFile(path.join(path.dirname(page), file), fs.readFileSync(path.join(UI, file)));
  replaceFile(page, html);
}

function remove(appRoot) {
  const page = findPage(appRoot);
  const html = fs.readFileSync(page, 'utf8');
  const clean = strip(html);
  if (clean !== html) replaceFile(page, clean);
  for (const file of FILES) fs.rmSync(path.join(path.dirname(page), file), { force: true });
}

module.exports = { apply, remove, isApplied, findPage };
