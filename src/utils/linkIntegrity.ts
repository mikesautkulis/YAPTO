import { NoteFile } from '../types';
import { WorkspaceAssetRecord } from '../services/yaptoNativeBridge';
import { formatNoteRelativePath, normalizeFolderPath } from './filePaths';
import {
  computeRelativeMarkdownHref,
  extractCandidateAssetLinks,
  extractCandidateLinksForContent,
  isInternalMarkdownNoteHref,
  normalizeNoteName,
  resolveInternalLink,
  resolveRelativePathSegments,
} from './wikiLinks';

export type BrokenLinkKind = 'unresolved-wiki' | 'broken-md-link' | 'broken-asset-link';

export interface LinkSuggestion {
  label: string;
  replacementToken: string;
  noteId?: string;
}

export interface BrokenLinkIssue {
  id: string;
  kind: BrokenLinkKind;
  sourceNote: NoteFile;
  lineIndex: number;
  lineNumber: number;
  rawToken: string;
  target: string;
  expectedRelPath: string;
  snippet: string;
  suggestions: LinkSuggestion[];
}

export interface OrphanNoteInfo {
  note: NoteFile;
  relativePath: string;
  wordCount: number;
}

export interface WorkspaceLinkHealthReport {
  unresolvedWikiLinks: BrokenLinkIssue[];
  brokenNoteLinks: BrokenLinkIssue[];
  brokenAssetLinks: BrokenLinkIssue[];
  orphanNotes: OrphanNoteInfo[];
  totalScannedNotes: number;
  totalScannedAssets: number;
  totalBrokenCount: number;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function scoreTargetMatch(queryNorm: string, candidateNorm: string): number {
  if (!queryNorm || !candidateNorm) return 0;
  if (queryNorm === candidateNorm) return 100;
  if (candidateNorm.includes(queryNorm) || queryNorm.includes(candidateNorm)) {
    return 75 - Math.abs(candidateNorm.length - queryNorm.length);
  }
  const dist = levenshtein(queryNorm, candidateNorm);
  const maxLen = Math.max(queryNorm.length, candidateNorm.length);
  const sim = 1 - dist / maxLen;
  return sim >= 0.45 ? Math.round(sim * 60) : 0;
}

function findSuggestedNotes(
  target: string,
  kind: 'wiki' | 'md',
  rawToken: string,
  sourceNote: NoteFile,
  allNotes: NoteFile[]
): LinkSuggestion[] {
  const queryNorm = normalizeNoteName(target.split('#')[0]);
  if (!queryNorm) return [];

  const ranked = allNotes
    .filter((n) => n.id !== sourceNote.id)
    .map((candidate) => {
      const baseScore = scoreTargetMatch(queryNorm, normalizeNoteName(candidate.name));
      const relNorm = formatNoteRelativePath(candidate.path, candidate.name)
        .replace(/\.(md|txt|markdown|mdown|mkd)$/i, '')
        .toLowerCase();
      const relScore = scoreTargetMatch(queryNorm, relNorm);
      return {
        note: candidate,
        score: Math.max(baseScore, relScore),
      };
    })
    .filter((r) => r.score >= 25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return ranked.map(({ note }) => {
    if (kind === 'wiki') {
      const aliasMatch = rawToken.match(/^\[\[[^\]|]+(\|[^\]]+)\]\]$/);
      const aliasPart = aliasMatch ? aliasMatch[1] : '';
      const hasDupName =
        allNotes.filter((n) => normalizeNoteName(n.name) === normalizeNoteName(note.name)).length >
        1;
      const targetName = hasDupName
        ? formatNoteRelativePath(note.path, note.name).replace(/\.md$/i, '')
        : note.name.replace(/\.md$/i, '');
      return {
        label: formatNoteRelativePath(note.path, note.name),
        replacementToken: `[[${targetName}${aliasPart}]]`,
        noteId: note.id,
      };
    } else {
      const labelMatch = rawToken.match(/^\[([^\]]+)\]/);
      const label = labelMatch ? labelMatch[1] : note.name.replace(/\.md$/i, '');
      const relHref = computeRelativeMarkdownHref(sourceNote.path, note);
      return {
        label: formatNoteRelativePath(note.path, note.name),
        replacementToken: `[${label}](${relHref})`,
        noteId: note.id,
      };
    }
  });
}

