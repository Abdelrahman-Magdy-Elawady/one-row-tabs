// VS Code runs this after the extension is uninstalled. It puts workbench.html back as it was.
const fs = require('fs');
const path = require('path');
const { remove } = require('./patch');

try {
  remove(JSON.parse(fs.readFileSync(path.join(__dirname, 'app-root.json'), 'utf8')));
} catch {
  // Never turned on, or VS Code was updated since and has a fresh workbench.html already.
}
