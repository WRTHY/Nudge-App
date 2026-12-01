# Task Tracker

A small desktop app for keeping tasks and projects moving. Add things as they come up, grouped into sections you name (Work, Personal, Music…). It tracks how long since you last touched each one and suggests what to pick up next, so the projects you care about don't quietly slip out of mind.

Everything is stored offline in a local SQLite database on your machine. No account, no server.

## How it decides what's next

Each item gets a score:

- **Days since you last touched it** (or since you added it, if you haven't started).
- **Plus 0.6 × days since anything in its section was touched**, capped at 30. This is what stops a whole area of your life (say, Music) going quiet while work keeps you busy.
- **Plus 4** if you marked it as a priority (add `!` to the end when you type it).

Anything you've already touched today, or skipped with **Not today**, is left out until tomorrow. Finished one-off tasks drop off the list.

The weights live in [`src/renderer/scoring.mjs`](src/renderer/scoring.mjs) if you want to tune them.

## Using it

- **Ongoing** items (projects, habits) get a tick each day you work on them. Tick again to undo today.
- **One-off** items are done once and disappear.
- Click an item's name to rename it, move it to another section, change its type, mark priority or delete it.
- The pin button keeps the window on top of other windows.
- Closing the window hides it to the system tray. Right-click the tray icon for **Keep on top**, **Start with Windows**, **Open data folder** and **Quit**.
- `Ctrl+N` jumps to the add box.
- **⋯ → Export backup** saves everything as JSON.

Your data lives in `%APPDATA%\desktop-task-tracker\tracker.sqlite`.

## Running it from source

Needs [Node.js](https://nodejs.org) 22 or newer.

```powershell
npm install
npm start
```

## Building a Windows installer

```powershell
npm run dist
```

This writes an installer and a portable `.exe` to `dist/`. GitHub Actions also builds both on every push to `main`; download them from the run's **Artifacts**. The builds aren't code-signed, so Windows SmartScreen will warn the first time you run one ("More info → Run anyway").

## Tests

```powershell
npm test
```

Covers the suggestion logic and the database layer (migrations, touches, undo, delete and restore).

## Restyling

All colours, fonts and corner radii are tokens in [`src/renderer/theme.css`](src/renderer/theme.css). It follows the Windows light or dark setting.

## Project layout

```
src/main/main.js        Electron main process: window, tray, IPC
src/main/preload.js     The bridge exposed to the window as window.tracker
src/main/db.js          SQLite (sql.js) database, schema and migrations
src/renderer/           The UI: index.html, theme.css, styles.css, app.mjs
src/renderer/scoring.mjs  Pure "what's next" logic
test/                   node:test suites
```
