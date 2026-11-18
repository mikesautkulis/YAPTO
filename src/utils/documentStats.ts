export interface DocumentStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  lines: number;
  readingTimeMinutes: number;
  summary: string;
}

/**
 * Computes live document statistics for any text / markdown / todo note.
 */
export function calculateDocumentStats(content: string): DocumentStats {
  if (!content) {
    return {
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      lines: 0,
      readingTimeMinutes: 1,
      summary: '0 words · 0 chars',
    };
  }

  const trimmed = content.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const characters = content.length;
  const charactersNoSpaces = content.replace(/\s/g, '').length;
  const lines = content.split('\n').length;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));

  const summary = `${words} ${words === 1 ? 'word' : 'words'} · ${characters} chars · ${readingTimeMinutes} min read`;

  return {
    words,
    characters,
    charactersNoSpaces,
    lines,
    readingTimeMinutes,
    summary,
  };
}