function findSuggestedAssets(
  expectedRelPath: string,
  kind: 'asset-img' | 'asset-link',
  rawToken: string,
  sourceNote: NoteFile,
  assets: WorkspaceAssetRecord[]
): LinkSuggestion[] {
  const targetName = expectedRelPath.split('/').pop()?.toLowerCase() || '';
  if (!targetName) return [];

  const ranked = assets
    .map((asset) => {
      const rel = formatNoteRelativePath(asset.path, asset.name);
      const score = Math.max(
        scoreTargetMatch(targetName, asset.name.toLowerCase()),
        scoreTargetMatch(expectedRelPath.toLowerCase(), rel.toLowerCase())
      );
      return { asset, rel, score };
    })
    .filter((r) => r.score >= 28)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return ranked.map(({ asset, rel }) => {
    const relHref = computeRelativeMarkdownHref(sourceNote.path, {
      path: asset.path,
      name: asset.name,
    });
    if (kind === 'asset-img') {
      const altMatch = rawToken.match(/^!\[([^\]]*)\]/);
      const alt = altMatch ? altMatch[1] : asset.name;
      return {
        label: rel,
        replacementToken: `![${alt}](${relHref})`,
      };
    }
    const labelMatch = rawToken.match(/^\[([^\]]+)\]/);
    const label = labelMatch ? labelMatch[1] : asset.name;
    return {
      label: rel,
      replacementToken: `[${label}](${relHref})`,
    };
  });
}

function isSpecialOrTemplateNote(note: NoteFile, templatesFolder: string = '/Templates'): boolean {
  const lowerName = note.name.toLowerCase();
  if (note.isTodo || note.isQuickNote) return true;
  if (lowerName === 'todo.txt' || lowerName === 'done.txt' || lowerName === 'daily-notes.md') {
    return true;
  }
  const normPath = normalizeFolderPath(note.path);
  const normTpl = normalizeFolderPath(templatesFolder);
  return normPath === normTpl || normPath.startsWith(`${normTpl}/`);
}

export function scanWorkspaceLinkIntegrity(
  notes: NoteFile[],
  assets: WorkspaceAssetRecord[],
  templatesFolder: string = '/Templates'
): WorkspaceLinkHealthReport {
  const unresolvedWikiLinks: BrokenLinkIssue[] = [];
  const brokenNoteLinks: BrokenLinkIssue[] = [];
  const brokenAssetLinks: BrokenLinkIssue[] = [];

  const incomingCountByNoteId = new Map<string, number>();
  const outgoingCountByNoteId = new Map<string, number>();
  const assetKeySet = new Set(
    assets.map((a) => formatNoteRelativePath(a.path, a.name).toLowerCase())
  );

  for (const sourceNote of notes) {
    if (!sourceNote.content) continue;

    // 1. Scan [[Wiki-Links]] and [Label](path.md) note links
    const candidates = extractCandidateLinksForContent(sourceNote.content);
    for (let idx = 0; idx < candidates.length; idx++) {
      const c = candidates[idx];
      if (c.kind === 'md' && !isInternalMarkdownNoteHref(c.targetOrHref, notes, sourceNote)) {
        continue;
      }

      const resolved = resolveInternalLink(c.targetOrHref, notes, sourceNote);
      if (resolved) {
        if (resolved.id !== sourceNote.id) {
          outgoingCountByNoteId.set(
            sourceNote.id,
            (outgoingCountByNoteId.get(sourceNote.id) || 0) + 1
          );
          incomingCountByNoteId.set(resolved.id, (incomingCountByNoteId.get(resolved.id) || 0) + 1);
        }
        continue;
      }

      const kind: BrokenLinkKind = c.kind === 'wiki' ? 'unresolved-wiki' : 'broken-md-link';
      const issue: BrokenLinkIssue = {
        id: `${sourceNote.id}:${c.lineIndex}:${idx}:${kind}`,
        kind,
        sourceNote,
        lineIndex: c.lineIndex,
        lineNumber: c.lineIndex + 1,
        rawToken: c.raw,
        target: c.targetOrHref,
        expectedRelPath: resolveRelativePathSegments(sourceNote.path, c.targetOrHref),
        snippet: c.snippet,
        suggestions: findSuggestedNotes(c.targetOrHref, c.kind, c.raw, sourceNote, notes),
      };

      if (kind === 'unresolved-wiki') {
        unresolvedWikiLinks.push(issue);
      } else {
        brokenNoteLinks.push(issue);
      }
    }

    // 2. Scan relative local asset links (![alt](...) and non-note [label](file.ext))
    const assetCandidates = extractCandidateAssetLinks(sourceNote.content, notes, sourceNote);
    for (let idx = 0; idx < assetCandidates.length; idx++) {
      const c = assetCandidates[idx];
      const expectedRel = resolveRelativePathSegments(sourceNote.path, c.targetOrHref);
      if (!expectedRel) continue;
      if (assetKeySet.has(expectedRel.toLowerCase())) continue;

      brokenAssetLinks.push({
        id: `${sourceNote.id}:${c.lineIndex}:${idx}:asset`,
        kind: 'broken-asset-link',
        sourceNote,
        lineIndex: c.lineIndex,
        lineNumber: c.lineIndex + 1,
        rawToken: c.raw,
        target: c.targetOrHref,
        expectedRelPath: expectedRel,
        snippet: c.snippet,
        suggestions: findSuggestedAssets(
          expectedRel,
          c.kind === 'asset-img' ? 'asset-img' : 'asset-link',
          c.raw,
          sourceNote,
          assets
        ),
      });
    }
  }

  // 3. Identify orphaned notes (0 incoming links and 0 outgoing note links)
  const orphanNotes: OrphanNoteInfo[] = [];
  for (const note of notes) {
    if (isSpecialOrTemplateNote(note, templatesFolder)) continue;
    const incoming = incomingCountByNoteId.get(note.id) || 0;
    const outgoing = outgoingCountByNoteId.get(note.id) || 0;
    if (incoming === 0 && outgoing === 0) {
      const words = note.content.trim() ? note.content.trim().split(/\s+/).length : 0;
      orphanNotes.push({
        note,
        relativePath: formatNoteRelativePath(note.path, note.name),
        wordCount: words,
      });
    }
  }
  orphanNotes.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  return {
    unresolvedWikiLinks,
    brokenNoteLinks,
    brokenAssetLinks,
    orphanNotes,
    totalScannedNotes: notes.length,
    totalScannedAssets: assets.length,
    totalBrokenCount: unresolvedWikiLinks.length + brokenNoteLinks.length + brokenAssetLinks.length,
  };
}

