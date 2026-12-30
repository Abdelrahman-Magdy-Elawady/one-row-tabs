const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const patch = require('./patch');

const ON = 'on';
const WRAP = 'turnedOnWrapTabs';

/** @param {vscode.ExtensionContext} context */
exports.activate = async context => {
  const { appRoot } = vscode.env;
  // Only a window that loaded after the edit has the new tab bar.
  let live = false;
  try {
    live = patch.isApplied(appRoot);
  } catch {}

  // The tab bar lives in the window, not in the extension host. This hidden status bar item is how the two talk:
  // its presence says the extension is running, a new number says "show all tabs", and the last word is the size.
  const signal = vscode.window.createStatusBarItem('oneRowTabsSignal', vscode.StatusBarAlignment.Right, -10000);
  signal.name = 'One Row Tabs';
  signal.text = '$(layers)';
  let count = 0;
  const send = () => {
    const size = vscode.workspace.getConfiguration('oneRowTabs').get('size');
    signal.accessibilityInformation = { label: `one-row-tabs ${count} ${size}` };
    // VS Code only makes room for a taller tab bar while its wrapping is on. We still keep one row.
    const editor = vscode.workspace.getConfiguration('workbench.editor');
    if (size !== 'normal' && !editor.get('wrapTabs')) {
      context.globalState.update(WRAP, true);
      editor.update('wrapTabs', true, vscode.ConfigurationTarget.Global);
    }
  };
  if (live) {
    send();
    signal.show();
    // The uninstall script runs outside VS Code and has no other way to find this folder.
    fs.writeFileSync(path.join(__dirname, 'app-root.json'), JSON.stringify(appRoot));
  }

  const reload = async message => {
    if (await vscode.window.showInformationMessage(message, 'Reload Window')) {
      await vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
  };

  const turnOn = async message => {
    try {
      patch.apply(appRoot);
    } catch (error) {
      vscode.window.showErrorMessage(explain(error, appRoot));
      return;
    }
    await context.globalState.update(ON, true);
    fs.writeFileSync(path.join(__dirname, 'app-root.json'), JSON.stringify(appRoot));
    await reload(message);
  };

  const turnOff = async () => {
    try {
      patch.remove(appRoot);
    } catch (error) {
      vscode.window.showErrorMessage(explain(error, appRoot));
      return;
    }
    await context.globalState.update(ON, false);
    if (context.globalState.get(WRAP)) {
      await vscode.workspace.getConfiguration('workbench.editor').update('wrapTabs', undefined, vscode.ConfigurationTarget.Global);
      await context.globalState.update(WRAP, undefined);
    }
    await reload('One Row Tabs is off. Reload the window to get the original tabs back.');
  };

  const show = () => {
    const tabs = vscode.workspace.getConfiguration('workbench.editor').get('showTabs');
    if (live && tabs === 'multiple') {
      count++;
      send();
    } else vscode.commands.executeCommand('workbench.action.showAllEditorsByMostRecentlyUsed');
  };

  context.subscriptions.push(
    signal,
    vscode.workspace.onDidChangeConfiguration(event => live && event.affectsConfiguration('oneRowTabs') && send()),
    vscode.commands.registerCommand('oneRowTabs.show', show),
    vscode.commands.registerCommand('oneRowTabs.turnOn', () => turnOn('One Row Tabs is on. Reload the window to see it.')),
    vscode.commands.registerCommand('oneRowTabs.turnOff', turnOff)
  );

  const on = context.globalState.get(ON);
  if (on && !live) {
    // A VS Code update replaces workbench.html, and an update of this extension changes what goes into it.
    turnOn('One Row Tabs was set up again after an update. Reload the window to see it.');
  } else if (on === undefined) {
    const answer = await vscode.window.showInformationMessage(
      'One Row Tabs changes the VS Code tab bar itself, so it has to edit one VS Code file (workbench.html). VS Code may then say its installation is "corrupt" or "unsupported". You can undo this at any time with "One Row Tabs: Turn Off".',
      'Turn On',
      'Not Now'
    );
    if (answer === 'Turn On') turnOn('One Row Tabs is on. Reload the window to see it.');
    else if (answer === 'Not Now') context.globalState.update(ON, false);
  }
};

function explain(error, appRoot) {
  if (error.code !== 'EACCES' && error.code !== 'EPERM' && error.code !== 'EROFS') {
    return `One Row Tabs could not change the tab bar: ${error.message}`;
  }
  const fix = {
    win32: 'Close VS Code, start it once with "Run as administrator", then run "One Row Tabs: Turn On" again.',
    darwin: 'Allow VS Code under System Settings > Privacy & Security > App Management, then try again.',
  }[process.platform] || `Make this folder writable for your user, then try again: ${appRoot}`;
  return `One Row Tabs is not allowed to change VS Code's files. ${fix}`;
}
