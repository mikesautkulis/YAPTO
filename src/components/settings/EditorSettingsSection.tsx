import React, { useState } from 'react';
import {
  BookOpen,
  Edit3,
  Eye,
  FileCheck2,
  Link2,
  ListTodo,
  MousePointer,
  Outdent,
  Palette,
  Plus,
  Space,
  SpellCheck,
  Table2,
  WrapText,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CursorPositionOption,
  IndentSpacesOption,
  ThemeDefinition,
} from '../../types';
import {
  normalizeCustomSpellDictionary,
  normalizeSpellDictionaryWord,
} from '../../utils/spellDictionaryNormalize';
import { SectionSubheader, SettingNativeSelect, SettingSwitchRow } from './SettingsPrimitives';
import { MarkdownHelperBarEditor } from './HelperBarEditors';

interface EditorSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
}

export const EditorSettingsSection: React.FC<EditorSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  const [newDictionaryWord, setNewDictionaryWord] = useState('');

  const currentMarkdownView = settings.defaultMarkdownView || 'edit';
  const customDictionary = normalizeCustomSpellDictionary(settings.customSpellDictionary);

  const handleAddDictionaryWord = () => {
    const clean = normalizeSpellDictionaryWord(newDictionaryWord);
    if (!clean) return;
    const nextDictionary = normalizeCustomSpellDictionary([...customDictionary, clean]);
    onUpdateSettings({
      ...settings,
      customSpellDictionary: nextDictionary,
    });
    setNewDictionaryWord('');
  };

  const handleRemoveDictionaryWord = (wordToRemove: string) => {
    const lowerTarget = wordToRemove.toLowerCase();
    onUpdateSettings({
      ...settings,
      customSpellDictionary: customDictionary.filter((w) => w.toLowerCase() !== lowerTarget),
    });
  };

  return (
    <div className="space-y-4">
      {/* View & Cursor */}
      <div className="space-y-2.5">
        <SectionSubheader
          noBorderTop
          title="View & Cursor"
          icon={<Edit3 size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2.5 items-start">
          <div className="space-y-1">
            <label
              className="text-[11px] font-semibold block"
              style={{ color: theme.textSecondary }}
            >
              Default Markdown View
            </label>
            <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {[
                { id: 'edit' as const, label: 'Edit', icon: <Edit3 size={13} /> },
                { id: 'preview' as const, label: 'Preview', icon: <Eye size={13} /> },
              ].map((opt) => {
                const isSelected = currentMarkdownView === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        defaultMarkdownView: opt.id,
                      })
                    }
                    aria-pressed={isSelected}
                    className="min-h-[36px] px-2.5 py-1 rounded-[2px] flex items-center justify-center gap-1.5 transition-all hover:brightness-110 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: isSelected ? theme.accentTonal : theme.bgSurfaceContainer,
                      color: isSelected ? theme.accent : theme.textPrimary,
                    }}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-snug" style={{ color: theme.textSecondary }}>
              Desktop opens in Edit view; switch to Split from the top bar.
            </p>
          </div>

          <SettingNativeSelect
            compact
            label="Cursor on Open"
            mutedLabel
            icon={<MousePointer size={12} style={{ color: theme.accent }} />}
            value={settings.cursorPositionOnOpen}
            options={[
              { value: 'top', label: 'Top of file' },
              { value: 'end', label: 'End of file' },
              { value: 'remember', label: 'Remember last position' },
            ]}
            onChange={(val) =>
              onUpdateSettings({
                ...settings,
                cursorPositionOnOpen: val as CursorPositionOption,
              })
            }
            theme={theme}
          />

          <SettingNativeSelect
            compact
            label="Markdown Indent Width"
            mutedLabel
            icon={<Space size={12} style={{ color: theme.accent }} />}
            value={String(settings.indentSpaces)}
            options={[
              { value: '2', label: '2 spaces' },
              { value: '4', label: '4 spaces' },
              { value: 'tab', label: 'Tab (\\t)' },
            ]}
            onChange={(val) => {
              const parsed: IndentSpacesOption = val === 'tab' ? 'tab' : val === '4' ? 4 : 2;
              onUpdateSettings({
                ...settings,
                indentSpaces: parsed,
              });
            }}
            theme={theme}
          />
        </div>

        <SettingSwitchRow
          label="Show Unlinked Mentions"
          description="Scan Markdown notes for unlinked title mentions under Backlinks."
          icon={<Link2 size={15} style={{ color: theme.accent }} />}
          checked={Boolean(settings.showUnlinkedMentions)}
          onToggle={() =>
            onUpdateSettings({
              ...settings,
              showUnlinkedMentions: !settings.showUnlinkedMentions,
            })
          }
          theme={theme}
        />
      </div>

      {/* CSV Syntax Highlighting */}
      <div className="space-y-2.5">
        <SectionSubheader
          title="CSV Syntax Highlighting"
          icon={<Table2 size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-2">
          <SettingNativeSelect
            layout="row"
            compact
            label="CSV Highlight Mode"
            mutedLabel
            icon={<Table2 size={12} style={{ color: theme.accent }} />}
            value={settings.csvHighlightMode || 'columns-and-header'}
            options={[
              { value: 'columns-and-header', label: 'Columns & Header' },
              { value: 'columns', label: 'Columns Only' },
              { value: 'header', label: 'Header Only' },
            ]}
            onChange={(val) => {
              const mode: AppSettings['csvHighlightMode'] =
                val === 'columns' || val === 'header' ? val : 'columns-and-header';
              onUpdateSettings({
                ...settings,
                csvHighlightMode: mode,
              });
            }}
            theme={theme}
            selectWidthClass="w-full sm:w-48 shrink-0"
          />

          <SettingNativeSelect
            layout="row"
            compact
            label="CSV Color Palette"
            mutedLabel
            icon={<Palette size={12} style={{ color: theme.accent }} />}
            value={settings.csvColorPalette || 'rainbow'}
            options={[
              { value: 'rainbow', label: 'Rainbow (8 colors)' },
              { value: 'theme', label: 'Theme Syntax (6 colors)' },
            ]}
            onChange={(val) => {
              onUpdateSettings({
                ...settings,
                csvColorPalette: val === 'theme' ? 'theme' : 'rainbow',
              });
            }}
            theme={theme}
            selectWidthClass="w-full sm:w-48 shrink-0"
          />
        </div>
      </div>

      {/* Formatting & Lint */}
      <div className="space-y-2">
        <SectionSubheader
          title="Formatting & Lint"
          icon={<WrapText size={14} style={{ color: theme.accent }} />}
          theme={theme}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1">
          <SettingSwitchRow
            noBorderTop
            borderBottom
            label="Auto-Indent/Outdent Sublists"
            description="Adjust nested sublists automatically when indenting or outdenting."
            icon={<Outdent size={15} style={{ color: theme.accent }} />}
            checked={settings.autoOutdentSublists !== false}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                autoOutdentSublists: settings.autoOutdentSublists === false,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            noBorderTop
            borderBottom
            label="Format Markdown on Save"
            description="Auto-format Markdown notes with Prettier on save."
            icon={<WrapText size={15} style={{ color: theme.accent }} />}
            checked={Boolean(settings.formatMarkdownOnSave)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                formatMarkdownOnSave: !settings.formatMarkdownOnSave,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            noBorderTop
            borderBottom
            label="Semantic Line Breaks"
            description="Wrap prose sentences onto separate lines for clean diffs."
            icon={<WrapText size={15} style={{ color: theme.accent }} />}
            checked={Boolean(settings.semanticLineBreaks)}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                semanticLineBreaks: !settings.semanticLineBreaks,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            noBorderTop
            borderBottom
            label="Markdown Linting (markdownlint)"
            description="Show inline lint underlines, quick-fix tooltips, and issues."
            icon={<FileCheck2 size={15} style={{ color: theme.accent }} />}
            checked={settings.enableMarkdownLint !== false}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                enableMarkdownLint: settings.enableMarkdownLint === false,
              })
            }
            theme={theme}
          />
        </div>
      </div>

      {/* Spell Check & Dictionary */}
      <div className="space-y-2">
        <SectionSubheader
          title="Spell Check & Dictionary"
          icon={<SpellCheck size={14} style={{ color: theme.accent }} />}
          rightMeta={`${customDictionary.length} ${customDictionary.length === 1 ? 'word' : 'words'}`}
          theme={theme}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1">
          <SettingSwitchRow
            noBorderTop
            borderBottom
            label="Offline Spell Check"
            description="Underline typos offline while skipping code, links, and tags."
            icon={<SpellCheck size={15} style={{ color: theme.accent }} />}
            checked={settings.enableSpellCheck !== false}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                enableSpellCheck: settings.enableSpellCheck === false,
              })
            }
            theme={theme}
          />

          <SettingSwitchRow
            noBorderTop
            borderBottom
            label="Check todo.txt Task Titles"
            description="Spell-check task prose while ignoring dates and +/@ tokens."
            icon={<ListTodo size={15} style={{ color: theme.accent }} />}
            checked={settings.spellCheckTodoTitles !== false}
            onToggle={() =>
              onUpdateSettings({
                ...settings,
                spellCheckTodoTitles: settings.spellCheckTodoTitles === false,
              })
            }
            theme={theme}
          />
        </div>

        <div className="pt-1 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center gap-1.5 min-w-0 shrink-0">
              <BookOpen size={13} style={{ color: theme.accent }} className="shrink-0" />
              <h4 className="text-xs font-semibold">Custom Spell Dictionary</h4>
            </div>

            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <input
                type="text"
                value={newDictionaryWord}
                onChange={(e) => setNewDictionaryWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDictionaryWord();
                  }
                }}
                placeholder="Add word (e.g. Submodule)..."
                aria-label="Add word to custom spell dictionary"
                className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-[2px] border text-xs outline-none"
                style={{
                  backgroundColor: theme.bgSurfaceContainer,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                }}
              />
              <button
                type="button"
                onClick={handleAddDictionaryWord}
                disabled={!normalizeSpellDictionaryWord(newDictionaryWord)}
                className="min-h-[36px] px-3 rounded-[2px] text-xs font-semibold inline-flex items-center gap-1 transition-all hover:brightness-110 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                <Plus size={13} />
                <span>Add</span>
              </button>
              {customDictionary.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      customSpellDictionary: [],
                    })
                  }
                  className="text-[11px] font-semibold opacity-75 hover:opacity-100 cursor-pointer whitespace-nowrap px-1.5"
                  style={{ color: theme.textSecondary }}
                >
                  Clear all
                </button>
              )}
            </div>
          </div>

          {customDictionary.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {customDictionary.map((word) => (
                <div
                  key={word}
                  className="inline-flex items-center border rounded-[2px] pl-2 pr-0.5 min-h-[30px] gap-1 text-xs"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  }}
                >
                  <span className="font-mono text-[11px]">{word}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveDictionaryWord(word)}
                    className="min-w-[26px] min-h-[26px] flex items-center justify-center rounded-[2px] opacity-70 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    aria-label={`Remove ${word} from custom dictionary`}
                    title={`Remove ${word}`}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Markdown Helper Bar */}
      <MarkdownHelperBarEditor
        settings={settings}
        theme={theme}
        onUpdateSettings={onUpdateSettings}
      />
    </div>
  );
};