/**
 * Fast broken-link counter for live header/navigation badges.
 * Skips Levenshtein suggestion ranking, snippet slicing, and orphan analysis.
 */
export function countWorkspaceBrokenLinks(
  notes: NoteFile[],
  assets: WorkspaceAssetRecord[]
): number {
  const assetKeySet = new Set(
    assets.map((a) => formatNoteRelativePath(a.path, a.name).toLowerCase())
  );
  let brokenCount = 0;

  for (const sourceNote of notes) {
    if (!sourceNote.content) continue;

    const candidates = extractCandidateLinksForContent(sourceNote.content);
    for (let idx = 0; idx < candidates.length; idx++) {
      const c = candidates[idx];
      if (c.kind === 'md' && !isInternalMarkdownNoteHref(c.targetOrHref, notes, sourceNote)) {
        continue;
      }
      if (!resolveInternalLink(c.targetOrHref, notes, sourceNote)) {
        brokenCount++;
      }
    }

    const assetCandidates = extractCandidateAssetLinks(sourceNote.content, notes, sourceNote);
    for (let idx = 0; idx < assetCandidates.length; idx++) {
      const c = assetCandidates[idx];
      const expectedRel = resolveRelativePathSegments(sourceNote.path, c.targetOrHref);
      if (!expectedRel) continue;
      if (!assetKeySet.has(expectedRel.toLowerCase())) {
        brokenCount++;
      }
    }
  }

  return brokenCount;
}

export function relinkTokenInNoteContent(
  content: string,
  lineIndex: number,
  rawToken: string,
  replacementToken: string
): { updatedContent: string; replaced: boolean } {
  const lines = content.split('\n');
  if (lineIndex >= 0 && lineIndex < lines.length && lines[lineIndex].includes(rawToken)) {
    lines[lineIndex] = lines[lineIndex].replace(rawToken, replacementToken);
    return { updatedContent: lines.join('\n'), replaced: true };
  }
  const idx = content.indexOf(rawToken);
  if (idx !== -1) {
    return {
      updatedContent:
        content.slice(0, idx) + replacementToken + content.slice(idx + rawToken.length),
      replaced: true,
    };
  }
  return { updatedContent: content, replaced: false };
}
