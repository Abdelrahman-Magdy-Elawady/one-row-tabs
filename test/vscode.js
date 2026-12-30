// Checks the extension in a real VS Code that is separate from yours: node test/vscode.js [version] [--shots]
// Run it whenever VS Code updates. A failing line tells you which part of the tab bar changed.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const { downloadAndUnzipVSCode } = require('@vscode/test-electron');
const patch = require('../patch');

const args = process.argv.slice(2);
const version = args.find(arg => !arg.startsWith('--')) || 'stable';
const shots = args.includes('--shots');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ort-run-'));
const settingsFile = path.join(temp, 'data', 'User', 'settings.json');
const ROW = '.tabs-and-actions-container:not(.empty)';
let failed = 0;

const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : `  ${JSON.stringify(detail)}`}`);
};
const settings = more => {
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({
    'workbench.startupEditor': 'none', 'workbench.editor.enablePreview': false, 'workbench.editor.wrapTabs': true,
    'update.mode': 'none', 'telemetry.telemetryLevel': 'off', 'chat.disableAIFeatures': true, 'window.restoreWindows': 'none', ...more,
  }));
};
const findAppRoot = exe => {
  const dir = path.dirname(exe);
  const roots = [path.join(dir, 'resources/app'), path.join(dir, '../Resources/app')];
  for (const name of fs.readdirSync(dir)) roots.push(path.join(dir, name, 'resources/app'));
  return roots.find(root => fs.existsSync(path.join(root, 'product.json')));
};

async function main() {
  const exe = await downloadAndUnzipVSCode({ version, cachePath: path.join(os.tmpdir(), 'one-row-tabs-vscode'), reporter: { report() {}, error: console.error } });
  const appRoot = findAppRoot(exe);
  patch.remove(appRoot);
  const original = fs.readFileSync(patch.findPage(appRoot));
  console.log(`VS Code ${JSON.parse(fs.readFileSync(path.join(appRoot, 'product.json'), 'utf8')).version}`);
  settings({});

  // Started from a VS Code terminal, these variables would make the new one attach to yours.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(VSCODE|ELECTRON)_/.test(key)));
  const port = 9400 + Math.floor(Math.random() * 500);
  const code = spawn(exe, [
    path.join(__dirname, 'workspace'), `--user-data-dir=${path.join(temp, 'data')}`, `--extensions-dir=${path.join(temp, 'ext')}`,
    `--extensionDevelopmentPath=${path.join(__dirname, '..')}`, `--extensionDevelopmentPath=${path.join(__dirname, 'fixture')}`,
    `--remote-debugging-port=${port}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--no-sandbox',
  ], { env, stdio: 'ignore' });

  let browser;
  try {
    for (let i = 0; !browser && i < 100; i++) {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => new Promise(done => setTimeout(done, 200)));
    }
    let page;
    for (let i = 0; !page && i < 100; i++) {
      page = browser.contexts()[0].pages().find(p => p.url().includes('workbench.html'));
      if (!page) await new Promise(done => setTimeout(done, 200));
    }
    page.setDefaultTimeout(20_000);
    await steps(page, appRoot, original).catch(async error => {
      const picture = path.join(os.tmpdir(), 'one-row-tabs-failure.png');
      await page.screenshot({ path: picture }).catch(() => {});
      throw new Error(`${error.message.split('\n')[0]}  See ${picture}`);
    });
  } finally {
    const session = await browser?.newBrowserCDPSession().catch(() => null);
    await session?.send('Browser.close').catch(() => {});
    code.kill();
    patch.remove(appRoot);
  }
}

