export interface ChangelogHighlight {
  category?: string;
  title?: string;
  summary: string;
  rawText: string;
}

export interface ChangelogSection {
  heading: string;
  versionLabel: string;
  dateLabel?: string;
  isUnreleased: boolean;
  highlights: ChangelogHighlight[];
  totalItemCount: number;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseReleaseHeading(rawHeading: string): {
  heading: string;
  versionLabel: string;
  dateLabel?: string;
  isUnreleased: boolean;
} {
  const cleaned = stripInlineMarkdown(rawHeading).replace(/\[([^\]]+)\]/g, '$1');
  const separatorMatch = cleaned.match(/\s+[—–-]\s+/);
  let versionLabel = cleaned;
  let dateLabel: string | undefined;

  if (separatorMatch && separatorMatch.index !== undefined) {
    versionLabel = cleaned.slice(0, separatorMatch.index).trim();
    const rest = cleaned.slice(separatorMatch.index + separatorMatch[0].length).trim();
    if (rest) {
      dateLabel = rest;
    }
  }

  return {
    heading: cleaned,
    versionLabel,
    ...(dateLabel ? { dateLabel } : {}),
    isUnreleased: /^unreleased$/i.test(versionLabel),
  };
}

function parseBulletHighlight(rawItem: string, category?: string): ChangelogHighlight {
  const trimmed = rawItem.trim();
  const leadBoldMatch = trimmed.match(/^\*\*([^*]+)\*\*\s*:\s*(.+)$/);
  if (leadBoldMatch) {
    const title = stripInlineMarkdown(leadBoldMatch[1]);
    const summary = stripInlineMarkdown(leadBoldMatch[2]);
    return {
      ...(category ? { category } : {}),
      title,
      summary,
      rawText: `${title}: ${summary}`,
    };
  }

  const colonMatch = trimmed.match(/^([^:]{2,48}):\s+(.+)$/);
  if (colonMatch && !/^https?$/i.test(colonMatch[1].trim())) {
    const title = stripInlineMarkdown(colonMatch[1]);
    const summary = stripInlineMarkdown(colonMatch[2]);
    return {
      ...(category ? { category } : {}),
      title,
      summary,
      rawText: `${title}: ${summary}`,
    };
  }

  const summary = stripInlineMarkdown(trimmed);
  return {
    ...(category ? { category } : {}),
    summary,
    rawText: summary,
  };
}

export function parseLatestChangelogSection(
  markdown: string,
  maxHighlights = 5
): ChangelogSection | null {
  if (!markdown || !markdown.trim()) {
    return null;
  }

  const lines = markdown.split(/\r?\n/);
  const parsedSections: ChangelogSection[] = [];
  let currentSection: ChangelogSection | null = null;
  let currentCategory: string | undefined;
  let inCodeFence = false;

  const pushCurrent = () => {
    if (currentSection) {
      parsedSections.push(currentSection);
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    const releaseMatch = rawLine.match(/^##\s+(.+)$/);
    if (releaseMatch) {
      pushCurrent();
      const meta = parseReleaseHeading(releaseMatch[1]);
      currentSection = {
        ...meta,
        highlights: [],
        totalItemCount: 0,
      };
      currentCategory = undefined;
      continue;
    }

    if (!currentSection) continue;

    const categoryMatch = rawLine.match(/^###\s+(.+)$/);
    if (categoryMatch) {
      currentCategory = stripInlineMarkdown(categoryMatch[1]);
      continue;
    }

    // Match top-level bullets only so indented nested sub-bullets do not crowd out main highlights
    const bulletMatch = rawLine.match(/^(?:-|\*)\s+(.+)$/);
    if (bulletMatch) {
      currentSection.totalItemCount += 1;
      if (currentSection.highlights.length < maxHighlights) {
        currentSection.highlights.push(parseBulletHighlight(bulletMatch[1], currentCategory));
      }
    }
  }

  pushCurrent();

  if (parsedSections.length === 0) {
    return null;
  }

  return parsedSections.find((section) => section.totalItemCount > 0) ?? parsedSections[0] ?? null;
}
