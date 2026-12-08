import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import {
  ANDROID_LAUNCHER_ALIAS_SPECS,
  LINE_ART_LAUNCHER_COLORS,
  LINE_ART_SVG_METRICS,
  ORIGINAL_LAUNCHER_COLORS,
  applyLauncherAliasesToManifest,
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildDefaultBadgeVectorXml,
  buildLauncherColorsXml,
  buildLineArtSvg,
  buildLineArtVectorXml,
  buildStatusNotificationIconXml,
  convertSvgToVectorDrawableXml,
  renderDefaultColorBadgePngBuffer,
  renderDefaultColorForegroundPngBuffer,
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

test('buildLauncherColorsXml restores original dark badge and defines Day/Night #000000/#ffffff line-art inks', () => {
  const dayXml = buildLauncherColorsXml('day');
  assert.match(dayXml, /<color name="ic_launcher_background">#121316<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_background">#00000000<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_light_ink">#000000<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_dark_ink">#ffffff<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_auto_ink">#000000<\/color>/);

  const nightXml = buildLauncherColorsXml('night');
  assert.match(nightXml, /<color name="ic_launcher_background">#121316<\/color>/);
  assert.match(nightXml, /<color name="ic_launcher_line_background">#00000000<\/color>/);
  assert.match(nightXml, /<color name="ic_launcher_line_auto_ink">#ffffff<\/color>/);

  assert.deepEqual(ORIGINAL_LAUNCHER_COLORS, {
    background: '#121316',
    bracket: '#e2e8f0',
    cursor: '#38bdf8',
  });
  assert.deepEqual(LINE_ART_LAUNCHER_COLORS, {
    background: '#00000000',
    lightInk: '#000000',
    darkInk: '#ffffff',
  });
});

test('public canonical 48x48 hairline SVGs match generator geometry (37x37 square bounds, 1px round stroke)', () => {
  assert.equal(LINE_ART_SVG_METRICS.viewBoxSize, 48);
  assert.equal(LINE_ART_SVG_METRICS.boundsMin, 5.5);
  assert.equal(LINE_ART_SVG_METRICS.boundsMax, 42.5);
  assert.equal(LINE_ART_SVG_METRICS.strokeWidth, 1);

  const publicLightSvg = fs.readFileSync(
    path.join(process.cwd(), 'public', 'yapto-icon-line-light.svg'),
    'utf8'
  );
  const publicDarkSvg = fs.readFileSync(
    path.join(process.cwd(), 'public', 'yapto-icon-line-dark.svg'),
    'utf8'
  );

  assert.equal(publicLightSvg, buildLineArtSvg('#000000'));
  assert.equal(publicDarkSvg, buildLineArtSvg('#ffffff'));
  assert.match(publicLightSvg, /viewBox="0 0 48 48"/);
  assert.match(publicLightSvg, /stroke="#000000"/);
  assert.match(publicDarkSvg, /stroke="#ffffff"/);
  assert.equal((publicLightSvg.match(/stroke-width="1"/g) || []).length, 3);
  assert.equal((publicDarkSvg.match(/stroke-linecap="round"/g) || []).length, 3);
  assert.equal((publicDarkSvg.match(/stroke-linejoin="round"/g) || []).length, 3);
});

test('convertSvgToVectorDrawableXml and buildLineArtVectorXml produce 48dp hairline Android VectorDrawables', () => {
  const autoXml = buildLineArtVectorXml();
  assert.match(autoXml, /android:width="48dp"/);
  assert.match(autoXml, /android:height="48dp"/);
  assert.match(autoXml, /android:viewportWidth="48"/);
  assert.match(autoXml, /android:viewportHeight="48"/);
  assert.match(autoXml, /android:pathData="M14\.3,5\.5H5\.5V42\.5H14\.3"/);
  assert.match(autoXml, /android:pathData="M33\.7,5\.5H42\.5V42\.5H33\.7"/);
  assert.match(autoXml, /android:pathData="M24,5\.5V42\.5"/);
  assert.equal((autoXml.match(/android:strokeWidth="1"/g) || []).length, 3);
  assert.equal(
    (autoXml.match(/android:strokeColor="@color\/ic_launcher_line_auto_ink"/g) || []).length,
    3
  );

  const styledSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><style>.cls{fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round;}</style></defs><line class="cls" x1="24" y1="5.5" x2="24" y2="42.5" /></svg>`;
  const convertedLine = convertSvgToVectorDrawableXml(styledSvg);
  assert.match(convertedLine, /android:pathData="M24,5\.5L24,42\.5"/);
  assert.match(convertedLine, /android:strokeColor="#fff"/);
  assert.match(convertedLine, /android:strokeWidth="1"/);
});

test('buildAdaptiveForegroundVectorXml restores original YAPTO [ | ] foreground proportions and colors', () => {
  const fgXml = buildAdaptiveForegroundVectorXml();
  assert.match(fgXml, /android:viewportWidth="108"/);
  assert.match(fgXml, /android:viewportHeight="108"/);
  assert.match(fgXml, /android:translateX="21\.6"/);
  assert.match(fgXml, /android:translateY="21\.6"/);
  assert.match(fgXml, /android:scaleX="2\.7"/);
  assert.match(fgXml, /android:scaleY="2\.7"/);
  assert.match(fgXml, /android:pathData="M9\.25,6\.75H6\.75V17\.25H9\.25"/);
  assert.match(fgXml, /android:pathData="M14\.75,6\.75H17\.25V17\.25H14\.75"/);
  assert.match(fgXml, /android:pathData="M12,7L12,17"/);
  assert.match(fgXml, /android:strokeColor="#e2e8f0"/);
  assert.match(fgXml, /android:strokeColor="#38bdf8"/);
});

test('buildAdaptiveIconXml preserves default badge icon configuration', () => {
  const defaultXml = buildAdaptiveIconXml({ includeMonochrome: false });
  assert.match(defaultXml, /<background android:drawable="@color\/ic_launcher_background" \/>/);
  assert.match(defaultXml, /<foreground android:drawable="@drawable\/ic_launcher_foreground" \/>/);
  assert.doesNotMatch(defaultXml, /<monochrome/);
});

test('applyLauncherAliasesToManifest binds line-art aliases to @drawable VectorDrawables and preserves MainActivity ACTION_SEND', () => {
  const sampleManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application>
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
        </activity>
    </application>
</manifest>`;

  const firstPass = applyLauncherAliasesToManifest(sampleManifest);
  assert.equal(ANDROID_LAUNCHER_ALIAS_SPECS.length, 4);
  assert.match(firstPass, /<action android:name="android\.intent\.action\.SEND" \/>/);
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherDefault"[\s\S]*?android:enabled="true"[\s\S]*?android:icon="@mipmap\/ic_launcher"/
  );
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherLineAuto"[\s\S]*?android:enabled="false"[\s\S]*?android:icon="@drawable\/ic_launcher_line_auto"[\s\S]*?android:roundIcon="@drawable\/ic_launcher_line_auto"/
  );
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherLineLight"[\s\S]*?android:enabled="false"[\s\S]*?android:icon="@drawable\/ic_launcher_line_light"[\s\S]*?android:roundIcon="@drawable\/ic_launcher_line_light"/
  );
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherLineDark"[\s\S]*?android:enabled="false"[\s\S]*?android:icon="@drawable\/ic_launcher_line_dark"[\s\S]*?android:roundIcon="@drawable\/ic_launcher_line_dark"/
  );

  const aliasCount = (firstPass.match(/<activity-alias/g) || []).length;
  const launcherFilterCount = (firstPass.match(/android\.intent\.category\.LAUNCHER/g) || [])
    .length;
  assert.equal(aliasCount, 4);
  assert.equal(launcherFilterCount, 4);

  const secondPass = applyLauncherAliasesToManifest(firstPass);
  assert.equal(secondPass, firstPass);
});

test('buildDefaultBadgeVectorXml and full-color fallback PNG generators render original badge colors without line-art fallback', () => {
  const badgeVec = buildDefaultBadgeVectorXml();
  assert.match(badgeVec, /android:fillColor="#121316"/);
  assert.match(badgeVec, /android:strokeColor="#e2e8f0"/);
  assert.match(badgeVec, /android:strokeColor="#38bdf8"/);

  const fgPng = decodeRgbaPng(renderDefaultColorForegroundPngBuffer({ size: 108 }));
  const fgStride = 1 + 108 * 4;
  // Foreground corners stay transparent
  assert.equal(fgPng.raw[1 + 3], 0);
  // Center bar at (54, 54) is #38bdf8 cyan
  const fgCenterIdx = 54 * fgStride + 1 + 54 * 4;
  assert.deepEqual(
    [
      fgPng.raw[fgCenterIdx],
      fgPng.raw[fgCenterIdx + 1],
      fgPng.raw[fgCenterIdx + 2],
      fgPng.raw[fgCenterIdx + 3],
    ],
    [0x38, 0xbd, 0xf8, 255]
  );

  const roundBadge = decodeRgbaPng(renderDefaultColorBadgePngBuffer({ size: 96, round: true }));
  const badgeStride = 1 + 96 * 4;
  assert.equal(roundBadge.raw[1 + 3], 0);
  // Badge surface around (16, 48) is #121316 dark background
  const badgeSurfaceIdx = 48 * badgeStride + 1 + 16 * 4;
  assert.deepEqual(
    [
      roundBadge.raw[badgeSurfaceIdx],
      roundBadge.raw[badgeSurfaceIdx + 1],
      roundBadge.raw[badgeSurfaceIdx + 2],
      roundBadge.raw[badgeSurfaceIdx + 3],
    ],
    [0x12, 0x13, 0x16, 255]
  );
  // Left bracket spine around (27, 48) is #e2e8f0
  const badgeBracketIdx = 48 * badgeStride + 1 + 27 * 4;
  assert.deepEqual(
    [
      roundBadge.raw[badgeBracketIdx],
      roundBadge.raw[badgeBracketIdx + 1],
      roundBadge.raw[badgeBracketIdx + 2],
      roundBadge.raw[badgeBracketIdx + 3],
    ],
    [0xe2, 0xe8, 0xf0, 255]
  );
  // Center cursor at (48, 48) is #38bdf8 cyan
  const badgeCenterIdx = 48 * badgeStride + 1 + 48 * 4;
  assert.deepEqual(
    [
      roundBadge.raw[badgeCenterIdx],
      roundBadge.raw[badgeCenterIdx + 1],
      roundBadge.raw[badgeCenterIdx + 2],
      roundBadge.raw[badgeCenterIdx + 3],
    ],
    [0x38, 0xbd, 0xf8, 255]
  );
});

test('buildStatusNotificationIconXml preserves crisp monochrome notification glyph', () => {
  const statXml = buildStatusNotificationIconXml();
  assert.match(statXml, /android:viewportWidth="24"/);
  assert.match(statXml, /android:strokeColor="#FFFFFF"/);
});
