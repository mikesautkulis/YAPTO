# <svg width="30" height="30" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Yet Another PlainText Organizer (YAPTO) icon"><rect width="24" height="24" rx="6" fill="#121316" /><rect x="0.5" y="0.5" width="23" height="23" rx="5.5" stroke="#ffffff" stroke-opacity="0.14" stroke-width="0.9" /><path d="M9.25 6.75H6.75V17.25H9.25" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /><path d="M14.75 6.75H17.25V17.25H14.75" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" /><line x1="12" y1="7" x2="12" y2="17" stroke="#38bdf8" stroke-width="2.35" stroke-linecap="round" /></svg> Welcome to Yet Another PlainText Organizer (YAPTO)

**Yet Another PlainText Organizer (YAPTO)** is an offline-first Markdown notebook, Daily Notes journal, and `todo.txt` task manager built around plain text. No proprietary databases, no vendor lock-in—everything lives in portable `.md` and `.txt` files.

## Core Workflows

### 1. `todo.txt` & `done.txt` Task Management
- **Priorities & Contexts**: Use `(A)`–`(Z)`, `+project`, and `@context` tags with real-time syntax highlighting, sorting, and interactive filtering.
- **Urgency Date Tiers**: Color-coded proximity tiers for `due:YYYY-MM-DD` and threshold `t:YYYY-MM-DD` tags.
- **Recurring Tasks (`rec:`)**: Add `rec:+1w` (strict schedule) or `rec:1d` (relative to completion) to automatically spawn the next occurrence when checked off.
- **Cancelled / Won't-Do Tasks (`status:cancelled`)**: Mark tasks as won't-do from the helper bar using standard `x` prefix + `status:cancelled`—skipping recurrence generation, highlighted cleanly, filterable by status, and archived alongside done items.
- **Hidden Tasks (`h:1`)**: Tag quiet templates or someday items with `h:1` to conceal them from view, and toggle visibility anytime from the top bar.
- **One-Tap Archiving & Clean `done.txt` Archive**: Archive closed tasks to `done.txt` (and optionally to that day's note). Archived items in `done.txt` remain crisp without dimming or strikethrough and can be restored anytime.
- **Multi-Criteria Filtering**: Tap the `todo.txt` or `done.txt` header bar to filter by status (`active`, `completed`, `cancelled`), priority, `+project`, `@context`, due date urgency, threshold, or hidden state.

### 2. Daily Notes Integration
- Tapping **Daily Notes** opens `daily-notes.md` with rolling date sections like `## 2026-11-18 WED`.
- Use **Rollover Tasks** from the outline sheet to bring unfinished checklist items forward or move selected items directly into `todo.txt`.
- Customize date/time formats, heading level, templates, and prepend/append placement in **Settings**.

### 3. Notebook Organization, `#Tags`, Wiki-Links & Markdown Links
- Create folders, rename notes, and move documents between folders directly inside the **Notebook / Files** browser.
- Organize notes with plain-text `#tags` (like `#work/q4`) or YAML frontmatter `tags:` arrays with theme-tinted highlighting, live `#` autocomplete, a helper bar Tag Picker (`#`), clickable in-document `#tag` navigation, and a browsable **Tags** index with global rename and delete.
- Link notes using `[[Roadmap]]`, `[[Roadmap|Project Architecture & Roadmap]]`, or portable relative Markdown links like `[Architecture](../Projects/Roadmap.md)`.
- **Formatting & Linting (`Format` / `Fix`)**: Format Markdown with **Prettier** (`Format` button or `Ctrl/Cmd+Shift+F`), inspect live `markdownlint` issues, and auto-repair fixable warnings in one tap with `Fix`.
- Incoming links of both formats appear in the collapsed **Linked Mentions** footer, and renaming or moving a note automatically updates references across your workspace.

### 4. Themes, Cloud Sync & Portable Backup / Exports
- Switch between 10 dark and light editor themes including **Atom One Dark**, **Material 3 Dark/Light**, **Pure Black AMOLED**, **Dracula**, **Monokai**, **Nord**, **GitHub Light**, **Sepia Paper**, and **Solarized Light**.
- Sync notes via **Google Drive**, **Dropbox**, or **GitHub** (including one-click **Populate README**), export standalone HTML or Print/PDF reports (including `todo.txt` and `done.txt`), and back up or restore your workspace via `.zip` or `.json` in **Settings**.
