# Project Architecture & Roadmap

## Overview

Offline-first plain-text architecture supporting Android, PWA, and desktop web workflows backed directly by a user-chosen folder. Designed as a fast everyday notebook, Daily Notes journal, and `todo.txt` organizer—not a "second brain" knowledge graph or frontmatter database.

| Component                         | Responsibility                                                                                                                                                                  | Status |
| :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----- |
| Storage Engine                    | Direct device folder (Android SAF / File System Access) plus `.zip` and `.json` backup/restore                                                                                  | Active |
| Workbench UI                      | Flat workbench chrome with file tree sidebar, open tabs, status line, and fast switcher                                                                                         | Active |
| Daily Notes, Calendar & Reminders | Rolling date sections, multi-state task rollover, `.ics`/device calendar import, Android **Send to Calendar**, and plaintext `@time` alarms                                     | Active |
| Tasks (`todo.txt`) & Quick Add    | Priorities (`(A)`–`(C)`, `(D)`/`(L)`/`(W)`/`(Z)`), two-line date display, GTD Quick Views with counts, recurrence, `h:1`, `done.txt` archive, undoable Delete, and tray capture | Active |
| Markdown Tooling                  | Prettier format, inline `markdownlint` fixes, lightweight `[[Wiki-Links]]`, `#tags`, and admonitions                                                                            | Active |
| Templates, Snapshots & Links      | Local `/Templates` expansion, `.yapto/snapshots/` line-diff recovery, `/assets`, and link health scanner                                                                        | Active |
| Cloud Sync                        | Two-way GitHub repository synchronization                                                                                                                                       | Active |
| Theme & Settings Engine           | 10 flat workbench themes, font scaling, and searchable 6-category Settings with drop-downs                                                                                      | Active |

## Completed Milestones

- [x] Direct device folder storage (Android SAF & Browser File System Access) with zero hidden AppData lock-in
- [x] Flat workbench chrome across all 10 themes with system sans-serif UI font and borderless controls
- [x] Two-way GitHub repository sync, `.zip`/`.json` workspace backup/restore, and HTML/PDF note export
- [x] Prettier formatting, inline `markdownlint` quick-fix tooling, lightweight `[[Wiki-Links]]`, Backlinks, and nested `#tag` filters
- [x] Daily Notes flexible task rollover, inline checkbox admonitions (`!`, `*`, `?`, `"`), and `@time` reminder notifications
- [x] Persistent Quick Add notification capture and consolidated 6-category Settings with native select and checklist drop-downs
- [x] Line-by-line conflict diff viewer (Split, Unified, Merged Preview) with per-hunk picks and Keep Both resolution
- [x] Instant global full-text workspace search in Fast Switcher with highlighted snippets, line jumping, and command palette
- [x] Native Android polish with complete nested back-stack dismissal, edge-to-edge safe areas, and app/PWA quick-launch shortcuts
- [x] Local plain-text templates for new notes, projects, and recurring daily checklists
- [x] Offline local version snapshots inside the workspace folder with line-diff recovery
- [x] Offline link integrity checker, unresolved `[[Wiki-Link]]` discovery, and relative local asset links
- [x] Two-way Daily Calendar workflows: `.ics` & Android device calendar import into Daily Notes and pre-filled **Send to Calendar** preview intent
- [x] GTD-aligned `todo.txt` Quick Views (**Engage**, **Follow-Up**, **Inbox**, **Someday (Z)**) with live counts, distinct `(L)`/`(W)`/`(Z)` badge colors, and optional `(Z)` auto-hiding
- [x] Leaner workspace architecture with shared Desktop/Android shell hooks and modularized task action modals
- [x] Soft-keyboard-safe Android Quick Add layout keeping tasks, helper bar, Quick Add dock, and bottom nav cleanly visible above the keyboard
- [x] Versioned Android APK pre-releases on branch push (`v1.0.0-pre.N`) with single versioned APK assets (`YAPTO-v1.0.0-pre.N.apk`), automated retention pruning of older pre-releases, and an App Updater setup guide with 1-tap copyable configuration for seamless in-place updates via Obtainium and compatible package updaters alongside `v*` releases and Android Termux keystore instructions in the Setup Guide
- [x] Two-line `todo.txt` date display (unboxed creation/completion dates, colored `due:`/`t:` syntax with relative day hints, tap-to-edit raw expansion) and an undoable Delete helper bar action
- [x] Focus-gated Markdown and `todo.txt` helper bars keeping cursor-line actions dimmed and inactive until a cursor is manually placed (resetting on blur or file switch), while keeping file-wide tools and Quick Add active
- [x] Bulk `todo.txt` task triage (multi-select complete, cancel, priority, reschedule `due:`/`t:`, delete, or copy raw task lines to today's Daily Note)

## Next Milestones

- [ ] Distraction-free focus / typewriter writing mode with optional session word-count goals
- [ ] Faster offline print/PDF styling presets and swipe/gesture navigation polish

See [[Quick-Start]] for keyboard shortcuts, plaintext syntax, and quick capture tips.
