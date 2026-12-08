import { deflateSync } from 'node:zlib';

export const ORIGINAL_LAUNCHER_COLORS = {
  background: '#121316',
  bracket: '#e2e8f0',
  cursor: '#38bdf8',
};

export const LINE_ART_LAUNCHER_COLORS = {
  background: '#00000000',
  lightInk: '#000000',
  darkInk: '#ffffff',
};

export const LINE_ART_SVG_METRICS = {
  viewBoxSize: 48,
  boundsMin: 5.5,
  boundsMax: 42.5,
  serifLength: 8.8,
  leftBracketPath: 'M14.3,5.5H5.5V42.5H14.3',
  rightBracketPath: 'M33.7,5.5H42.5V42.5H33.7',
  cursorPath: 'M24,5.5V42.5',
  strokeWidth: 1,
};

export const ANDROID_LAUNCHER_ALIAS_SPECS = [
  {
    id: 'default',
    className: 'app.yapto.notes.LauncherDefault',
    icon: '@mipmap/ic_launcher',
    roundIcon: '@mipmap/ic_launcher_round',
    enabledByDefault: true,
  },
  {
    id: 'line-auto',
    className: 'app.yapto.notes.LauncherLineAuto',
    icon: '@drawable/ic_launcher_line_auto',
    roundIcon: '@drawable/ic_launcher_line_auto',
    enabledByDefault: false,
  },
  {
    id: 'line-light',
    className: 'app.yapto.notes.LauncherLineLight',
    icon: '@drawable/ic_launcher_line_light',
    roundIcon: '@drawable/ic_launcher_line_light',
    enabledByDefault: false,
  },
  {
    id: 'line-dark',
    className: 'app.yapto.notes.LauncherLineDark',
    icon: '@drawable/ic_launcher_line_dark',
    roundIcon: '@drawable/ic_launcher_line_dark',
    enabledByDefault: false,
  },
];

export function buildLauncherColorsXml(mode = 'day') {
  const autoInk =
    mode === 'night' ? LINE_ART_LAUNCHER_COLORS.darkInk : LINE_ART_LAUNCHER_COLORS.lightInk;
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${ORIGINAL_LAUNCHER_COLORS.background}</color>
    <color name="ic_launcher_line_background">${LINE_ART_LAUNCHER_COLORS.background}</color>
    <color name="ic_launcher_line_light_ink">${LINE_ART_LAUNCHER_COLORS.lightInk}</color>
    <color name="ic_launcher_line_dark_ink">${LINE_ART_LAUNCHER_COLORS.darkInk}</color>
    <color name="ic_launcher_line_auto_ink">${autoInk}</color>
</resources>
`;
}

export function buildStatusNotificationIconXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:pathData="M9,5.5H6V18.5H9"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="2.2"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="M15,5.5H18V18.5H15"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="2.2"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="M12,6L12,18"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="2.4"
        android:strokeLineCap="round" />
</vector>
`;
}

/**
 * Restored original YAPTO adaptive foreground matching public/yapto-icon.svg ([ | ]).
 */
export function buildAdaptiveForegroundVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="21.6"
        android:translateY="21.6"
        android:scaleX="2.7"
        android:scaleY="2.7">
        <path
            android:pathData="M9.25,6.75H6.75V17.25H9.25"
            android:strokeColor="${ORIGINAL_LAUNCHER_COLORS.bracket}"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M14.75,6.75H17.25V17.25H14.75"
            android:strokeColor="${ORIGINAL_LAUNCHER_COLORS.bracket}"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M12,7L12,17"
            android:strokeColor="${ORIGINAL_LAUNCHER_COLORS.cursor}"
            android:strokeWidth="2.35"
            android:strokeLineCap="round" />
    </group>
