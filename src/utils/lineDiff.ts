export type HunkChoice = 'local' | 'remote' | 'both';

export interface DiffHunk {
  id: number;
  localStartLine: number; // 1-based start line in local document
  localLines: string[];
  remoteStartLine: number; // 1-based start line in remote document
  remoteLines: string[];
}

export type DiffSegment =
  | { type: 'equal'; lines: string[]; localStartLine: number; remoteStartLine: number }
  | { type: 'hunk'; hunkId: number };

export interface UnifiedDiffRow {
  kind: 'context' | 'removed' | 'added';
  line: string;
  localLineNumber: number | null;
  remoteLineNumber: number | null;
  hunkId: number | null;
}

export interface SplitDiffRow {
  kind: 'context' | 'modified' | 'added' | 'removed';
  localLine: string | null;
  localLineNumber: number | null;
  remoteLine: string | null;
  remoteLineNumber: number | null;
  hunkId: number | null;
}

export interface LineDiffResult {
  isIdentical: boolean;
  localLineCount: number;
  remoteLineCount: number;
  hunks: DiffHunk[];
  segments: DiffSegment[];
  unifiedRows: UnifiedDiffRow[];
  splitRows: SplitDiffRow[];
  usedFallbackDiff: boolean;
}

const MAX_LCS_CELLS = 2_500_000;

