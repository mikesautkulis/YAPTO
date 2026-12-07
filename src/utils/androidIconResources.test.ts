import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import {
  ANDROID_LAUNCHER_ALIAS_SPECS,
  LINE_ART_LAUNCHER_COLORS,
  ORIGINAL_LAUNCHER_COLORS,
  applyLauncherAliasesToManifest,
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildAdaptiveMonochromeVectorXml,
  buildLauncherColorsXml,
  buildLineArtVectorXml,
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

test('buildLauncherColorsXml restores original dark badge and defines Day/Night transparent line-art inks', () => {
  const dayXml = buildLauncherColorsXml('day');
  assert.match(dayXml, /<color name="ic_launcher_background">#121316<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_background">#00000000<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_light_ink">#18181b<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_dark_ink">#ffffff<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_line_auto_ink">#18181b<\/color>/);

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
    lightInk: '#18181b',
    darkInk: '#ffffff',
  });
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

test('buildLineArtVectorXml and buildAdaptiveMonochromeVectorXml match original 21.6 / 2.7x proportions with 1.15 stroke', () => {
  const autoXml = buildLineArtVectorXml();
  assert.match(autoXml, /android:translateX="21\.6"/);
  assert.match(autoXml, /android:translateY="21\.6"/);
  assert.match(autoXml, /android:scaleX="2\.7"/);
  assert.match(autoXml, /android:scaleY="2\.7"/);
  assert.match(autoXml, /android:pathData="M9\.25,6\.75H6\.75V17\.25H9\.25"/);
  assert.match(autoXml, /android:pathData="M14\.75,6\.75H17\.25V17\.25H14\.75"/);
  assert.match(autoXml, /android:pathData="M12,6\.75L12,17\.25"/);
  assert.equal((autoXml.match(/android:strokeWidth="1\.15"/g) || []).length, 3);
  assert.equal(
    (autoXml.match(/android:strokeColor="@color\/ic_launcher_line_auto_ink"/g) || []).length,
    3
  );

  const monoXml = buildAdaptiveMonochromeVectorXml();
  assert.equal((monoXml.match(/android:strokeColor="#FFFFFF"/g) || []).length, 3);
  assert.equal((monoXml.match(/android:strokeWidth="1\.15"/g) || []).length, 3);
});

test('buildAdaptiveIconXml supports default v26 icons and optional v33 monochrome line-art icons', () => {
  const defaultXml = buildAdaptiveIconXml({ includeMonochrome: false });
  assert.match(defaultXml, /<background android:drawable="@color\/ic_launcher_background" \/>/);
  assert.match(defaultXml, /<foreground android:drawable="@drawable\/ic_launcher_foreground" \/>/);
  assert.doesNotMatch(defaultXml, /<monochrome/);

  const lineV33Xml = buildAdaptiveIconXml({
    background: '@color/ic_launcher_line_background',
    foreground: '@drawable/ic_launcher_line_auto_foreground',
    includeMonochrome: true,
    monochrome: '@drawable/ic_launcher_line_monochrome',
  });
  assert.match(
    lineV33Xml,
    /<background android:drawable="@color\/ic_launcher_line_background" \/>/
  );
  assert.match(
    lineV33Xml,
    /<foreground android:drawable="@drawable\/ic_launcher_line_auto_foreground" \/>/
  );
  assert.match(
    lineV33Xml,
    /<monochrome android:drawable="@drawable\/ic_launcher_line_monochrome" \/>/
  );
});

test('applyLauncherAliasesToManifest moves LAUNCHER filter to 4 aliases and keeps MainActivity ACTION_SEND', () => {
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
    /android:name="app\.yapto\.notes\.LauncherDefault"[\s\S]*?android:enabled="true"/
  );
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherLineAuto"[\s\S]*?android:enabled="false"/
  );
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherLineLight"[\s\S]*?android:enabled="false"/
  );
  assert.match(
    firstPass,
    /android:name="app\.yapto\.notes\.LauncherLineDark"[\s\S]*?android:enabled="false"/
  );

  const aliasCount = (firstPass.match(/<activity-alias/g) || []).length;
  const launcherFilterCount = (firstPass.match(/android\.intent\.category\.LAUNCHER/g) || [])
    .length;
  assert.equal(aliasCount, 4);
  assert.equal(launcherFilterCount, 4);

  // Applying a second time is idempotent
  const secondPass = applyLauncherAliasesToManifest(firstPass);
  assert.equal(secondPass, firstPass);
});

test('renderLauncherPngBuffer emits transparent Day (#18181b) and Night (#ffffff) PNGs in original square proportion', () => {
  const dayMdpi = decodeRgbaPng(
    renderLauncherPngBuffer({ size: 48, mode: 'day', safeZonePadding: true })
  );
  assert.equal(dayMdpi.width, 48);
  assert.equal(dayMdpi.height, 48);
  const mdpiStride = 1 + 48 * 4;
  assert.equal(dayMdpi.raw[1 + 3], 0);
  const mdpiCenterIdx = 24 * mdpiStride + 1 + 24 * 4;
  assert.deepEqual(
    [dayMdpi.raw[mdpiCenterIdx], dayMdpi.raw[mdpiCenterIdx + 1], dayMdpi.raw[mdpiCenterIdx + 2]],
    [0x18, 0x18, 0x1b]
  );
  assert.ok(dayMdpi.raw[mdpiCenterIdx + 3] >= 150);

  const day108 = decodeRgbaPng(
    renderLauncherPngBuffer({ size: 108, mode: 'day', safeZonePadding: true })
  );
  const stride108 = 1 + 108 * 4;
  assert.equal(day108.raw[1 + 3], 0);
  // Original proportion keeps y=30 (above 6.75*2.7 + 21.6 = 39.825) transparent
  assert.equal(day108.raw[30 * stride108 + 1 + 54 * 4 + 3], 0);
  const center108Idx = 54 * stride108 + 1 + 54 * 4;
  assert.deepEqual(
    [
      day108.raw[center108Idx],
      day108.raw[center108Idx + 1],
      day108.raw[center108Idx + 2],
      day108.raw[center108Idx + 3],
    ],
    [0x18, 0x18, 0x1b, 255]
  );

  const night192 = decodeRgbaPng(
    renderLauncherPngBuffer({ size: 192, mode: 'night', safeZonePadding: true })
  );
  const stride192 = 1 + 192 * 4;
  assert.equal(night192.raw[1 + 3], 0);
  const center192Idx = 96 * stride192 + 1 + 96 * 4;
  assert.deepEqual(
    [
      night192.raw[center192Idx],
      night192.raw[center192Idx + 1],
      night192.raw[center192Idx + 2],
      night192.raw[center192Idx + 3],
    ],
    [255, 255, 255, 255]
  );
});

test('buildStatusNotificationIconXml preserves crisp monochrome notification glyph', () => {
  const statXml = buildStatusNotificationIconXml();
  assert.match(statXml, /android:viewportWidth="24"/);
  assert.match(statXml, /android:strokeColor="#FFFFFF"/);
});
