import { deflateSync } from 'node:zlib';

export const ANDROID_LAUNCHER_PALETTES = {
  day: {
    background: '#00000000',
    bracket: '#18181b',
    cursor: '#18181b',
  },
  night: {
    background: '#00000000',
    bracket: '#ffffff',
    cursor: '#ffffff',
  },
};

export function buildLauncherColorsXml(mode = 'day') {
  const palette =
    mode === 'night' ? ANDROID_LAUNCHER_PALETTES.night : ANDROID_LAUNCHER_PALETTES.day;
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${palette.background}</color>
    <color name="ic_launcher_bracket_color">${palette.bracket}</color>
    <color name="ic_launcher_cursor_color">${palette.cursor}</color>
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
 * 72dp safe-zone full-height [ | ] mark on Android's 108dp adaptive canvas:
 * centerline y spans 19.5..88.5 with strokeWidth=3 -> outer ink spans exact 18..90 (72dp).
 */
export function buildAdaptiveForegroundVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:pathData="M42.5,19.5H35.5V88.5H42.5"
        android:strokeColor="@color/ic_launcher_bracket_color"
        android:strokeWidth="3"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="M65.5,19.5H72.5V88.5H65.5"
        android:strokeColor="@color/ic_launcher_bracket_color"
        android:strokeWidth="3"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="M54,19.5V88.5"
        android:strokeColor="@color/ic_launcher_cursor_color"
        android:strokeWidth="3"
        android:strokeLineCap="round" />
</vector>
`;
}

/**
 * Uniform crisp 1px-proportion line-art [ | ] mark spanning the 72dp Android 13+ monochrome safe zone.
 */
export function buildAdaptiveMonochromeVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:pathData="M42.5,19.5H35.5V88.5H42.5"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="3"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="M65.5,19.5H72.5V88.5H65.5"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="3"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:pathData="M54,19.5V88.5"
        android:strokeColor="#FFFFFF"
        android:strokeWidth="3"
        android:strokeLineCap="round" />
</vector>
`;
}

export function buildAdaptiveIconXml({ includeMonochrome = false } = {}) {
  const monochromeLine = includeMonochrome
    ? '\n    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />'
    : '';
  return `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />${monochromeLine}
</adaptive-icon>
`;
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
 * Generates an anti-aliased transparent RGBA PNG for Day (#18181b) or Night (#ffffff)
 * Android mipmap launcher icons.
 */
export function renderLauncherPngBuffer({ size, mode = 'day', safeZonePadding = false }) {
  const palette =
    mode === 'night' ? ANDROID_LAUNCHER_PALETTES.night : ANDROID_LAUNCHER_PALETTES.day;
  const [r, g, b] = parseHexRgb(palette.bracket);

  // Normalized 108dp coordinates: [18..90] safe zone for adaptive foreground,
  // or zoomed so outer ink spans ~88% height for standalone launcher PNGs.
  const scaleFactor = safeZonePadding ? 1 : 95 / 72;
  const mapCoord = (v) => ((v - 54) * scaleFactor + 54) * (size / 108);
  const strokeRadius = (1.5 * scaleFactor * size) / 108;

  const segments = [
    // Left bracket [
    [mapCoord(42.5), mapCoord(19.5), mapCoord(35.5), mapCoord(19.5)],
    [mapCoord(35.5), mapCoord(19.5), mapCoord(35.5), mapCoord(88.5)],
    [mapCoord(35.5), mapCoord(88.5), mapCoord(42.5), mapCoord(88.5)],
    // Right bracket ]
    [mapCoord(65.5), mapCoord(19.5), mapCoord(72.5), mapCoord(19.5)],
    [mapCoord(72.5), mapCoord(19.5), mapCoord(72.5), mapCoord(88.5)],
    [mapCoord(72.5), mapCoord(88.5), mapCoord(65.5), mapCoord(88.5)],
    // Center cursor |
    [mapCoord(54), mapCoord(19.5), mapCoord(54), mapCoord(88.5)],
  ];

  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * rowStride;
    raw[rowOffset] = 0; // PNG filter type 0 (None)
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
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
