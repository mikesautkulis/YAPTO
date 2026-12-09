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
| Theme & Settings Engine           | 20 Android-first workbench themes with Catppuccin Mocha/Latte defaults, Follow System Light/Dark auto-switch, font scaling, and searchable 6-category Settings                  | Active |

## Completed Milestones

- [x] Direct device folder storage (Android SAF & Browser File System Access) with zero hidden AppData lock-in
- [x] Flat workbench chrome across all 13 themes with system sans-serif UI font and borderless controls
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
- [x] Curated 13 text editor and IDE themes reset (VS Code Dark+ & Light+, Atom One Dark & Light, Brackets Dark & Light, GitHub Dark & Light, Monokai, Dracula, Nord, Solarized Dark & Light) with VS Code Dark+ as default and automatic legacy theme remapping
- [x] Structured task-list workflow for `todo.txt` (interactive task cards, single-tap completion, dedicated task edit modal with priority/date/tag pickers, multi-facet filter and sort drawer, and a seamless toggle between structured list and raw text editor views)
- [x] High-contrast theme calibration across all 13 themes (accurate editor canvas vs. sidebar surfaces, authentic per-theme syntax and Markdown preview tokens, contrast-verified accent button foregrounds, and Android WebView color-scheme sync without OS darkening overrides)
- [x] Markdown editor and preview color parity across all 13 themes (marker-only list and task checkbox highlighting keeping task body text primary, accurate blockquote/fenced-code/italic tokens, themed preview checkboxes/links/borders, and light/dark HTML export badge contrast)
- [x] Upstream theme palette alignment across all 13 presets (authentic PrettyLights and IDE raw Markdown token colors, unboxed inline code/tags/task markers, un-dimmed `[x]` tasks, and reading-mode preview and standalone HTML export styling)
- [x] Selective borderless flat-tint chips across raw Markdown and preview (highlighting inline code, `#hashtags`, `!`/`*`/`?`/`"` admonitions, and `@time` daily reminders while keeping fenced code blocks, list bullets, and all task checkboxes pill-free)
- [x] Three-part raw Markdown checkbox syntax coloring across all 13 themes (list-marker hyphen, muted secondary `[` `]` brackets with zero underlines across all six states, and a unified high-contrast non-green gold/amber inner glyph on filled states, with preview checkboxes bound to theme accent)
- [x] Documented Android APK signing certificate mismatch troubleshooting across README and Quick Start (in-app **Signing SHA-256** and **SHA-1** vs. GitHub Release **Debug Keystore SHA-256/SHA-1** verification, Repository secrets placement, one-time clean reinstall over ephemeral builds, and debug vs. `-release.apk` track consistency)
- [x] Scrapped and completely rebuilt the GitHub Actions Android APK workflow from scratch for robust Obtainium-compatible pre-releases (`1.0.0-pre.N`) featuring Java 21 (required by Capacitor 8), runner pre-installed Android SDK (`ANDROID_SDK_ROOT`), automated git tagging/release publishing, and older pre-release retention pruning
- [x] Enforced strict fail-fast debug keystore validation (`ANDROID_DEBUG_KEYSTORE_BASE64`), explicit Gradle `signingConfigs.debug` binding in `scripts/configure-android.mjs`, and post-build `apksigner` SHA-256 verification against the built `.apk` so mismatched Obtainium pre-releases are never published
- [x] Dead code audit, unused component pruning, and Rolldown/Vite vendor chunk isolation (dedicated `vendor-prettier` and `vendor-jszip` chunks, zero unused locals/parameters across the codebase, and elimination of bundle size warnings)
- [x] Enabled native Android keyboard swipe typing and predictive text suggestion bars across Markdown, `todo.txt`, and Quick Add by restoring WebView's real `InputConnection` (`captureInput: false`) and enabling IME composition attributes (`autocorrect`, `autocapitalize`, `spellcheck`, `writingsuggestions`, `inputmode`) in CodeMirror editors
- [x] Added **Move Line Up** and **Move Line Down** buttons grouped right after **Outdent** in the Markdown helper bar, visible by default with cursor-focus gating and Settings toolbar customization
- [x] Recalibrated all 13 themes for Android low-light and adaptive brightness (`>= 4.5:1` contrast across syntax, muted labels, and light/dark `todo.txt` badges with crisp dark surface separation) and added **Follow System (Light/Dark)** auto-switching across main workbench and Quick Capture popup
- [x] Fixed Android device calendar event queries failing on 64-bit millisecond bounds (`resolveCallEpochMs`), propagated native read errors with a Retry action, and added exact excluded-calendar and All-day filter diagnostics with one-tap recovery
- [x] Removed all 13 legacy themes and rebuilt a 20-theme Android-first dark and light catalog (**Catppuccin Mocha/Latte** defaults, **AMOLED Black / Pure White**, **Tokyo Night / Day**, **Gruvbox Dark / Light**, **Material Darker / Lighter**, plus rebuilt **One**, **Dracula**, **Nord**, **Solarized**, **GitHub**, and **VS Code** presets) with **All / Dark / Light** Theme Switcher filters and automatic legacy ID migration
- [x] Fixed GitHub Pages workflow deployment error (`No artifacts named "github-pages"`) by upgrading artifact upload to `actions/upload-artifact@v4` with explicit `name: github-pages` and `path: dist`
- [x] Eliminated startup folder-check flicker and improved Android SAF & workbench performance: replaced per-file `DocumentFile` queries with single-pass `ContentResolver` tree cursors on a dedicated native I/O executor, consolidated startup loading (`loadWorkspaceFromFolder`), added post-update persisted-URI warm-up retry and a 250ms quiet startup check with **Retry Folder Check** recovery, deduplicated resume refreshes, switched live broken-link badge counting to a fast O(N) pass, dynamically imported `markdownlint`, and lazy-loaded primary workspace views (`TodoView`, `MarkdownEditor`, `MarkdownPreview`, `FileBrowser`)
- [x] Added transparent-background (`#00000000`) System Day/Night Android launcher icons in uniform 1px-proportion `[ | ]` line art (`#18181b` Day, `#ffffff` Night) across adaptive vectors, generated Day/Night density mipmap PNGs, and the Android 13+ (`mipmap-anydpi-v33`) `<monochrome>` themed icon layer backed by unit tests
- [x] Restored the original YAPTO dark badge (`#121316` with `#e2e8f0` brackets and `#38bdf8` cyan cursor) as the default Android launcher icon, aligned optional transparent-background minimalist line-art icons (**Default Badge**, **Line-Art Auto**, **Line-Art Light**, **Line-Art Dark**) to original square `[ | ]` proportions, and wired `<activity-alias>` runtime switching under **Settings → Editor & Appearance → App Launcher Icon**
- [x] Scaled all optional line-art `[ | ]` variants to the `66dp` safe zone in original square ratio, converted **Line-Art Auto/Light/Dark** to true transparent non-adaptive density PNGs and vector drawables (eliminating opaque adaptive plates), updated Settings previews with checkerboard backdrops and a launcher-favorites notice, and added 1-tap **Pin Icon to Home Screen** support via `ShortcutManagerCompat`
- [x] Hardened every Android default icon and fallback path (`mipmap-anydpi-v26` adaptive dark badge, exact-DPI transparent `#e2e8f0`/`#38bdf8` density foregrounds, round/square full-color badge fallbacks, stale `v24`/`v33`/`night` override cleanup, orphan-alias auto-repair, and rounded full-color shortcut badge vector) to guarantee the original color badge without affecting user-selected Settings switcher choices
- [x] Upgraded Daily Notes rollover to preserve full nested list hierarchy (subtasks, plain/ordered sub-bullets, and indented notes), retain plain-bullet or completed `[x]` parent lines as merged context headers, match existing Today subheadings first, render hierarchical candidate trees in the Roll Over modal, and include parent context on `todo.txt` exports
- [x] Rebuilt all optional Android line-art launcher variants around canonical `48×48` hairline SVGs (`public/yapto-icon-line-light.svg` `#000000` and `public/yapto-icon-line-dark.svg` `#ffffff`, `37×37` square bounds `[5.5..42.5]`, `1px` rounded strokes), converted them directly into `drawable-anydpi` / `drawable-night-anydpi` Android `VectorDrawable` XML resources with zero generated line-art PNGs, unified `<activity-alias>` and pinned-shortcut `@drawable` lookups, and updated Appearance Settings previews to render exact `48×48` hairline monochrome tiles
- [x] Added a configurable **Lookback Window** setting (`1`–`90` calendar days or **All history** default) for Daily Notes rollover in **Settings → Daily Notes & Reminders → Rollover** and the **Roll Over** modal header (with one-tap **Show All History** expansion when older tasks exist outside the active range), applying the cutoff consistently across Roll Over modal candidates, batch rollover, and the Daily Notes pending rollover badge while preserving full-history duplicate suppression
- [x] Hardened dev server startup in `server.ts` to bind the HTTP port immediately before Vite middleware initialization completes, migrated WebSocket attachment to Vite 8 `server.ws.server`, and drained keep-alive sockets on shutdown to prevent restart port contention
- [x] Standardized `todo.txt` tag insertion across the editor toolbar, Quick Add bar, and multi-select bulk triage (adding bulk `+Proj` and `@Ctx` controls) so `@context`, `+project`, `due:`, and `t:` tags always append at the end of task text in canonical `@context` → `+project` → `due:` → `t:` order while skipping duplicates and preserving the cursor inside task prose
- [x] Added **Add to todo.txt** (**To Todo**) across all Markdown notes in both the floating selection bar and Markdown helper toolbar—opening a review modal matching **Send to Calendar** to convert each selected non-empty line into a dated, editable `todo.txt` task with priority, `due:`/`t:`, `+project`, `@context`, and duplicate checking while leaving the source note untouched
- [x] Fixed spurious Markdown list-fold chevrons caused by trailing blank lines or end-of-file newlines after standalone bullets (`computeMarkdownListFoldRange`) and replaced raw Unicode gutter glyphs with aligned SVG chevrons in the fold gutter
- [x] Fixed GitHub Pages artifact deployment failure (`Artifact could not be deployed`) by switching from `actions/upload-artifact@v4` to `actions/upload-pages-artifact@v3` so static build output (`dist/`) is packaged as a Pages-compliant tarball without symlinks or hard links
- [x] Restricted Markdown viewer checkbox toggling (`[ ]` ↔ `[x]`) strictly to clicking the checkbox or its subtle `.task-checkbox-hitarea` touch wrapper, preventing accidental task clears or checks when clicking or selecting task text
- [x] Prioritized runtime speed, memory hygiene, and package-size optimizations across the codebase: shared FNV-1a content digests & allocation-free UTF-8/line helpers, hoisted regexes and single-pass `todo.txt` summaries (`computeTodoViewSummary`), selection-delta `todo.txt` subline decorations, `WeakMap`-indexed `[[Wiki-Link]]` lookups, in-memory snapshot hash bypass, bounded LRU object-URL revocation & body-free frontmatter caching, removal of 1.5 MB of unreferenced static PNG assets, and lazy-loaded modals & starter templates

## Next Milestones

### Phase 1: Code Architecture & Performance Refactoring

- [ ] Modularize large settings and setup modals into decoupled sub-components for faster load times
- [ ] Dynamic lazy-loading for secondary workbench dialogs (Version History, Link Health, Conflicts) to minimize initial bundle evaluation
- [ ] Memory and DOM virtualization profiling for large multi-thousand-line `todo.txt` and `daily-notes.md` journals

### Phase 2: Productivity & Writing Polish Focus

- [ ] Distraction-free focus / typewriter writing mode with active line centering, ambient dimming, and optional session word-count goals
- [ ] Swipe and gesture navigation polish for mobile (edge-swipe sidebar drawer, horizontal tab swiping, and quick task action gestures)
- [ ] Faster offline print/PDF styling presets and export layout customization

See [[Quick-Start]] for keyboard shortcuts, plaintext syntax, and quick capture tips.
