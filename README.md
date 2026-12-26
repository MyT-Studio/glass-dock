# Glass Dock

[العربية](README.ar.md) · **English**

A slim glass drawer on the edge of your Windows desktop — real apps, files and folders you drag and drop, with Android-style folders, in Arabic and English.

![Dock with the Start menu apps panel](docs/panel-en.png)

## Features

- **Drag & drop to add** — drag any app, file or folder from Explorer or the desktop and drop it on the dock.
- **Drag to remove** — drag an icon onto the remove box (shown while dragging).
- **Android-style folders** — drop an icon onto another to merge them into one folder; unpack it from the right-click menu.
- **Start menu apps panel** — 120+ installed apps, searchable in Arabic or English, sorted alphabetically.
- **Auto-hide** — a tongue (three dots) sits on the screen edge; hover to open, hide 0.5 s after leaving. Silences itself in fullscreen.
- **Free placement** — drag the tongue to any edge (right/left/top/bottom) and any position, and it stays there.
- **Arabic / English** — from the dock's right-click menu: "Language: العربية".
- **Run at Windows startup** — optional, from the same menu.

## Installation (Windows 10 / 11)

1. Download the right file from Releases:

| File | Devices |
|---|---|
| `GlassDock-win-x64-v0.2.1.zip` | Most PCs (Intel / AMD) |
| `GlassDock-win-arm64-v0.2.1.zip` | Snapdragon / ARM devices |

2. Extract to a permanent folder such as `C:\Tools\GlassDock` — don't run it from inside the ZIP.
3. Run `GlassDock.exe` — the tongue appears on the right edge. Hover it to open the dock.
4. (Optional) Right-click the dock → "Run at Windows startup".

> **First run only:** Windows SmartScreen may warn because the build is not code-signed. Click "More info" → "Run anyway".

- No installer, no admin rights, no Node or Electron needed on your machine.
- Your data (icons, order, settings) lives in `%APPDATA%\GlassDock`.
- To uninstall: turn off "Run at Windows startup", close the dock, delete the folder.

## Usage

| Action | How |
|---|---|
| Add | Drag a file/app/folder onto the dock, or use the panel's "Add" |
| Open | Single click |
| Rename | Right-click → "Rename" |
| Folder | Drag an icon onto another icon |
| Remove | Drag the icon to the remove box |
| Move | Right-click → "Free move…", then drag the tongue to the edge or spot you want |
| Language | Right-click → "Language: …" |

## Build from source

```bash
cd app
npm install
npm run build:arm64   # or build:x64
```

Output goes to `../dist/GlassDock-win32-<arch>`.

```
app/     Electron app: main.js, preload.js, ui/, scripts/ (PowerShell for icons and fullscreen watching)
build/   App icon
docs/    Documentation images
tools/   Dev scripts (screenshots, experiments)
```

## License

MIT © 2026 MyT Studio