</vector>
`;
}

/**
 * Full-color rounded dark badge vector matching public/yapto-icon.svg for pinned shortcuts.
 */
export function buildDefaultBadgeVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:scaleX="4.5"
        android:scaleY="4.5">
        <path
            android:fillColor="${ORIGINAL_LAUNCHER_COLORS.background}"
            android:pathData="M6,0H18A6,6 0 0,1 24,6V18A6,6 0 0,1 18,24H6A6,6 0 0,1 0,18V6A6,6 0 0,1 6,0Z" />
        <path
            android:pathData="M6,0.5H18A5.5,5.5 0 0,1 23.5,6V18A5.5,5.5 0 0,1 18,23.5H6A5.5,5.5 0 0,1 0.5,18V6A5.5,5.5 0 0,1 6,0.5Z"
            android:strokeAlpha="0.14"
            android:strokeColor="#FFFFFF"
            android:strokeWidth="0.9" />
        <path
            android:pathData="M9.25,6.75H6.75V17.25H9.25"
            android:strokeColor="${ORIGINAL_LAUNCHER_COLORS.bracket}"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M14.75,6.75H17.25V17.25H14.75"
            android:strokeColor="${ORIGINAL_LAUNCHER_COLORS.bracket}"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M12,7L12,17"
            android:strokeColor="${ORIGINAL_LAUNCHER_COLORS.cursor}"
            android:strokeWidth="2.35"
            android:strokeLineCap="round" />
    </group>
</vector>
`;
}

/**
 * Canonical 48x48 hairline [ | ] SVG fitting inside the 37x37 square template bounds (5.5..42.5)
 * with a uniform 1px rounded stroke and original 2.5:10.5 bracket-serif ratio.
 */
