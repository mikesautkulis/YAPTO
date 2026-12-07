import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import {
  ANDROID_LAUNCHER_PALETTES,
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildAdaptiveMonochromeVectorXml,
  buildLauncherColorsXml,
  buildStatusNotificationIconXml,
  renderLauncherPngBuffer,
} from '../../scripts/androidIconResources.mjs';

function decodeRgbaPng(png: Buffer): { width: number; height: number; raw: Buffer } {
  assert.deepEqual(Array.from(png.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrLen = png.readUInt32BE(8);
  assert.equal(ihdrLen, 13);
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(png[25], 6); // RGBA

  let offset = 8;
  const idatChunks: Buffer[] = [];
  while (offset < png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + len);
    if (type === 'IDAT') idatChunks.push(data);
    offset += 12 + len;
    if (type === 'IEND') break;
  }

  return { width, height, raw: inflateSync(Buffer.concat(idatChunks)) };
}

test('buildLauncherColorsXml uses transparent backgrounds and pure Day/Night 1px palettes', () => {
  const dayXml = buildLauncherColorsXml('day');
  assert.match(dayXml, /<color name="ic_launcher_background">#00000000<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_bracket_color">#18181b<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_cursor_color">#18181b<\/color>/);

  const nightXml = buildLauncherColorsXml('night');
  assert.match(nightXml, /<color name="ic_launcher_background">#00000000<\/color>/);
  assert.match(nightXml, /<color name="ic_launcher_bracket_color">#ffffff<\/color>/);
  assert.match(nightXml, /<color name="ic_launcher_cursor_color">#ffffff<\/color>/);

  assert.equal(ANDROID_LAUNCHER_PALETTES.day.background, '#00000000');
  assert.equal(ANDROID_LAUNCHER_PALETTES.night.background, '#00000000');
  assert.notEqual(ANDROID_LAUNCHER_PALETTES.day.bracket, ANDROID_LAUNCHER_PALETTES.night.bracket);
});

test('buildAdaptiveForegroundVectorXml renders 72dp safe-zone full-height [ | ] strokes', () => {
  const fgXml = buildAdaptiveForegroundVectorXml();
  assert.match(fgXml, /android:viewportWidth="108"/);
  assert.match(fgXml, /android:viewportHeight="108"/);
  assert.match(fgXml, /M42\.5,19\.5H35\.5V88\.5H42\.5/);
  assert.match(fgXml, /M65\.5,19\.5H72\.5V88\.5H65\.5/);
  assert.match(fgXml, /M54,19\.5V88\.5/);
  const strokeWidths = fgXml.match(/android:strokeWidth="3"/g) || [];
  assert.equal(strokeWidths.length, 3);
  assert.match(fgXml, /android:strokeColor="@color\/ic_launcher_bracket_color"/);
  assert.match(fgXml, /android:strokeColor="@color\/ic_launcher_cursor_color"/);
});

test('buildAdaptiveMonochromeVectorXml matches 72dp safe-zone uniform 1px-proportion [ | ] line art', () => {
  const monoXml = buildAdaptiveMonochromeVectorXml();
  assert.match(monoXml, /android:viewportWidth="108"/);
  assert.match(monoXml, /android:viewportHeight="108"/);
  const strokeColors = monoXml.match(/android:strokeColor="#FFFFFF"/g) || [];
  assert.equal(strokeColors.length, 3);
  const strokeWidths = monoXml.match(/android:strokeWidth="3"/g) || [];
  assert.equal(strokeWidths.length, 3);
  assert.match(monoXml, /M42\.5,19\.5H35\.5V88\.5H42\.5/);
  assert.match(monoXml, /M65\.5,19\.5H72\.5V88\.5H65\.5/);
  assert.match(monoXml, /M54,19\.5V88\.5/);
});

test('buildAdaptiveIconXml omits monochrome in v26 and includes monochrome in v33', () => {
  const v26Xml = buildAdaptiveIconXml({ includeMonochrome: false });
  assert.match(v26Xml, /<background android:drawable="@color\/ic_launcher_background" \/>/);
  assert.match(v26Xml, /<foreground android:drawable="@drawable\/ic_launcher_foreground" \/>/);
  assert.doesNotMatch(v26Xml, /<monochrome/);

  const v33Xml = buildAdaptiveIconXml({ includeMonochrome: true });
  assert.match(v33Xml, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome" \/>/);
});

test('renderLauncherPngBuffer emits transparent Day (#18181b) and Night (#ffffff) full-height PNGs', () => {
  const dayMdpi = decodeRgbaPng(
    renderLauncherPngBuffer({ size: 48, mode: 'day', safeZonePadding: false })
  );
  assert.equal(dayMdpi.width, 48);
  assert.equal(dayMdpi.height, 48);
  const mdpiStride = 1 + 48 * 4;
  // Corner pixel (0,0) must remain fully transparent
  assert.equal(dayMdpi.raw[1 + 3], 0);
  // Center seam pixel on 48px mdpi renders anti-aliased #18181b ink with high coverage
  const mdpiCenterIdx = 24 * mdpiStride + 1 + 24 * 4;
  assert.deepEqual(
    [dayMdpi.raw[mdpiCenterIdx], dayMdpi.raw[mdpiCenterIdx + 1], dayMdpi.raw[mdpiCenterIdx + 2]],
    [0x18, 0x18, 0x1b]
  );
  assert.ok(dayMdpi.raw[mdpiCenterIdx + 3] >= 200);

  const dayXxxhdpi = decodeRgbaPng(
    renderLauncherPngBuffer({ size: 192, mode: 'day', safeZonePadding: false })
  );
  const xxxhdpiStride = 1 + 192 * 4;
  assert.equal(dayXxxhdpi.raw[1 + 3], 0);
  const xxxhdpiCenterIdx = 96 * xxxhdpiStride + 1 + 96 * 4;
  assert.deepEqual(
    [
      dayXxxhdpi.raw[xxxhdpiCenterIdx],
      dayXxxhdpi.raw[xxxhdpiCenterIdx + 1],
      dayXxxhdpi.raw[xxxhdpiCenterIdx + 2],
      dayXxxhdpi.raw[xxxhdpiCenterIdx + 3],
    ],
    [0x18, 0x18, 0x1b, 255]
  );

  const nightPng = decodeRgbaPng(
    renderLauncherPngBuffer({ size: 108, mode: 'night', safeZonePadding: true })
  );
  const nightStride = 1 + 108 * 4;
  assert.equal(nightPng.raw[1 + 3], 0);
  const nightCenterIdx = 54 * nightStride + 1 + 54 * 4;
  assert.deepEqual(
    [
      nightPng.raw[nightCenterIdx],
      nightPng.raw[nightCenterIdx + 1],
      nightPng.raw[nightCenterIdx + 2],
      nightPng.raw[nightCenterIdx + 3],
    ],
    [255, 255, 255, 255]
  );
  // Safe-zone outer margin (y=5, x=54) stays transparent while y=54 inside safe zone is drawn
  const topMarginIdx = 5 * nightStride + 1 + 54 * 4;
  assert.equal(nightPng.raw[topMarginIdx + 3], 0);
});

test('buildStatusNotificationIconXml preserves crisp monochrome notification glyph', () => {
  const statXml = buildStatusNotificationIconXml();
  assert.match(statXml, /android:viewportWidth="24"/);
  assert.match(statXml, /android:strokeColor="#FFFFFF"/);
});
