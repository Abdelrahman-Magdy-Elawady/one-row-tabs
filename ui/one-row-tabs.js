// Runs inside the VS Code window. It never replaces VS Code's tabs: it decides which of them are visible,
// and sends clicks to the real ones, so drag and drop, menus and settings keep working.
(() => {
  'use strict';

  const GAP = 2;

  /** "Landing page for Acme, pricing" next to "Landing page for Acme, footer" becomes "Landing… pricing". */
  function shortName(name, others) {
    let shared = 0;
    for (const other of others) {
      if (other === name) continue;
      let n = 0;
      while (n < name.length && name[n] === other[n]) n++;
      shared = Math.max(shared, n);
    }
    const cut = name.lastIndexOf(' ', shared) + 1;
    if (cut < 12) return '';
    return `${name.slice(0, Math.min(name.indexOf(' '), 10))}… ${name.slice(cut)}`;
  }

  /** Which tabs fit: the active one, pinned ones up to half the row, then the most recently used. */
  function pickVisible(tabs, room) {
    const show = new Set();
    let used = 0;
    const take = (i, limit) => {
      if (show.has(i)) return true;
      if (show.size && used + tabs[i].width > limit) return false;
      show.add(i);
      used += tabs[i].width;
      return true;
    };
    const active = tabs.findIndex(tab => tab.active);
    if (active >= 0) take(active, room);
    const order = tabs.map((_, i) => i).sort((a, b) => tabs[a].rank - tabs[b].rank || a - b);
    for (const i of order) if (tabs[i].pinned && !take(i, room / 2)) break;
    for (const i of order) if (!take(i, room)) break;
    return show;
  }

  if (typeof document === 'undefined') {
    module.exports = { shortName, pickVisible };
    return;
  }

  const make = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className }, props);

  // ---- Reading VS Code's tabs ----

  const titles = new Map(); // title bar of an editor group -> { id, observer }
  const recent = []; // tab keys, most recently used first
  let nextId = 1;
  let size = localStorage.getItem('one-row-tabs.size') || 'normal';
  let enabled = localStorage.getItem('one-row-tabs.off') !== '1';

  const stripsOf = title => [...title.querySelectorAll(':scope > .tabs-and-actions-container')];
  const tabsOf = strip => [...strip.querySelectorAll('.tabs-container > .tab')];
  const allTitles = () => [...titles.keys()].filter(title => title.isConnected);

  function sectionOf(label, resource) {
    if (label.classList.contains('terminal-tab')) return 'Terminals';
    if (/^webview-/.test(resource)) return /claude/i.test(resource) ? 'Claude' : /chatgpt|codex/i.test(resource) ? 'Codex' : 'Panels';
    return label.classList.contains('file-icon') ? 'Files' : 'Other';
  }

  function read(tab, title) {
    const label = tab.querySelector('.tab-label');
    const resource = tab.dataset.resourceName || '';
    const section = sectionOf(label, resource);
    const id = section === 'Files' || section === 'Other' ? label.getAttribute('aria-label') || resource : resource;
    return {
      tab,
      label,
      section,
      key: `${titles.get(title).id}:${section}:${id}`,
      name: label.querySelector('.label-name')?.textContent || tab.getAttribute('aria-label') || '',
      detail: label.querySelector('.label-description')?.textContent || '',
      active: tab.classList.contains('active'),
      pinned: tab.classList.contains('sticky'),
      dirty: tab.classList.contains('dirty'),
    };
  }

  function remember(key) {
    if (recent[0] === key) return;
    const at = recent.indexOf(key);
    if (at >= 0) recent.splice(at, 1);
    recent.unshift(key);
    recent.length = Math.min(recent.length, 300);
  }

  // ---- The row ----

  /** Only touches the page when something changed, since every write makes VS Code lay out again. */
  function setAttribute(el, name, value) {
    if (!el || (el.getAttribute(name) ?? '') === (value || '')) return;
    if (value) el.setAttribute(name, value);
    else el.removeAttribute(name);
  }

  const cutOff = new Map();
  function isCutOff(item) {
    // The name has less space when a button sits next to it.
    const key = `${item.name}|${item.detail}|${item.active || item.pinned || item.dirty}`;
    if (!cutOff.has(key)) {
      if (cutOff.size > 1000) cutOff.clear();
      item.label.querySelector('.label-name')?.removeAttribute('data-ort-short');
      const text = item.label.querySelector('.monaco-icon-label-container');
      // Measures the text itself: which element clips it differs between VS Code's classic and modern looks.
      const range = document.createRange();
      if (text) range.selectNodeContents(text);
      cutOff.set(key, !!text && range.getBoundingClientRect().width > text.clientWidth + 1);
    }
    return cutOff.get(key);
  }

  function layoutStrip(strip, title) {
    const bar = strip.querySelector('.tabs-container');
    let button = strip.querySelector(':scope > .ort-more');
    if (!bar) return;
    if (!button) {
      button = make('button', 'ort-more', { type: 'button' });
      button.append(make('span', 'ort-count'), make('span', 'codicon codicon-chevron-down'));
      button.addEventListener('click', () => (panel ? closePanel(true) : openPanel(button, true)));
      button.addEventListener('dblclick', event => event.stopPropagation());
      button.addEventListener('mousedown', event => {
        event.stopPropagation();
        event.preventDefault(); // keeps the focus in the editor, where closing the list returns to
      });
      bar.closest('.monaco-scrollable-element').after(button);
    }

    const items = tabsOf(strip).map(tab => read(tab, title));
    const names = items.map(item => item.name);
    for (const item of items) setAttribute(item.label.querySelector('.label-name'), 'data-ort-short', isCutOff(item) && shortName(item.name, names));
    for (const item of items) {
      const at = recent.indexOf(item.key);
      item.rank = at < 0 ? Infinity : at;
      item.width = item.tab.offsetWidth + GAP;
    }
    // Infinity - Infinity is NaN, which would break the sort.
    for (const item of items) if (item.rank === Infinity) item.rank = recent.length;

    const add = bar.querySelector('.tabs-bar-add-tab');
    const show = pickVisible(items, bar.clientWidth - (add ? add.offsetWidth : 0));
    items.forEach((item, i) => setAttribute(item.tab, 'data-ort-hidden', !show.has(i) && 'true'));
    if (bar.scrollLeft) bar.scrollLeft = 0;

    const hidden = items.length - show.size;
    const count = hidden ? `+${hidden}` : '';
    if (button.firstChild.textContent !== count) button.firstChild.textContent = count;
    button.setAttribute('aria-label', hidden ? `Show all tabs, ${hidden} hidden` : 'Show all tabs');
    button.setAttribute('aria-haspopup', 'dialog');
  }

  function layoutTitle(title) {
    const group = titles.get(title);
    if (!group || !title.isConnected) return;
    if (enabled) {
      title.setAttribute('data-ort', size);
      const active = stripsOf(title).flatMap(tabsOf).find(tab => tab.classList.contains('active'));
      if (active && (title.closest('.editor-group-container.active') || recent.length === 0)) remember(read(active, title).key);
      for (const strip of stripsOf(title)) layoutStrip(strip, title);
    }
    makeRoom(title, group);
    if (panel) renderPanel();
    // Our own changes are not news.
    group.observer.takeRecords();
  }

  // ---- Taller tabs ----

  /** VS Code places the editor below the tab bar and only measures the bar during a layout. Check that they still meet. */
  function makeRoom(title, group) {
    if (size === 'normal' && !group.wasBig) return;
    group.wasBig = size !== 'normal';
    cancelAnimationFrame(group.check);
    // VS Code does its own layout in the next frame, so look in the one after.
    group.check = requestAnimationFrame(() => {
      group.check = requestAnimationFrame(() => {
        const box = title.closest('.editor-group-container');
        const editor = box?.querySelector(':scope > .editor-container');
        if (!editor || !title.isConnected || !title.offsetHeight) return;
        const gap = Math.round(box.getBoundingClientRect().bottom - editor.getBoundingClientRect().bottom);
        const waiting = group.wasBig && stripsOf(title).some(strip => strip.offsetHeight && !strip.classList.contains('wrapping'));
        if (!gap && !waiting) return void (group.asked = '');
        // Never ask twice for the same state, in case VS Code has its own reason for it.
        const state = `${size} ${title.offsetHeight} ${gap} ${waiting}`;
        if (state === group.asked) return;
        group.asked = state;
        askForLayout();
        makeRoom(title, group);
      });
    });
  }

  /** VS Code skips a layout when the window has the same size as before, so it sees one pixel less for a moment. */
  function askForLayout() {
    const real = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    const height = window.innerHeight;
    if (!real?.configurable) return;
    try {
      Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => height - 1 });
      window.dispatchEvent(new Event('resize'));
    } finally {
      Object.defineProperty(window, 'innerHeight', real);
    }
    window.dispatchEvent(new Event('resize'));
  }

  function setSize(value) {
    if (!value || value === size) return;
    size = value;
    localStorage.setItem('one-row-tabs.size', value); // the next start has the right size from the first moment
    cutOff.clear();
    allTitles().forEach(layoutTitle);
  }

  function watch(title) {
    const observer = new MutationObserver(() => {
      observeAll();
      layoutTitle(title);
    });
    const group = title.closest('.editor-group-container');
    // Strips come and go when tab settings change, so this runs again after every change.
    const observeAll = () => {
      observer.observe(title, { childList: true });
      if (group) observer.observe(group, { attributes: true, attributeFilter: ['class'] });
      for (const strip of stripsOf(title)) {
        observer.observe(strip, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'aria-label'] });
      }
    };
    titles.set(title, { id: nextId++, observer, wasBig: false, asked: '', check: 0 });
    observeAll();
    sizes.observe(title);
    layoutTitle(title);
  }

  // A group cannot appear, move or go away without resizing a title bar we already know.
  const sizes = new ResizeObserver(entries => {
    findTitles();
    for (const entry of entries) layoutTitle(entry.target);
  });

  function findTitles() {
    for (const [title, group] of titles) {
      if (title.isConnected) continue;
      group.observer.disconnect();
      sizes.unobserve(title);
      titles.delete(title);
    }
    for (const title of document.querySelectorAll('.part.editor .editor-group-container > .title')) {
      if (!titles.has(title)) watch(title);
    }
  }

  function setEnabled(value) {
    if (enabled === value) return;
    enabled = value;
    if (value) localStorage.removeItem('one-row-tabs.off');
    else localStorage.setItem('one-row-tabs.off', '1');
    if (!value) {
      closePanel(false);
      for (const title of allTitles()) {
        title.removeAttribute('data-ort');
        for (const el of title.querySelectorAll('.ort-more')) el.remove();
        for (const el of title.querySelectorAll('[data-ort-hidden]')) el.removeAttribute('data-ort-hidden');
        for (const el of title.querySelectorAll('[data-ort-short]')) el.removeAttribute('data-ort-short');
      }
    }
    allTitles().forEach(layoutTitle);
  }

  // ---- The list of all tabs ----

  const SECTIONS = ['Files', 'Claude', 'Codex', 'Panels', 'Terminals', 'Other'];
  let panel = null; // { root, box, input, list, rows, selected, lastFocus }

  const everyTab = () => allTitles().flatMap(title => stripsOf(title).flatMap(tabsOf).map(tab => read(tab, title)));
  const findTab = key => everyTab().find(item => item.key === key)?.tab;

  function goTo(key) {
    const tab = findTab(key);
    closePanel(false);
    for (const type of ['mousedown', 'mouseup']) tab?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  }

  // The button VS Code puts on a tab: closes it, or unpins it when it is pinned.
  const pressTabButton = key => findTab(key)?.querySelector('.tab-actions .action-label')?.click();

  function openPanel(anchor, animate) {
    if (!anchor) return;
    const root = make('div', 'ort-layer');
    root.dataset.ort = size;
    const box = make('div', `ort-panel${animate ? ' ort-animate' : ''}`);
    const input = make('input', 'ort-find', { type: 'text', placeholder: 'Find a tab', spellcheck: false });
    const list = make('div', 'ort-list show-file-icons', { id: 'ort-list' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'All tabs');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Open tabs');
    for (const [name, value] of Object.entries({ role: 'combobox', 'aria-label': 'Find a tab', 'aria-controls': 'ort-list', 'aria-expanded': 'true', 'aria-autocomplete': 'list' })) input.setAttribute(name, value);
    box.append(input, list);
    root.append(box);

    const at = anchor.getBoundingClientRect();
    box.style.top = `${at.bottom + 4}px`;
    box.style.right = `${Math.max(8, Math.min(window.innerWidth - at.right, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.maxHeight = `${Math.max(200, window.innerHeight - at.bottom - 40)}px`;

    // The previous tab is selected, so the shortcut followed by Enter goes back and forth.
    panel = { root, box, input, list, rows: [], selected: recent[1], lastFocus: document.activeElement };
    root.addEventListener('mousedown', event => {
      if (event.target !== root) return;
      event.preventDefault();
      closePanel(true);
    });
    input.addEventListener('input', () => {
      panel.selected = undefined;
      renderPanel();
    });
    box.addEventListener('keydown', onPanelKey);
    document.querySelector('.monaco-workbench').append(root);
    renderPanel();
    input.focus();
  }

  function closePanel(restoreFocus) {
    if (!panel) return;
    const { root, lastFocus } = panel;
    panel = null;
    root.remove();
    if (restoreFocus) lastFocus?.focus?.();
  }

  function renderPanel() {
    const { input, list, box } = panel;
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    const tabs = everyTab();
    if (!tabs.length) return closePanel(true);
    const groups = allTitles();
    const scroll = list.scrollTop;
    const rows = [];
    const sections = SECTIONS.map(section => {
      const items = tabs.filter(item => item.section === section && words.every(word => `${item.name} ${item.detail} ${section}`.toLowerCase().includes(word)));
      if (!items.length) return null;
      const el = make('div', 'ort-section');
      const heading = make('div', 'ort-heading', { textContent: section });
      heading.append(make('span', '', { textContent: items.length }));
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', section);
      el.append(heading, ...items.map(item => rowFor(item, groups, rows)));
      return el;
    });
    panel.rows = rows;
    list.replaceChildren(...sections.filter(Boolean));
    if (!rows.length) list.append(make('div', 'ort-empty', { textContent: `No open tab matches “${input.value.trim()}”` }));
    box.classList.toggle('ort-none', !rows.length);
    list.scrollTop = scroll;
    const selected = rows.find(row => row.key === panel.selected) || (!words.length && rows.find(row => !row.active)) || rows[0];
    select(selected?.key);
  }

  function rowFor(item, groups, rows) {
    const el = make('div', `ort-row${item.active ? ' ort-current' : ''}`, { id: `ort-row-${rows.length}`, title: item.detail ? `${item.name}  ${item.detail}` : item.name });
    el.setAttribute('role', 'option');
    // The tab's own label brings the right icon for every icon theme.
    const label = item.label.cloneNode(true);
    label.classList.remove('tab-label');
    label.querySelector('[data-ort-short]')?.removeAttribute('data-ort-short');
    label.removeAttribute('aria-label');
    if (!item.name) label.querySelector('.label-name')?.append('Untitled');
    el.append(label);
    const group = groups.findIndex(title => title.contains(item.tab));
    if (groups.length > 1) el.append(make('span', 'ort-note', { textContent: `Group ${group + 1}` }));
    const button = make('span', `ort-close codicon codicon-${item.pinned ? 'pinned' : item.dirty ? 'circle-filled' : 'close'}`, { title: item.pinned ? 'Unpin' : 'Close' });
    if (item.pinned || item.dirty) button.classList.add('ort-always');
    button.addEventListener('click', event => {
      event.stopPropagation();
      pressTabButton(item.key);
      panel?.input.focus();
    });
    el.append(button);
    el.addEventListener('mousemove', () => panel?.selected === item.key || select(item.key, false));
    el.addEventListener('mousedown', event => event.preventDefault());
    el.addEventListener('click', () => goTo(item.key));
    rows.push({ el, key: item.key, active: item.active });
    return el;
  }

  function select(key, scroll = true) {
    panel.selected = key;
    for (const row of panel.rows) {
      const on = row.key === key;
      row.el.classList.toggle('ort-selected', on);
      row.el.setAttribute('aria-selected', String(on));
      if (!on) continue;
      panel.input.setAttribute('aria-activedescendant', row.el.id);
      if (scroll) row.el.scrollIntoView({ block: 'nearest' });
    }
  }

  function onPanelKey(event) {
    if (event.isComposing) return;
    const { rows, selected } = panel;
    const at = rows.findIndex(row => row.key === selected);
    const move = step => rows.length && select(rows[(at + step + rows.length) % rows.length].key);
    const ctrl = event.ctrlKey || event.metaKey;
    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) move(1);
    else if (event.key === 'ArrowUp' || event.key === 'Tab') move(-1);
    else if (event.key === 'Enter') selected && goTo(selected);
    else if (event.key === 'Escape') closePanel(true);
    else if (ctrl && event.code === 'KeyW') {
      if (rows.length > 1) panel.selected = rows[at + 1 < rows.length ? at + 1 : at - 1].key;
      pressTabButton(selected);
    } else {
      // Typing stays here. Shortcuts still reach VS Code.
      if (!ctrl && !event.altKey) event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  // ---- Talking to the extension ----

  let signal = null;
  let signalValue = null;
  let goodbye = 0;

  function readSignal() {
    if (!signal?.isConnected) signal = document.querySelector('.part.statusbar [id$=".oneRowTabsSignal"]');
    if (!signal) {
      // The extension was disabled or removed, or its host is restarting. Only give up on the first two.
      signalValue = null;
      goodbye ||= setTimeout(() => setEnabled(false), 60_000);
      return;
    }
    clearTimeout(goodbye);
    goodbye = 0;
    setEnabled(true);
    const value = signal.querySelector('[aria-label^="one-row-tabs"]')?.getAttribute('aria-label') ?? null;
    if (value === signalValue) return;
    const [, count, newSize] = value?.split(' ') ?? [];
    const [, lastCount] = signalValue?.split(' ') ?? [];
    signalValue = value;
    setSize(newSize);
    if (lastCount === undefined || count === lastCount) return;
    if (panel) closePanel(true);
    else {
      const title = allTitles().find(el => el.closest('.editor-group-container.active')) || allTitles()[0];
      // Below the last row, so that no tabs are covered when pinned tabs have their own row.
      openPanel([...(title?.querySelectorAll('.tabs-and-actions-container:not(.empty) > .ort-more') ?? [])].pop(), false);
    }
  }

  const wait = setInterval(() => {
    const status = document.querySelector('.part.statusbar');
    if (!status || !document.querySelector('.part.editor .editor-group-container > .title')) return;
    clearInterval(wait);
    findTitles();
    new MutationObserver(readSignal).observe(status, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] });
    readSignal();
  }, 50);
})();