export function buildLineArtSvg(strokeColor = LINE_ART_LAUNCHER_COLORS.darkInk) {
  const { viewBoxSize, leftBracketPath, rightBracketPath, cursorPath, strokeWidth } =
    LINE_ART_SVG_METRICS;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" width="${viewBoxSize}" height="${viewBoxSize}" fill="none">
  <path
    d="${leftBracketPath}"
    stroke="${strokeColor}"
    stroke-width="${strokeWidth}"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <path
    d="${rightBracketPath}"
    stroke="${strokeColor}"
    stroke-width="${strokeWidth}"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <path
    d="${cursorPath}"
    stroke="${strokeColor}"
    stroke-width="${strokeWidth}"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
`;
}

function parseXmlAttributes(attrText) {
  const attrs = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = attrRegex.exec(attrText)) !== null) {
    attrs[match[1]] = match[2];
  }
  if (attrs.style) {
    for (const decl of attrs.style.split(';')) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx > 0) {
        const key = decl.slice(0, colonIdx).trim();
        const val = decl.slice(colonIdx + 1).trim();
        if (key && val) attrs[key] = val;
      }
    }
  }
  return attrs;
}

function parseSvgClassStyles(svgMarkup) {
  const classStyles = {};
  const styleBlockRegex = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let blockMatch;
  while ((blockMatch = styleBlockRegex.exec(svgMarkup)) !== null) {
    const ruleRegex = /\.([a-zA-Z0-9_-]+)\s*\{([^}]*)\}/g;
    let ruleMatch;
    while ((ruleMatch = ruleRegex.exec(blockMatch[1])) !== null) {
      const props = {};
      for (const decl of ruleMatch[2].split(';')) {
        const colonIdx = decl.indexOf(':');
        if (colonIdx > 0) {
          const key = decl.slice(0, colonIdx).trim();
          const val = decl.slice(colonIdx + 1).trim();
          if (key && val) props[key] = val;
        }
      }
      classStyles[ruleMatch[1]] = props;
    }
  }
  return classStyles;
}

/**
 * Converts a 48x48 hairline SVG document directly into an Android VectorDrawable XML string
 * placed in drawable-anydpi without generating intermediate PNG rasters.
 */
export function convertSvgToVectorDrawableXml(
  svgMarkup,
  { strokeColorOverride, widthDp, heightDp } = {}
) {
  const svgOpenMatch = svgMarkup.match(/<svg\b([^>]*)>/i);
  const svgAttrs = svgOpenMatch ? parseXmlAttributes(svgOpenMatch[1]) : {};
  const vbParts = (svgAttrs.viewBox || '0 0 48 48')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const viewportWidth = Number.isFinite(vbParts[2]) && vbParts[2] > 0 ? vbParts[2] : 48;
  const viewportHeight = Number.isFinite(vbParts[3]) && vbParts[3] > 0 ? vbParts[3] : 48;
  const targetWidthDp = widthDp ?? viewportWidth;
  const targetHeightDp = heightDp ?? viewportHeight;
  const classStyles = parseSvgClassStyles(svgMarkup);

  const vectorPaths = [];
  const elementRegex = /<(path|line|polyline|polygon)\b([^>]*)\/?>/gi;
  let elMatch;
  while ((elMatch = elementRegex.exec(svgMarkup)) !== null) {
    const tag = elMatch[1].toLowerCase();
    const rawAttrs = parseXmlAttributes(elMatch[2]);
    const classProps = rawAttrs.class ? classStyles[rawAttrs.class] || {} : {};
    const attrs = { ...classProps, ...rawAttrs };

    let pathData = '';
    if (tag === 'path') {
      pathData = (attrs.d || '').trim();
    } else if (tag === 'line') {
      const x1 = attrs.x1 ?? '0';
      const y1 = attrs.y1 ?? '0';
      const x2 = attrs.x2 ?? '0';
      const y2 = attrs.y2 ?? '0';
      pathData = `M${x1},${y1}L${x2},${y2}`;
    } else if (tag === 'polyline' || tag === 'polygon') {
      const nums = (attrs.points || '')
        .trim()
        .split(/[\s,]+/)
        .filter(Boolean);
      const pairs = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        pairs.push(`${nums[i]},${nums[i + 1]}`);
      }
      if (pairs.length > 0) {
        pathData = `M${pairs[0]}${pairs
          .slice(1)
          .map((pt) => `L${pt}`)
          .join('')}${tag === 'polygon' ? 'Z' : ''}`;
      }
    }

    if (!pathData) continue;

    const strokeColor = strokeColorOverride || attrs.stroke || '#FFFFFF';
    const strokeWidth = attrs['stroke-width'] || '1';
    const strokeLineCap = attrs['stroke-linecap'] || 'round';
    const strokeLineJoin = attrs['stroke-linejoin'] || 'round';

    const attrLines = [
      `android:pathData="${pathData}"`,
      `android:strokeColor="${strokeColor}"`,
      `android:strokeWidth="${strokeWidth}"`,
      `android:strokeLineCap="${strokeLineCap}"`,
      `android:strokeLineJoin="${strokeLineJoin}"`,
    ];
    if (attrs.fill && attrs.fill !== 'none') {
      attrLines.unshift(`android:fillColor="${attrs.fill}"`);
    }

    vectorPaths.push(`    <path\n        ${attrLines.join('\n        ')} />`);
  }

  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${targetWidthDp}dp"
    android:height="${targetHeightDp}dp"
    android:viewportWidth="${viewportWidth}"
    android:viewportHeight="${viewportHeight}">
${vectorPaths.join('\n')}
</vector>
`;
}

export function buildLineArtVectorXml(
  strokeColor = '@color/ic_launcher_line_auto_ink',
  svgMarkup = buildLineArtSvg()
) {
  return convertSvgToVectorDrawableXml(svgMarkup, {
    strokeColorOverride: strokeColor,
    widthDp: LINE_ART_SVG_METRICS.viewBoxSize,
    heightDp: LINE_ART_SVG_METRICS.viewBoxSize,
  });
}

export function buildAdaptiveIconXml({
  background = '@color/ic_launcher_background',
  foreground = '@drawable/ic_launcher_foreground',
  includeMonochrome = false,
  monochrome = '@drawable/ic_launcher_line_auto',
} = {}) {
  const monochromeLine = includeMonochrome
    ? `\n    <monochrome android:drawable="${monochrome}" />`
    : '';
  return `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="${background}" />
    <foreground android:drawable="${foreground}" />${monochromeLine}
</adaptive-icon>
`;
}

