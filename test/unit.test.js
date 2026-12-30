const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const patch = require('../patch');
const { shortName, pickVisible } = require('../ui/one-row-tabs.js');

function fakeApp(html) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ort-'));
  const dir = path.join(root, 'out/vs/code/electron-browser/workbench');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'workbench.html'), html);
  return { root, dir, read: () => fs.readFileSync(path.join(dir, 'workbench.html'), 'utf8') };
}
const PAGE = '<!DOCTYPE html>\r\n<html>\n\t<body aria-label="">\n\t</body>\n\t<script src="./workbench.js" type="module"></script>\n</html>\n';

test('apply then remove gives back the exact original', () => {
  const app = fakeApp(PAGE);
  assert.equal(patch.isApplied(app.root), false);
  patch.apply(app.root);
  assert.equal(patch.isApplied(app.root), true);
  assert.match(app.read(), /one-row-tabs\.js\?v=/);
  patch.remove(app.root);
  assert.equal(app.read(), PAGE);
  assert.deepEqual(fs.readdirSync(app.dir), ['workbench.html']);
});

test('applying twice, or over an older version, leaves one copy', () => {
  const app = fakeApp(PAGE);
  patch.apply(app.root);
  const once = app.read();
  patch.apply(app.root);
  assert.equal(app.read(), once);
  fs.writeFileSync(path.join(app.dir, 'workbench.html'), once.replace(/\?v=\w+/g, '?v=old'));
  assert.equal(patch.isApplied(app.root), false);
  patch.apply(app.root);
  assert.equal(app.read(), once);
});

test('an unknown workbench.html is left alone', () => {
  const app = fakeApp('something else');
  assert.throws(() => patch.apply(app.root));
  assert.equal(app.read(), 'something else');
  assert.deepEqual(fs.readdirSync(app.dir), ['workbench.html']);
});

test('names that start the same are told apart', () => {
  const names = ['Implement landing page hero', 'Implement landing page footer', 'Fix login'];
  assert.equal(shortName(names[0], names), 'Implement… hero');
  assert.equal(shortName(names[1], names), 'Implement… footer');
  assert.equal(shortName(names[2], names), '');
  assert.equal(shortName('BookingCalendarContainer.test.tsx', ['BookingCalendarContainer.tsx']), '');
  assert.equal(shortName('The very same long session name', ['The very same long session name']), '');
});

const tab = (rank, more = {}) => ({ rank, width: 100, ...more });
test('the row keeps the active tab and the most recent ones', () => {
  const tabs = [tab(9), tab(2), tab(9), tab(0, { active: true }), tab(1)];
  assert.deepEqual([...pickVisible(tabs, 320)].sort(), [1, 3, 4]);
  assert.deepEqual([...pickVisible(tabs, 10)], [3]);
  assert.equal(pickVisible(tabs, 500).size, 5);
  assert.equal(pickVisible([], 500).size, 0);
});

test('many pinned tabs cannot push out the tabs in use', () => {
  const tabs = [tab(9, { pinned: true }), tab(9, { pinned: true }), tab(9, { pinned: true }), tab(0, { active: true }), tab(1)];
  assert.deepEqual([...pickVisible(tabs, 400)].sort(), [0, 1, 3, 4]);
});