function splitNormalizedLines(text: string): string[] {
  if (text === '') return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

export function computeLineDiff(localText: string, remoteText: string): LineDiffResult {
  const localLines = splitNormalizedLines(localText);
  const remoteLines = splitNormalizedLines(remoteText);

  if (
    localLines.length === remoteLines.length &&
    localLines.every((line, idx) => line === remoteLines[idx])
  ) {
    const unifiedRows: UnifiedDiffRow[] = localLines.map((line, idx) => ({
      kind: 'context',
      line,
      localLineNumber: idx + 1,
      remoteLineNumber: idx + 1,
      hunkId: null,
    }));
    const splitRows: SplitDiffRow[] = localLines.map((line, idx) => ({
      kind: 'context',
      localLine: line,
      localLineNumber: idx + 1,
      remoteLine: line,
      remoteLineNumber: idx + 1,
      hunkId: null,
    }));
    return {
      isIdentical: true,
      localLineCount: localLines.length,
      remoteLineCount: remoteLines.length,
      hunks: [],
      segments:
        localLines.length > 0
          ? [{ type: 'equal', lines: localLines, localStartLine: 1, remoteStartLine: 1 }]
          : [],
      unifiedRows,
      splitRows,
      usedFallbackDiff: false,
    };
  }

  // Trim shared prefix and shared suffix first to minimize DP table size
  let prefixLen = 0;
  const minLen = Math.min(localLines.length, remoteLines.length);
  while (prefixLen < minLen && localLines[prefixLen] === remoteLines[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    localLines[localLines.length - 1 - suffixLen] ===
      remoteLines[remoteLines.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const midLocal = localLines.slice(prefixLen, localLines.length - suffixLen);
  const midRemote = remoteLines.slice(prefixLen, remoteLines.length - suffixLen);

  type EditOp =
    | { type: 'equal'; localIdx: number; remoteIdx: number; line: string }
    | { type: 'remove'; localIdx: number; line: string }
    | { type: 'add'; remoteIdx: number; line: string };

  const ops: EditOp[] = [];

  for (let i = 0; i < prefixLen; i++) {
    ops.push({ type: 'equal', localIdx: i, remoteIdx: i, line: localLines[i] });
  }

  let usedFallbackDiff = false;
  const m = midLocal.length;
  const n = midRemote.length;

  if (m === 0 && n === 0) {
    // Nothing in middle
  } else if (m === 0) {
    for (let j = 0; j < n; j++) {
      ops.push({ type: 'add', remoteIdx: prefixLen + j, line: midRemote[j] });
    }
  } else if (n === 0) {
    for (let i = 0; i < m; i++) {
      ops.push({ type: 'remove', localIdx: prefixLen + i, line: midLocal[i] });
    }
  } else if (m * n > MAX_LCS_CELLS) {
    // Guard against multi-megabyte inputs freezing the UI thread
    usedFallbackDiff = true;
    for (let i = 0; i < m; i++) {
      ops.push({ type: 'remove', localIdx: prefixLen + i, line: midLocal[i] });
    }
    for (let j = 0; j < n; j++) {
      ops.push({ type: 'add', remoteIdx: prefixLen + j, line: midRemote[j] });
    }
  } else {
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i--) {
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      const localLine = midLocal[i];
      for (let j = n - 1; j >= 0; j--) {
        if (localLine === midRemote[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midLocal[i] === midRemote[j]) {
        ops.push({
          type: 'equal',
          localIdx: prefixLen + i,
          remoteIdx: prefixLen + j,
          line: midLocal[i],
        });
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        ops.push({ type: 'remove', localIdx: prefixLen + i, line: midLocal[i] });
        i++;
      } else {
        ops.push({ type: 'add', remoteIdx: prefixLen + j, line: midRemote[j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: 'remove', localIdx: prefixLen + i, line: midLocal[i] });
      i++;
    }
    while (j < n) {
      ops.push({ type: 'add', remoteIdx: prefixLen + j, line: midRemote[j] });
      j++;
    }
  }

  for (let s = 0; s < suffixLen; s++) {
    const lIdx = localLines.length - suffixLen + s;
    const rIdx = remoteLines.length - suffixLen + s;
    ops.push({ type: 'equal', localIdx: lIdx, remoteIdx: rIdx, line: localLines[lIdx] });
  }

  // Group contiguous remove/add sequences into structured hunks + segments
  const hunks: DiffHunk[] = [];
  const segments: DiffSegment[] = [];
  const unifiedRows: UnifiedDiffRow[] = [];
  const splitRows: SplitDiffRow[] = [];

  let cursor = 0;
  let nextHunkId = 0;

  while (cursor < ops.length) {
    const current = ops[cursor];
    if (current.type === 'equal') {
      const eqLines: string[] = [];
      const eqLocalStart = current.localIdx + 1;
      const eqRemoteStart = current.remoteIdx + 1;
      while (cursor < ops.length && ops[cursor].type === 'equal') {
        const eqOp = ops[cursor] as Extract<EditOp, { type: 'equal' }>;
        eqLines.push(eqOp.line);
        unifiedRows.push({
          kind: 'context',
          line: eqOp.line,
          localLineNumber: eqOp.localIdx + 1,
          remoteLineNumber: eqOp.remoteIdx + 1,
          hunkId: null,
        });
        splitRows.push({
          kind: 'context',
          localLine: eqOp.line,
          localLineNumber: eqOp.localIdx + 1,
          remoteLine: eqOp.line,
          remoteLineNumber: eqOp.remoteIdx + 1,
          hunkId: null,
        });
        cursor++;
      }
      segments.push({
        type: 'equal',
        lines: eqLines,
        localStartLine: eqLocalStart,
        remoteStartLine: eqRemoteStart,
      });
      continue;
    }

    const hunkId = nextHunkId++;
    const hunkLocalLines: string[] = [];
    const hunkRemoteLines: string[] = [];
    let hunkLocalStart: number | null = null;
    let hunkRemoteStart: number | null = null;

    const removedInHunk: Array<{ line: string; lineNumber: number }> = [];
    const addedInHunk: Array<{ line: string; lineNumber: number }> = [];

    while (cursor < ops.length && ops[cursor].type !== 'equal') {
      const op = ops[cursor];
      if (op.type === 'remove') {
        const lineNo = op.localIdx + 1;
        if (hunkLocalStart === null) hunkLocalStart = lineNo;
        hunkLocalLines.push(op.line);
        removedInHunk.push({ line: op.line, lineNumber: lineNo });
      } else if (op.type === 'add') {
        const lineNo = op.remoteIdx + 1;
        if (hunkRemoteStart === null) hunkRemoteStart = lineNo;
        hunkRemoteLines.push(op.line);
        addedInHunk.push({ line: op.line, lineNumber: lineNo });
      }
      cursor++;
    }

    for (const rem of removedInHunk) {
      unifiedRows.push({
        kind: 'removed',
        line: rem.line,
        localLineNumber: rem.lineNumber,
        remoteLineNumber: null,
        hunkId,
      });
    }
    for (const add of addedInHunk) {
      unifiedRows.push({
        kind: 'added',
        line: add.line,
        localLineNumber: null,
        remoteLineNumber: add.lineNumber,
        hunkId,
      });
    }

    const pairCount = Math.max(removedInHunk.length, addedInHunk.length);
    for (let k = 0; k < pairCount; k++) {
      const rem = removedInHunk[k] || null;
      const add = addedInHunk[k] || null;
      splitRows.push({
        kind: rem && add ? 'modified' : rem ? 'removed' : 'added',
        localLine: rem ? rem.line : null,
        localLineNumber: rem ? rem.lineNumber : null,
        remoteLine: add ? add.line : null,
        remoteLineNumber: add ? add.lineNumber : null,
        hunkId,
      });
    }

    hunks.push({
      id: hunkId,
      localStartLine: hunkLocalStart ?? Math.min(localLines.length + 1, 1),
      localLines: hunkLocalLines,
      remoteStartLine: hunkRemoteStart ?? Math.min(remoteLines.length + 1, 1),
      remoteLines: hunkRemoteLines,
    });
    segments.push({ type: 'hunk', hunkId });
  }

  return {
    isIdentical: hunks.length === 0,
    localLineCount: localLines.length,
    remoteLineCount: remoteLines.length,
    hunks,
    segments,
    unifiedRows,
    splitRows,
    usedFallbackDiff,
  };
}

export function assembleMergedContent(
  diff: LineDiffResult,
  choices: Record<number, HunkChoice>,
  defaultChoice: HunkChoice = 'both'
): string {
  const hunkById = new Map<number, DiffHunk>();
  for (const hunk of diff.hunks) {
    hunkById.set(hunk.id, hunk);
  }

  const mergedLines: string[] = [];

  for (const segment of diff.segments) {
    if (segment.type === 'equal') {
      mergedLines.push(...segment.lines);
      continue;
    }

    const hunk = hunkById.get(segment.hunkId);
    if (!hunk) continue;

    const choice = choices[hunk.id] ?? defaultChoice;
    if (choice === 'local') {
      mergedLines.push(...hunk.localLines);
    } else if (choice === 'remote') {
      mergedLines.push(...hunk.remoteLines);
    } else {
      mergedLines.push(...hunk.localLines, ...hunk.remoteLines);
    }
  }

  return mergedLines.join('\n');
}
