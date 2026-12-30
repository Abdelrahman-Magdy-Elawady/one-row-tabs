# One Row Tabs

A calm, modern tab bar for VS Code. Your tabs stay on one row, you can read their names, and every open tab is one shortcut away.

![Tabs with their full names on one row, with the list of all open tabs below, sorted into files, Claude chats and terminals](media/screenshot-list.png)

## What changes

- **One row, always.** No wrapping and no sideways scrolling. The row keeps the tabs you used last, and a `+9` button holds the rest.
- **Names in full.** Tabs are never squeezed and long names are not cut off. Tabs that no longer fit move behind the button.
- **A list of everything.** Press `Alt+Q` or click the button to see all open tabs with their full names, sorted into files, Claude and Codex chats, terminals and other panels.
- **Fast switching.** The tab you came from is already selected, so `Alt+Q` then `Enter` goes back and forth. Or type a few letters of any name.

It uses the colors of your theme and the icons of your icon theme. Dragging, right-click menus, pinning and VS Code's own tab settings keep working.

## Taller tabs

For tabs that are easier to see and click, open Settings, search for `oneRowTabs.size` and choose **Large** or **Extra Large**. The tabs and the rows in the list get taller. The text keeps its size.

![The same tabs in the Large size](media/screenshot-large.png)

## In the list

| Key | What it does |
| --- | --- |
| Type | Find a tab by name, folder or kind |
| `↑` `↓` or `Tab` | Move |
| `Enter` | Go to the tab |
| `Ctrl+W` / `Cmd+W` | Close the selected tab |
| `Esc` or `Alt+Q` | Close the list |

To use another shortcut, open Keyboard Shortcuts and search for "One Row Tabs". If you have your own `terminal.integrated.commandsToSkipShell` setting, add `oneRowTabs.show` to it so the shortcut also works inside terminals.

## Please read before turning it on

VS Code has no official way for an extension to redesign the tab bar. One Row Tabs therefore edits one of VS Code's own files, `workbench.html`, to load a style sheet and a script. It asks you first.

- **VS Code will notice.** It may say "Your Code installation appears to be corrupt" and add "[Unsupported]" to the window title. That message is about this edit. Choose **Don't Show Again** from its gear menu.
- **Updates undo the edit.** After a VS Code update, One Row Tabs sets itself up again and asks you to reload the window.
- **You can undo it.** Run **One Row Tabs: Turn Off** and reload. The file goes back to exactly what it was. Uninstalling does the same once VS Code has restarted, which can take two starts.
- **Some installs need permission.** If VS Code is installed for all users, start it once as administrator to turn this on.

A large VS Code update can change the tab bar in a way this extension does not know yet. If something looks wrong, turn it off and [report it](https://github.com/Abdelrahman-Magdy-Elawady/one-row-tabs/issues) with your VS Code version.

The extension collects no data and makes no network requests.

## Limits

- Claude Code shortens its own session names to 25 characters before VS Code gets them, so those tabs can still end in `…`.
- Editors moved to their own floating window keep the original tab bar.
- The list needs `workbench.editor.showTabs` set to `multiple`, which is the default. Otherwise `Alt+Q` opens VS Code's own list of editors.
