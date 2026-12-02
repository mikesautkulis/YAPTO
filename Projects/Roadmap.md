# Project Architecture & Roadmap

## Overview

Offline-first plain-text architecture supporting Android, PWA, and desktop web workflows backed directly by a user-chosen folder.

| Component | Responsibility | Status |
| :--- | :--- | :--- |
| Storage Engine | Direct device folder (Android SAF / File System Access) plus `.zip` and `.json` backup/restore | Active |
| Workbench UI | Flat Atom/Brackets chrome with file tree sidebar, open tabs, status line, and fast switcher | Active |
| Daily Notes & Reminders | Rolling date sections, multi-state task rollover, and plaintext `@time` alarms/notifications | Active |
| Tasks (`todo.txt`) & Quick Add | Priorities, dates, recurrence, `h:1`, `done.txt` archive, and persistent tray capture | Active |
| Markdown Tooling | Prettier format, inline `markdownlint` fixes, `[[Wiki-Links]]`, Backlinks, `#tags`, and admonitions | Active |
| Templates, Snapshots & Links | Local `/Templates` expansion, `.yapto/snapshots/` line-diff recovery, `/assets`, and link health scanner | Active |
| Cloud Sync | Two-way GitHub repository synchronization | Active |
| Theme & Settings Engine | 10 flat workbench themes, font scaling, and searchable 6-category Settings with drop-downs | Active |

## Completed Milestones

- [x] Direct device folder storage (Android SAF & Browser File System Access) with zero hidden AppData lock-in
- [x] Flat Atom/Brackets workbench chrome across all 10 themes with system sans-serif UI font and borderless controls
- [x] Two-way GitHub repository sync, `.zip`/`.json` workspace backup/restore, and HTML/PDF note export
- [x] Prettier formatting, inline `markdownlint` quick-fix tooling, `[[Wiki-Links]]`, Backlinks, and nested `#tag` filters
- [x] Daily Notes flexible task rollover, inline checkbox admonitions (`!`, `*`, `?`, `"`), and `@time` reminder notifications
- [x] Persistent Quick Add notification capture and consolidated 6-category Settings with native select and checklist drop-downs
- [x] Line-by-line conflict diff viewer (Split, Unified, Merged Preview) with per-hunk picks and Keep Both resolution
- [x] Instant global full-text workspace search in Fast Switcher with highlighted snippets, line jumping, and command palette
- [x] Native Android polish with complete nested back-stack dismissal, edge-to-edge safe areas, and app/PWA quick-launch shortcuts
- [x] Local plain-text templates for new notes, projects, and recurring daily checklists
- [x] Offline local version snapshots inside the workspace folder with line-diff recovery
- [x] Offline link integrity checker, unresolved `[[Wiki-Link]]` discovery, and relative local asset links

## Next Milestones

- [ ] Interactive visual graph of offline `[[Wiki-Links]]`, `#tags`, and local `/assets` backlinks
- [ ] Local plain-text YAML frontmatter properties inspector and offline saved table/list queries
- [ ] Offline-first split-pane Markdown focus / typewriter mode with optional session word-count goals

See [[Quick-Start]] for keyboard shortcuts, plaintext syntax, and quick capture tips.
