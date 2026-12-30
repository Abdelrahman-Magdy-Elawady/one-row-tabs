// Opens the kind of crowded window the extension is for.
const vscode = require('vscode');
const NAMES = ['Tailwind config cleanup', 'Connect Stripe webhooks', 'Booking calendar bug', 'Prompt library rewrite', 'Implement the landing page hero section', 'Implement the landing page pricing table', 'Implement the landing page footer links', 'Implement the landing page testimonials'];
exports.activate = async () => {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  for (const name of NAMES) {
    vscode.window.createWebviewPanel('claudeVSCodePanel', name, vscode.ViewColumn.One).webview.html = `<h1>${name}</h1><textarea></textarea>`;
  }
  for (const file of await vscode.workspace.findFiles('**/*')) await vscode.window.showTextDocument(file, { preview: false });
  vscode.window.createTerminal({ name: 'dev server', location: vscode.TerminalLocation.Editor }).show();
  const ready = vscode.window.createStatusBarItem();
  ready.text = 'fixture ready';
  ready.show();
};
