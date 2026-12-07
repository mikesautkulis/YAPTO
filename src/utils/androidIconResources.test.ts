import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDROID_LAUNCHER_PALETTES,
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildAdaptiveMonochromeVectorXml,
  buildLauncherColorsXml,
  buildStatusNotificationIconXml,
} from '../../scripts/androidIconResources.mjs';

test('buildLauncherColorsXml emits distinct high-contrast Day and Night adaptive palettes', () => {
  const dayXml = buildLauncherColorsXml('day');
  assert.match(dayXml, /<color name="ic_launcher_background">#f8fafc<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_bracket_color">#18181b<\/color>/);
  assert.match(dayXml, /<color name="ic_launcher_cursor_color">#0284c7<\/color>/);

  const nightXml = buildLauncherColorsXml('night');
  assert.match(nightXml, /<color name="ic_launcher_background">#121316<\/color>/);
  assert.match(nightXml, /<color name="ic_launcher_bracket_color">#e2e8f0<\/color>/);
  assert.match(nightXml, /<color name="ic_launcher_cursor_color">#38bdf8<\/color>/);

  assert.notEqual(
    ANDROID_LAUNCHER_PALETTES.day.background,
    ANDROID_LAUNCHER_PALETTES.night.background
  );
  assert.notEqual(ANDROID_LAUNCHER_PALETTES.day.bracket, ANDROID_LAUNCHER_PALETTES.night.bracket);
});

test('buildAdaptiveForegroundVectorXml references Day/Night color tokens for [ | ] paths', () => {
  const fgXml = buildAdaptiveForegroundVectorXml();
  assert.match(fgXml, /android:viewportWidth="108"/);
  assert.match(fgXml, /android:viewportHeight="108"/);
  assert.match(fgXml, /android:strokeColor="@color\/ic_launcher_bracket_color"/);
  assert.match(fgXml, /android:strokeColor="@color\/ic_launcher_cursor_color"/);
});

test('buildAdaptiveMonochromeVectorXml renders uniform 1px-proportion [ | ] line art within safe zone', () => {
  const monoXml = buildAdaptiveMonochromeVectorXml();
  assert.match(monoXml, /android:viewportWidth="108"/);
  assert.match(monoXml, /android:viewportHeight="108"/);
  const strokeColors = monoXml.match(/android:strokeColor="#FFFFFF"/g) || [];
  assert.equal(strokeColors.length, 3);
  const strokeWidths = monoXml.match(/android:strokeWidth="1\.15"/g) || [];
  assert.equal(strokeWidths.length, 3);
  assert.match(monoXml, /M9\.25,6\.75H6\.75V17\.25H9\.25/);
  assert.match(monoXml, /M14\.75,6\.75H17\.25V17\.25H14\.75/);
  assert.match(monoXml, /M12,6\.75L12,17\.25/);
});

test('buildAdaptiveIconXml omits monochrome in v26 and includes monochrome in v33', () => {
  const v26Xml = buildAdaptiveIconXml({ includeMonochrome: false });
  assert.match(v26Xml, /<background android:drawable="@color\/ic_launcher_background" \/>/);
  assert.match(v26Xml, /<foreground android:drawable="@drawable\/ic_launcher_foreground" \/>/);
  assert.doesNotMatch(v26Xml, /<monochrome/);

  const v33Xml = buildAdaptiveIconXml({ includeMonochrome: true });
  assert.match(v33Xml, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome" \/>/);
});

test('buildStatusNotificationIconXml preserves crisp monochrome notification glyph', () => {
  const statXml = buildStatusNotificationIconXml();
  assert.match(statXml, /android:viewportWidth="24"/);
  assert.match(statXml, /android:strokeColor="#FFFFFF"/);
});
