import { deflateSync } from 'node:zlib';

export const ORIGINAL_LAUNCHER_COLORS = {
  background: '#121316',
  bracket: '#e2e8f0',
  cursor: '#38bdf8',
};

export const LINE_ART_LAUNCHER_COLORS = {
  background: '#00000000',
  lightInk: '#18181b',
  darkInk: '#ffffff',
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
    icon: '@mipmap/ic_launcher_line_auto',
    roundIcon: '@mipmap/ic_launcher_line_auto_round',
    enabledByDefault: false,
  },
  {
    id: 'line-light',
    className: 'app.yapto.notes.LauncherLineLight',
    icon: '@mipmap/ic_launcher_line_light',
    roundIcon: '@mipmap/ic_launcher_line_light_round',
    enabledByDefault: false,
  },
  {
    id: 'line-dark',
    className: 'app.yapto.notes.LauncherLineDark',
    icon: '@mipmap/ic_launcher_line_dark',
    roundIcon: '@mipmap/ic_launcher_line_dark_round',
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
 * Optional minimalist 1px-proportion line-art [ | ] vector using exact original square proportions
 * (translateX=21.6, translateY=21.6, scale=2.7 on a 24x24 grid).
 */
export function buildLineArtVectorXml(strokeColor = '@color/ic_launcher_line_auto_ink') {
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
            android:strokeColor="${strokeColor}"
            android:strokeWidth="1.15"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M14.75,6.75H17.25V17.25H14.75"
            android:strokeColor="${strokeColor}"
            android:strokeWidth="1.15"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M12,6.75L12,17.25"
            android:strokeColor="${strokeColor}"
            android:strokeWidth="1.15"
            android:strokeLineCap="round" />
    </group>
</vector>
`;
}

export function buildAdaptiveMonochromeVectorXml() {
  return buildLineArtVectorXml('#FFFFFF');
}

export function buildAdaptiveIconXml({
  background = '@color/ic_launcher_background',
  foreground = '@drawable/ic_launcher_foreground',
  includeMonochrome = false,
  monochrome = '@drawable/ic_launcher_line_monochrome',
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

/**
 * Generates an anti-aliased transparent RGBA PNG for optional line-art [ | ] icons
 * matching the exact original square icon proportions (24x24 grid at 21.6 + 2.7x scale).
 */
export function renderLauncherPngBuffer({ size, mode = 'day', safeZonePadding = true }) {
  const inkHex =
    mode === 'night' ? LINE_ART_LAUNCHER_COLORS.darkInk : LINE_ART_LAUNCHER_COLORS.lightInk;
  const [r, g, b] = parseHexRgb(inkHex);

  const unitToPx = safeZonePadding ? (2.7 * size) / 108 : size / 24;
  const origin = safeZonePadding ? (21.6 * size) / 108 : 0;
  const mapCoord = (v) => origin + v * unitToPx;
  const strokeRadius = (1.15 / 2) * unitToPx;

  const segments = [
    // Left bracket [
    [mapCoord(9.25), mapCoord(6.75), mapCoord(6.75), mapCoord(6.75)],
    [mapCoord(6.75), mapCoord(6.75), mapCoord(6.75), mapCoord(17.25)],
    [mapCoord(6.75), mapCoord(17.25), mapCoord(9.25), mapCoord(17.25)],
    // Right bracket ]
    [mapCoord(14.75), mapCoord(6.75), mapCoord(17.25), mapCoord(6.75)],
    [mapCoord(17.25), mapCoord(6.75), mapCoord(17.25), mapCoord(17.25)],
    [mapCoord(17.25), mapCoord(17.25), mapCoord(14.75), mapCoord(17.25)],
    // Center cursor |
    [mapCoord(12), mapCoord(6.75), mapCoord(12), mapCoord(17.25)],
  ];

  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * rowStride;
    raw[rowOffset] = 0;
    const py = y + 0.5;
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      let minDist = Infinity;
      for (let s = 0; s < segments.length; s += 1) {
        const [ax, ay, bx, by] = segments[s];
        const d = distToSegment(px, py, ax, ay, bx, by);
        if (d < minDist) minDist = d;
      }
      const coverage = Math.max(0, Math.min(1, strokeRadius + 0.5 - minDist));
      if (coverage > 0) {
        const idx = rowOffset + 1 + x * 4;
        raw[idx] = r;
        raw[idx + 1] = g;
        raw[idx + 2] = b;
        raw[idx + 3] = Math.round(coverage * 255);
      }
    }
  }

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
