# Nudge

A small Windows desktop app that helps you *start*. It's built around how ADHD brains work: time is hard to feel, starting is the hardest step, and rewards that are weeks away barely register. Nudge keeps one next thing in view, makes the first step tiny, and makes progress feel good the same minute.

It's also a plain task and project tracker. Add things as they come up, grouped into sections you name (Work, Personal, Music…). It tracks how long since you last touched each one and suggests what to pick up next, so the projects you care about don't quietly slip out of mind.

Everything is stored offline in a local SQLite database on your machine. No account, no server.

## How it decides what's next

Each item gets a score:

- **Days since you last touched it** (or since you added it, if you haven't started).
- **Plus 0.6 × days since anything in its section was touched**, capped at 30. This is what stops a whole area of your life (say, Music) going quiet while work keeps you busy.
- **Plus 4** if you marked it as a priority (add `!` to the end when you type it).
- **Plus 50** while it's inside its **if-then cue** window (from the cue time to three hours after), so "After dinner, open the session" really does come first after dinner.
- **Energy** changes the mix. On a **Low** day, items with a ready first step get +6 and small one-offs +3, and big projects with no first step count half. On a **High** day, priority projects get another +4.

Anything you've already touched today, or skipped with **Not today**, is left out until tomorrow. **Not this** hides a suggestion for three hours and shows the next one. Finished one-off tasks drop off the list.

The weights live in [`src/renderer/scoring.mjs`](src/renderer/scoring.mjs) if you want to tune them.

## Using it

- **Ongoing** items (projects, habits) get a tick each day you work on them. Tick again to undo today.
- **One-off** items are done once and disappear.
- **Repeats** items (like *Record a MM*, every Monday) are checkboxes. On the days they're due they show up under the Up next card. Anything left open stays there, marked "from Mon", until you tick it or it comes round again. Ticking it on Tuesday still counts for Monday. They're left out of Up next, and Trends shows your streak and hit rate. A fresh database starts with *Record a MM* every Monday in Music.
- Click an item's name to rename it, move it to another section, change its type, mark priority or delete it.
- The pin button keeps the window on top of other windows.
- **Smarter adder:** type and it works things out. `#music` (or any section's first letters) files it, and Tab finishes the tag. Otherwise it guesses the section from what's already in each one. `every Mon`, `every mon/thu`, `on Thursdays`, `daily`, `weekdays` and `weekends` switch on Repeats with those days. A trailing `!` marks priority. A line under the box shows what it understood. As you type, a list offers things already on your list (Enter opens that row instead of adding a duplicate) and one-offs you've done before (add again). With the box empty, the **Ideas** chips suggest one-offs you keep repeating, a section that's gone quiet, and a tiny first step for your stalest project.
- **Drag and drop:** drag a row to reorder it, or onto another section to move it. Inbox items can be dragged straight into a section. Drag a section's header to reorder sections. Sections stay stalest first until you drag inside them; the ⇣ button next to a section's name puts it back. Every drop can be undone from the toast.
- Closing the window hides it to the system tray. Right-click the tray icon for **Keep on top**, **Start with Windows**, **Open data folder** and **Quit**.
- `Ctrl+N` jumps to the add box.
- **Quick capture from anywhere:** press `Ctrl+Shift+Space` in any app to get a one-line box. Enter saves it to an **Inbox** at the top of the Projects tab, where one click files each item into a section. Start with `#music` (or the start of any section name) to file it straight away, and end with `!` for priority. If that shortcut is taken, the app falls back to `Ctrl+Alt+Space`, then `Ctrl+Alt+N`. The tray menu shows which one is active, and you can set your own with `captureShortcut` in `settings.json` in the data folder.
- **Start** on the suggestion starts a short focus timer and counts as working on the project today. Pick **5**, **10** or **25** minutes (it remembers your choice; on a Low energy day it starts at 5). When time's up, a quiet notification tells you it counts, and you can keep going or stop.
- **Next-up strip:** a slim bar that stays on top of every window (top-right of your main screen by default, drag it anywhere). It shows only the one thing to pick up next, or its first tiny step, with ▶ to start a focus session and ✓ for done. While a timer runs it shows the countdown. Click the text to open the app. × hides it; turn it back on from the tray (**Show next-up strip**).
- Each project can have a **next tiny step**, shown as "Start with …" on the suggestion.
- **⋯ → Export backup** saves everything as JSON.

Your data lives in `%APPDATA%\desktop-task-tracker\tracker.sqlite`. The folder keeps its original name from when the app was called Task Tracker, so renaming never moved anyone's data.

## Help with starting

Starting is the hardest part, so the Up next card is built around the first two minutes.

- **Energy:** a Low / OK / High switch above Up next. It changes what gets suggested (see above) and how long a session starts at. It resets each day.
- **A first step is required:** if a project has no next tiny step, Up next asks for one before showing Start ("What's the first two-minute move?"). Music projects get a ready answer: *Open the session. That's it.*
- **Guess, then see:** before you start, tap how long you think it'll take (15m, 30m, 1h, 2h+). When you stop, the card shows "You worked X min. You guessed Y." Over time that makes time a little easier to feel.
- **Next step on stop:** when a session ends, the card asks what the next tiny step is, so tomorrow's start is already written.
- **If-then cue:** in a project's edit panel, add a cue ("After dinner") and a time. At that time you get one quiet notification (never during a focus session), and the project goes to the top for three hours.
- **Not this:** shows the next suggestion instead, with undo. Skips are counted, so a project you keep passing on can be spotted later.
- **Streak freezes:** every 7 days in a row earns a freeze, up to 2. A missed day spends one instead of breaking the streak. Frozen days show as striped segments in the streak bar.
- **Done today:** a row of chips under Routines for everything you moved today.
- **Warmth:** projects you haven't touched in a while get a warm glow on their row that grows with time, up to three weeks.
- **Brain dump** (`Ctrl+D`, or **⋯ → Brain dump**): type or paste everything on your mind, one thing per line, and `Ctrl+Enter` sends it all to the Inbox. Bullets and numbering are stripped.

### AI helper (optional)

**Break it down for me** on the Up next card asks Claude for one first move you could do in under two minutes, plus up to four small next steps. **Use as first step** saves it as the project's next tiny step.

It's off until you add your own Anthropic API key under **⋯ → AI helper**. The key is encrypted with Windows' data protection (Electron `safeStorage`) and stored as `ai-key.bin` in the data folder, never in `settings.json` or the backup. Only the project's title, its section name and its current first step are sent; nothing else leaves your machine. The code is in [`src/main/ai.js`](src/main/ai.js).

## This week and Trends

Projects stay on the first tab. The other two cover the things you measure:

- **This week**: log numbers for anything you track (miles, weight, lifts, minutes practised). Each measurement counts in one of three ways: it **adds up over the week**, the **latest value counts**, or it's a **personal best**. It can have a goal, and it can be linked to a project, so logging a run also marks your half marathon project as worked on that day. Below that is a weekly **journal**: what happened, plus a milestone.
- **Trends**: one card per measurement for the chosen year, with a weekly chart, last year drawn behind it, and a comparison with the same point last year. Measurements can share a group with a group goal (for example Bench, Squat and Deadlift in the "1000 lb club" with a goal of 1000), and the group card adds up the year's bests. There's also a heat strip of how many days you worked on each section over the last 26 weeks, and a timeline of the year's milestones. A measurement with nothing logged this year shows when you last did it.

### Importing a Year Calendar spreadsheet

**⋯ → Import Year Calendar (.xlsx)** reads a workbook with one sheet per year (named `2025`, `2026`…) and one row per week:

| Column header contains | Becomes |
| --- | --- |
| `Monday` … `Sunday` | **Running** (mi). A number, or text that starts with one like `2.5 miles, 50/50/10`, is read as distance. Other text is skipped. |
| `weigh` | **Weight** (lb) on that weekday, latest value counts. A `Weight goal is` cell next to a number sets the goal. |
| `1000` | **Bench**, **Squat** and **Deadlift** bests, from `185/225/295` or lines like `185 - Bench`. Variations like `(5x5)` or `(front)` are skipped, `(1rm)` counts. |
| `Life events`, `Milestones`, `Cover` | The weekly journal. |
| `Mix monday`, `Practice singing` | A session for each `x`. |

The first column must hold the week's start date as `Jan.5` or `Jan.1 - Jan.4`. Running the import again replaces what the last import brought in for those years, and keeps anything you typed into the app.

## Planned: social media stats

Growing your socials is next on the list. Measurements already record where each value came from (`entries.source`: typed in the app, or `import:2025`), so follower and engagement numbers from Instagram, TikTok or YouTube can arrive as measurements with their own source (for example `social:instagram`). They'll then show up in This week and Trends like everything else, and can count toward a "grow my socials" project. Nothing is connected yet.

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

## Releases

The latest installer and portable `.exe` are always on the repo's **Releases** page. To publish a new one, push a tag like `v0.3.0`, or run the **Release** workflow from the Actions tab with a tag name. It runs the tests, builds on Windows, and attaches both `.exe` files to a release marked as latest.

Bump `version` in `package.json` before releasing, since that number is what the app shows and what the updater compares.

## Updates

- The version you're running is at the bottom of the **⋯** menu and in the tray menu and tooltip.
- **Installed app:** checks GitHub Releases 15 seconds after starting and every 4 hours, and downloads a new version in the background. When it's ready, a banner and a notification offer **Restart to update**. If you ignore them, the update installs the next time you quit. Your data folder is never touched.
- **Portable app:** it can't replace itself. It checks the same way, and shows a **Download** banner that opens the Releases page.
- **Only one copy runs at a time.** Opening the app again brings back the running window. If the copy you open is a newer version than the one hiding in the tray, the old one quits and the new one takes over, so you never end up looking at a stale build.
- **Start with Windows** always points at the copy you ran most recently.

## Tests

```powershell
npm test
```

Covers the suggestion logic (energy, cues, Not this, streak freezes), the AI request and response handling (with a stand-in client, no network), the measurement maths, the spreadsheet import (on a small made-up workbook) and the database layer (migrations and upgrades, touches, undo, delete and restore, linked measurements).

## Restyling

All colours, fonts and corner radii are tokens in [`src/renderer/theme.css`](src/renderer/theme.css). It follows the Windows light or dark setting unless you flip the sun/moon switch in the header, or pick **Light**, **Dark** or **Auto** under **Theme** in the **⋯** menu (or the tray menu). The palette is the "Cream & Violet" theme from the [portfolio](https://github.com/WRTHY/portfolio-usher): cream and violet in light mode, slate and soft violet in dark. Text uses General Sans when it's installed (it isn't bundled), otherwise Segoe UI.

The layout layer is [`src/renderer/zones.css`](src/renderer/zones.css). It puts a soft gradient wash behind everything and a big greeting headline at the top. **Up next** is a violet gradient hero card with a dot texture and a cream pill button, and while a focus session runs it shows a ring timer. Under it is a small dashboard ([`pulse.mjs`](src/renderer/pulse.mjs)): your **streak** as a 7-day segmented bar, a **This week** ring for the share of projects you moved, **Sections** health dots, and a **Momentum** area chart of moves over the last 14 days. Routines, the adder and each section are frosted cards. When the window is wider than 900px, the tabs turn into a left sidebar and Projects splits into a bento of two or three columns.

## Project layout

```
src/main/main.js        Electron main process: window, tray, IPC
src/main/updater.js     Update checks (electron-updater for the installer, a release check for portable)
src/main/ai.js          Optional AI helper: request, response parsing, encrypted key storage
src/main/preload.js     The bridge exposed to the window as window.tracker
src/main/db.js          SQLite (sql.js) database, schema and migrations
src/renderer/           The UI: index.html, theme.css, styles.css, app.mjs
src/main/importer.js    Year Calendar .xlsx import (exceljs)
src/renderer/life.mjs   This week and Trends views
src/renderer/scoring.mjs  Pure "what's next" logic
src/renderer/pulse.mjs  Streaks, freezes, done today and the dashboard tiles
src/renderer/start.css  Styles for the Phase 1 "help with starting" features
src/renderer/stats.mjs  Pure maths for measurements and trends
test/                   node:test suites
```
