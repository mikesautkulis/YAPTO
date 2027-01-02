# Quick Start

Welcome to **Yet Another PlainText Organizer (YAPTO)**. YAPTO stores Markdown notes, `daily-notes.md`, and `todo.txt` inside your selected folder.

Open **Settings → About** for **What's New** and **Full Changelog**, or tap **Read Full README** for setup help. YAPTO copies starter `Quick-Start.md` and `Projects/Roadmap.md` files only into empty folders.

## 1. Setup in Three Steps

1. **Link a folder**: Select your folder (such as `Documents/YAPTO` or Syncthing) in **Settings → Files**.
2. **Open a view**: Start in **Today** from the first tab, or switch to **Tasks**, **Daily Notes**, or **Notes**.
3. **Set preferences**: Adjust your theme, capture tiles, date format, and compact toolbar bars in **Settings**.

## 2. Daily GTD Loop

- **Capture**: Tap **Inbox item** (**Inbox** on phones) in **Today**, tap `+` for Quick Add, or use **Share to YAPTO**. On Android, add the **Quick Settings Tile** from Settings to unlock and open capture. Type phrases like `tomorrow`, `next mon`, or `start fri` to add `due:` and `t:` tags. Tap **Keep text** to skip.
- **Clarify (`todo.txt`)**: Open **Inbox** and tap a priority button in **Clarify Inbox** (`A`–`Z`, `due:today`, `t:today`). The action updates your selection, focused line, draft, or top task without placing your cursor.
- **Work (`Today`)**: Scan **Calendar**, `@time` **Reminders**, **Today's Daily Checklist**, **Overdue Tasks**, **Due & Surfacing Today**, **Inbox**, and **Previous Days**. **Completed Today** always stays last.
- **Review**: Tap **Review** in **Previous Days** or the Outline menu. Run **Daily** triage (**Finish**, **Keep**, **Move**; `[<]` items stay excluded) or the 5-step **Weekly** checklist.

## 3. Plain-Text Syntax Card

| Type             | Example                         | Notes                                                   |
| :--------------- | :------------------------------ | :------------------------------------------------------ |
| `todo.txt` task  | `(A) 2026-12-25 Call @ops +app` | Add `due:`, `t:`, `rec:+1w`, or `h:1` at the end        |
| Daily checkbox   | `- [ ]`, `[x]`, `[/]`, `[>]`    | `[<]` sends to `todo.txt`; `[-]` marks cancelled        |
| Admonition       | `- [ ] ! Call client`           | Use `!` Important, `*` Priority, `?` Question, `"` Note |
| `@time` reminder | `@1300 -15m Call Sam`           | Line must start with `@`; supports `-`/`+` offsets      |
| Links & tags     | `[[Roadmap#Overview]]`, `#work` | Use `/assets` or paste images directly in Markdown      |

## 4. Key Controls

- **Reminder timing**: Tap the clock icon on any `@time` row to toggle **Early alerts (`−`)** or **Postpone (`+`)**. Or enter a custom `m`/`h`/`d` offset and tap **`− Early`** or **`+ Postpone`**. Tap the clock icon again to close.
- **Today order and 7-day strip**: Tap a day on the 7-day strip to open that date. Tap a task calendar icon (or drag on desktop) to move `due:` or `t:` dates. Tap **Order** to move headings, and tap **1D**, **3D**, or **7D** to change range.
- **Format and templates**: Press `Ctrl/Cmd+Shift+F` or tap **Format** to run Prettier, safe `markdownlint` fixes, and **Semantic Line Breaks**. Tap **Templates** to insert files from `/Templates` or `/Templates/Snippets`.
- **Search, links, and history**: Filter **Quick Switcher** with `tag:`, `path:`, `heading:`, `"phrase"`, and `-exclude`. Jump to `[[Note#Heading]]` anchors, and step **Back** (`Alt+Left`) or **Forward** (`Alt+Right`). Enable **Show Unlinked Mentions** in **Settings → Editor** when needed.
- **Offline spell check**: Red lines mark spelling errors in notes and `todo.txt` titles. The checker skips code and tags. Tap a marked word for fixes, **Add to dictionary**, or **Ignore in note**.
- **Folder settings and images**: YAPTO syncs portable settings and custom words inside `.yapto/workspace-settings.json`. Paste or drop images on Markdown notes to save timestamped files into `/assets`.
- **Plain `.txt` isolation**: Standard `.txt` files skip Markdown colors, folding, linting, and preview panes.
- **Slash commands and Markdown tables**: Type `/` in Markdown or Daily Notes to insert headings, checklists, admonitions, tables, dates, or templates. Press `Tab` or `Shift+Tab` inside a table to move between cells or add a row.
- **CSV and TSV files**: Open `.csv` and `.tsv` files in **Table**, **Raw**, or **Split** view. Edit cells, add or delete rows and columns, select delimiters, search, sort, export `.csv`, or copy Markdown tables. Large tables load 200 rows per page with **Show more**. Set **CSV Highlight Mode** and **CSV Color Palette** (**Rainbow** 8-color default or **Theme Syntax**) in **Settings → Editor**.
- **Config, log, and script files**: Open `.log`, `.json`, `.yaml`, `.yml`, `.toml`, `.ini`, `.sql`, and `.sh` with syntax colors. Top-bar **Undo**, **Redo**, and **Find & Replace** work in these files. Colors stay off for large files, with an **Enable colors** toggle. Default **New Note** settings offer only `.md` and `.txt`. Type an extension (such as `budget.csv` or `audit.log`) in **New File** to create other types.
- **Keyboard navigation**: Press `Tab` to move across accent focus rings, and press `Escape` to close any popup dialog.
- **Offline speed and heavy tools**: Startup skips heavy formatter, linter, and dictionary bundles until you use them. After first use, the offline cache stores them locally.
- **Cloud sync sign-in**: GitHub sign-in checks exact popup origins. If a mobile browser blocks the popup, tap **Use Device Flow instead**.