export function buildLauncherAliasesXml() {
  return ANDROID_LAUNCHER_ALIAS_SPECS.map(
    (alias) => `        <activity-alias
            android:name="${alias.className}"
            android:enabled="${alias.enabledByDefault ? 'true' : 'false'}"
            android:exported="true"
            android:icon="${alias.icon}"
            android:roundIcon="${alias.roundIcon}"
            android:targetActivity=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>`
  ).join('\n\n');
}

/**
 * Ensures MainActivity drops its direct LAUNCHER filter so mutually-exclusive <activity-alias>
 * entries control which single launcher icon appears in the app drawer.
 */
export function applyLauncherAliasesToManifest(manifestXml) {
  let next = manifestXml.replace(
    /\s*<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN"\s*\/>\s*<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>\s*<\/intent-filter>/g,
    ''
  );
  next = next.replace(/\s*<activity-alias[\s\S]*?<\/activity-alias>/g, '');
  const aliasesBlock = buildLauncherAliasesXml();
  if (next.includes('</activity>')) {
    next = next.replace('</activity>', `</activity>\n\n${aliasesBlock}`);
  }
  return next;
}

function parseHexRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const abLenSq = abx * abx + aby * aby;
  const t = abLenSq > 0 ? Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq)) : 0;
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  return Math.hypot(px - cx, py - cy);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixelOver(raw, idx, sr, sg, sb, sa) {
  if (sa <= 0) return;
  const srcA = Math.max(0, Math.min(1, sa));
  const dstA = raw[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  const outR = (sr * srcA + raw[idx] * dstA * (1 - srcA)) / outA;
  const outG = (sg * srcA + raw[idx + 1] * dstA * (1 - srcA)) / outA;
  const outB = (sb * srcA + raw[idx + 2] * dstA * (1 - srcA)) / outA;
  raw[idx] = Math.round(outR);
  raw[idx + 1] = Math.round(outG);
  raw[idx + 2] = Math.round(outB);
  raw[idx + 3] = Math.round(outA * 255);
}

/**
 * Generates an anti-aliased transparent-background full-color foreground PNG (#e2e8f0 brackets +
 * #38bdf8 cyan cursor) sized for Android's 108dp adaptive foreground mipmap densities.
 */
export function renderDefaultColorForegroundPngBuffer({ size }) {
  const [brR, brG, brB] = parseHexRgb(ORIGINAL_LAUNCHER_COLORS.bracket);
  const [cuR, cuG, cuB] = parseHexRgb(ORIGINAL_LAUNCHER_COLORS.cursor);

  const unitToPx = (2.7 * size) / 108;
  const origin = (21.6 * size) / 108;
  const mapCoord = (v) => origin + v * unitToPx;
  const bracketRadius = (2.1 / 2) * unitToPx;
  const cursorRadius = (2.35 / 2) * unitToPx;

  const bracketSegments = [
    [mapCoord(9.25), mapCoord(6.75), mapCoord(6.75), mapCoord(6.75)],
    [mapCoord(6.75), mapCoord(6.75), mapCoord(6.75), mapCoord(17.25)],
    [mapCoord(6.75), mapCoord(17.25), mapCoord(9.25), mapCoord(17.25)],
    [mapCoord(14.75), mapCoord(6.75), mapCoord(17.25), mapCoord(6.75)],
    [mapCoord(17.25), mapCoord(6.75), mapCoord(17.25), mapCoord(17.25)],
    [mapCoord(17.25), mapCoord(17.25), mapCoord(14.75), mapCoord(17.25)],
  ];
  const cursorSeg = [mapCoord(12), mapCoord(7), mapCoord(12), mapCoord(17)];

  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * rowStride;
    raw[rowOffset] = 0;
    const py = y + 0.5;
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const idx = rowOffset + 1 + x * 4;

      let minBracketDist = Infinity;
      for (let s = 0; s < bracketSegments.length; s += 1) {
        const [ax, ay, bx, by] = bracketSegments[s];
        const d = distToSegment(px, py, ax, ay, bx, by);
        if (d < minBracketDist) minBracketDist = d;
      }
      const bracketCov = Math.max(0, Math.min(1, bracketRadius + 0.5 - minBracketDist));
      if (bracketCov > 0) {
        blendPixelOver(raw, idx, brR, brG, brB, bracketCov);
      }

      const cursorDist = distToSegment(
        px,
        py,
        cursorSeg[0],
        cursorSeg[1],
        cursorSeg[2],
        cursorSeg[3]
      );
      const cursorCov = Math.max(0, Math.min(1, cursorRadius + 0.5 - cursorDist));
      if (cursorCov > 0) {
        blendPixelOver(raw, idx, cuR, cuG, cuB, cursorCov);
      }
    }
  }

  return encodeRgbaPng(size, raw);
}