async function steps(page, appRoot, original) {
  const ready = () => page.getByText('fixture ready').waitFor({ state: 'attached' });
  const button = name => page.getByRole('button', { name }).first().click();
  // Only the editor area, so the text is still readable at the width of the README.
  const shot = async (name, height) => {
    const { x, y, width } = await page.locator('.part.editor').boundingBox();
    await page.screenshot({ path: path.join(__dirname, '..', 'media', `screenshot-${name}.png`), clip: { x, y, width, height } });
  };
  const pause = ms => page.waitForTimeout(ms);
  const command = async name => {
    await page.keyboard.press('Control+Shift+P');
    await page.locator('.quick-input-widget input').first().waitFor();
    await page.keyboard.type(name);
    await page.locator('.quick-input-widget .monaco-list-row', { hasText: name }).first().click();
  };
  const state = () => page.evaluate(row => {
    const rows = [...document.querySelectorAll(row)];
    const tabs = rows.flatMap(el => [...el.querySelectorAll('.tab')]);
    const visible = tab => tab.checkVisibility({ visibilityProperty: true });
    const shown = tabs.filter(visible);
    return {
      // The editor has to end where its group ends, also below a taller tab bar
      gap: Math.max(...[...document.querySelectorAll('.editor-group-container')].map(el => Math.abs(el.getBoundingClientRect().bottom - el.querySelector(':scope > .editor-container').getBoundingClientRect().bottom))),
      text: Math.max(...tabs.map(tab => parseFloat(getComputedStyle(tab.querySelector('.tab-label')).fontSize))),
      heights: rows.map(el => el.offsetHeight),
      modern: !!document.querySelector('.modern-ui-tabs'),
      tabs: tabs.length,
      shown: shown.length,
      more: rows.map(el => el.querySelector('.ort-count')?.textContent),
      active: tabs.filter(tab => tab.classList.contains('active')).map(tab => tab.querySelector('.label-name').textContent),
      activeShown: tabs.filter(tab => tab.classList.contains('active')).every(visible),
      inside: rows.every(el => {
        const bar = el.querySelector('.tabs-container').getBoundingClientRect();
        return [...el.querySelectorAll('.tab')].every(tab => !visible(tab) || tab.getBoundingClientRect().right <= bar.right + 1);
      }),
      // Space after the name of a tab that has no button showing
      slack: Math.max(0, ...shown.filter(tab => !tab.matches('.active, .sticky, .dirty')).map(tab => tab.getBoundingClientRect().right - tab.querySelector('.tab-label').getBoundingClientRect().right)),
      short: [...document.querySelectorAll('[data-ort-short]')].map(el => el.getAttribute('data-ort-short')),
    };
  }, ROW);
  const list = page.locator('.ort-panel');
  const pick = async text => {
    await page.keyboard.press('Alt+Q');
    await list.waitFor();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await pause(400);
  };

  // The first start of a freshly downloaded VS Code is slow.
  await page.getByText('fixture ready').waitFor({ state: 'attached', timeout: 60_000 });
  await button('Turn On');
  await button('Reload Window');
  await page.locator('.title[data-ort]').first().waitFor({ state: 'attached' });
  await ready();
  await pause(500);
  await page.locator('.notifications-toasts .codicon-notifications-clear').first().click({ timeout: 1500 }).catch(() => {});

  let now = await state();
  check('one row, although wrapTabs is on', now.heights.length === 1 && now.heights[0] <= 35, now);
  check('no tab is cut off by the edge', now.inside, now);
  check('the button counts the hidden tabs', now.more[0] === `+${now.tabs - now.shown}` && now.shown > 1, now);

  await page.keyboard.press('Alt+Q');
  await pause(300);
  check('Alt+Q works inside a terminal', await list.count() === 1);
  check('the list has every tab', await page.locator('.ort-row').count() === now.tabs, now);
  check('sections', (await page.locator('.ort-heading').allTextContents()).join() === 'Files4,Claude8,Terminals1', await page.locator('.ort-heading').allTextContents());
  await page.keyboard.press('Escape');
  check('Esc closes the list', await list.count() === 0);

  await pick('pricing');
  now = await state();
  check('typing and Enter opens a tab', now.active[0] === 'Implement the landing page pricing table' && now.activeShown, now);
  await pick('footer');
  now = await state();
  check('names that start the same are told apart', now.short.includes('Implement… footer links') && now.short.includes('Implement… pricing table'), now.short);

  const editor = await page.locator('.editor-group-container.active > .editor-container').boundingBox();
  await page.mouse.click(editor.x + 200, editor.y + 150);
  await pause(300);
  check('(the focus is inside a webview)', await page.evaluate(() => document.activeElement.tagName) === 'IFRAME');
  await pick('');
  now = await state();
  check('Alt+Q, Enter goes back to the previous tab', now.active[0] === 'Implement the landing page pricing table', now.active);

  await pick('style.css');
  if (shots) {
    settings({ 'oneRowTabs.size': 'large' });
    await pause(1500);
    await shot('large', 130);
    settings({});
    await pause(1500);
  }
  await page.keyboard.press('Alt+Q');
  await pause(300);
  if (shots) await shot('list', 590);
  await page.keyboard.type('testimonials');
  await page.keyboard.press('Control+W');
  await pause(500);
  const after = await state();
  check('Ctrl+W in the list closes that tab only', after.tabs === now.tabs - 1 && after.active[0] === 'style.css' && await list.count() === 1, after);
  await page.keyboard.press('Escape');

  await page.locator('.monaco-editor textarea, .monaco-editor .native-edit-context').first().focus();
  await page.keyboard.type('a');
  await pause(300);
  check('an unsaved tab is marked in the list', await (async () => {
    await page.keyboard.press('Alt+Q');
    await pause(300);
    const dots = await page.locator('.ort-row .codicon-circle-filled').count();
    await page.keyboard.press('Escape');
    return dots;
  })() === 1);
  await page.keyboard.press('Control+Z');

  settings({ 'workbench.editor.pinnedTabSizing': 'shrink' });
  await pause(500);
  await command('One Row Tabs: Show All Tabs');
  await pause(400);
  check('the command palette opens the list', await list.count() === 1);
  await page.keyboard.press('Escape');

  await page.keyboard.press('Control+\\');
  await pause(900);
  now = await state();
  check('a split gives two rows of tabs, each in its own group', now.heights.length === 2 && now.inside && now.activeShown, now);
  await page.keyboard.press('Alt+Q');
  await pause(300);
  check('the list covers both groups', await page.locator('.ort-row').count() === now.tabs && await page.locator('.ort-note').count() === now.tabs);
  await page.keyboard.press('Escape');

  // New users get VS Code's modern look, others still have the classic one. Both have to work.
  for (const modern of [true, false]) {
    settings({ 'workbench.experimental.modernUI': modern });
    await pause(1500);
    now = await state();
    const look = modern ? 'modern' : 'classic';
    check(`${look} look: one row, short names, no wasted space`, now.heights.every(h => h <= 35) && now.inside && now.short.length === 3 && now.slack <= 12 && now.modern === modern, now);
  }

  // The classic look stays on from here. VS Code 1.151 itself leaves a gap when the look changes after this step.
  settings({ 'workbench.experimental.modernUI': false, 'workbench.editor.showTabs': 'single' });
  await pause(700);
  await page.keyboard.press('Alt+Q');
  await pause(500);
  check('without a tab bar, Alt+Q opens the VS Code list', await list.count() === 0 && await page.locator('.quick-input-widget:visible').count() === 1);
  await page.keyboard.press('Escape');
  settings({ 'workbench.experimental.modernUI': false });
  await pause(700);
  now = await state();
  check('the tab bar comes back', now.heights.every(h => h <= 35) && now.more.every(text => text !== undefined), now);

  // wrapTabs is off here, so this also checks that choosing a size turns it on.
  for (const [size, height] of [['large', 46], ['extraLarge', 56], ['normal', 35]]) {
    settings({ 'workbench.experimental.modernUI': false, 'workbench.editor.wrapTabs': false, 'oneRowTabs.size': size });
    await pause(1500);
    now = await state();
    check(`size ${size}: ${height}px, the editor fits below it`, now.heights.every(h => h === height) && now.gap <= 1 && now.inside, now);
    if (size === 'large') {
      await page.keyboard.press('Control+\\');
      await pause(900);
      now = await state();
      check('a new group gets the size too', now.heights.length === 3 && now.heights.every(h => h === 46) && now.gap <= 1, now);
    }
  }

  await command('One Row Tabs: Turn Off');
  await button('Reload Window');
  await page.waitForFunction(() => !document.querySelector('[data-ort]') && document.querySelector('.tab'));
  check('Turn Off restores workbench.html byte for byte', original.equals(fs.readFileSync(patch.findPage(appRoot))));
}

main()
  .catch(error => {
    failed++;
    console.log(`FAIL  ${error.message}`);
  })
  .finally(() => {
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
    console.log(failed ? `${failed} failed` : 'all passed');
    process.exit(failed ? 1 : 0);
  });