/**
 * Generates an anti-aliased full-color dark badge PNG (#121316 background + #e2e8f0 brackets +
 * #38bdf8 cyan cursor) as legacy density fallback for ic_launcher / ic_launcher_round.
 */
export function renderDefaultColorBadgePngBuffer({ size, round = false }) {
  const [bgR, bgG, bgB] = parseHexRgb(ORIGINAL_LAUNCHER_COLORS.background);
  const [brR, brG, brB] = parseHexRgb(ORIGINAL_LAUNCHER_COLORS.bracket);
  const [cuR, cuG, cuB] = parseHexRgb(ORIGINAL_LAUNCHER_COLORS.cursor);

  const unitToPx = size / 24;
  const mapCoord = (v) => v * unitToPx;
  const bracketRadius = (2.1 / 2) * unitToPx;
  const cursorRadius = (2.35 / 2) * unitToPx;
  const half = size / 2;
  const cornerR = round ? size * 0.46 : size * 0.25;
  const innerLimit = half - cornerR;

  const bracketSegments = [
    [mapCoord(9.25), mapCoord(6.75), mapCoord(6.75), mapCoord(6.75)],
    [mapCoord(6.75), mapCoord(6.75), mapCoord(6.75), mapCoord(17.25)],
    [mapCoord(6.75), mapCoord(17.25), mapCoord(9.25), mapCoord(17.25)],
    [mapCoord(14.75), mapCoord(6.75), mapCoord(17.25), mapCoord(6.75)],
    [mapCoord(17.25), mapCoord(6.75), mapCoord(17.25), mapCoord(17.25)],
    [mapCoord(17.25), mapCoord(17.25), mapCoord(14.75), mapCoord(17.25)],
  ];
  const cursorSeg = [mapCoord(12), mapCoord(7), mapCoord(12), mapCoord(17)];

  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * rowStride;
    raw[rowOffset] = 0;
    const py = y + 0.5;
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const idx = rowOffset + 1 + x * 4;

      let shapeDist;
      if (round) {
        shapeDist = Math.hypot(px - half, py - half) - cornerR;
      } else {
        const dx = Math.max(0, Math.abs(px - half) - innerLimit);
        const dy = Math.max(0, Math.abs(py - half) - innerLimit);
        shapeDist = Math.hypot(dx, dy) - cornerR;
      }

      const bgCov = Math.max(0, Math.min(1, 0.5 - shapeDist));
      if (bgCov <= 0) continue;

      blendPixelOver(raw, idx, bgR, bgG, bgB, bgCov);

      let minBracketDist = Infinity;
      for (let s = 0; s < bracketSegments.length; s += 1) {
        const [ax, ay, bx, by] = bracketSegments[s];
        const d = distToSegment(px, py, ax, ay, bx, by);
        if (d < minBracketDist) minBracketDist = d;
      }
      const bracketCov = Math.max(0, Math.min(1, bracketRadius + 0.5 - minBracketDist));
      if (bracketCov > 0) {
        blendPixelOver(raw, idx, brR, brG, brB, bracketCov * bgCov);
      }

      const cursorDist = distToSegment(
        px,
        py,
        cursorSeg[0],
        cursorSeg[1],
        cursorSeg[2],
        cursorSeg[3]
      );
      const cursorCov = Math.max(0, Math.min(1, cursorRadius + 0.5 - cursorDist));
      if (cursorCov > 0) {
        blendPixelOver(raw, idx, cuR, cuG, cuB, cursorCov * bgCov);
      }
    }
  }

  return encodeRgbaPng(size, raw);
}
