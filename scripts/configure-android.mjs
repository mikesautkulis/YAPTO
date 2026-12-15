import fs from 'node:fs';
import path from 'node:path';
import {
  applyLauncherAliasesToManifest,
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildDefaultBadgeVectorXml,
  buildLauncherColorsXml,
  buildLineArtSvg,
  buildStatusNotificationIconXml,
  convertSvgToVectorDrawableXml,
  LINE_ART_LAUNCHER_COLORS,
  renderDefaultColorBadgePngBuffer,
  renderDefaultColorForegroundPngBuffer,
} from './androidIconResources.mjs';
import {
  applyTodayWidgetToManifest,
  buildTodayWidgetItemLayoutXml,
  buildTodayWidgetLayoutXml,
  buildTodayWidgetProviderInfoXml,
  buildWidgetAddVectorXml,
  buildWidgetCheckboxVectorXml,
  buildWidgetColorsXml,
  buildWidgetHeaderShapeDrawableXml,
  buildWidgetMarkVectorXml,
  buildWidgetRefreshVectorXml,
  buildWidgetShapeDrawableXml,
  buildWidgetSnoozeVectorXml,
  buildWidgetStringsXml,
} from './androidWidgetResources.mjs';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const appBuildGradlePath = path.join(appDir, 'build.gradle');
const appMainDir = path.join(appDir, 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
const resDir = path.join(appMainDir, 'res');
const overlayJavaDir = path.join(rootDir, 'android-overlay', 'java', 'app', 'yapto', 'notes');
const targetJavaDir = path.join(appMainDir, 'java', 'app', 'yapto', 'notes');

if (!fs.existsSync(manifestPath)) {
  console.error('Android project not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Ensure Android 13+ POST_NOTIFICATIONS, Share Sheet ACTION_SEND, and Notification Receiver
let manifest = fs.readFileSync(manifestPath, 'utf8');
let manifestChanged = false;

const requiredPermissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.WAKE_LOCK',
  'android.permission.READ_CALENDAR',
];
for (const permName of requiredPermissions) {
  if (!manifest.includes(permName)) {
    manifest = manifest.replace(
      '<uses-permission android:name="android.permission.INTERNET" />',
      `<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="${permName}" />`
    );
    manifestChanged = true;
  }
}

if (!manifest.includes('android.intent.action.SEND')) {
  const shareFilter = `            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
                <data android:mimeType="text/markdown" />
            </intent-filter>`;
  manifest = manifest.replace('        </activity>', `${shareFilter}\n        </activity>`);
  manifestChanged = true;
} else if (!manifest.includes('text/markdown')) {
  manifest = manifest.replace(
    '<data android:mimeType="text/plain" />',
    '<data android:mimeType="text/plain" />\n                <data android:mimeType="text/markdown" />'
  );
  manifestChanged = true;
}

if (!manifest.includes('QuickAddNotificationReceiver')) {
  const receiverXml = `        <receiver
            android:name="app.yapto.notes.QuickAddNotificationReceiver"
            android:exported="false" />`;
  manifest = manifest.replace('    </application>', `${receiverXml}\n    </application>`);
  manifestChanged = true;
}

if (!manifest.includes('ReminderAlarmReceiver')) {
  const reminderReceiverXml = `        <receiver
            android:name="app.yapto.notes.ReminderAlarmReceiver"
            android:exported="false" />`;
  manifest = manifest.replace('    </application>', `${reminderReceiverXml}\n    </application>`);
  manifestChanged = true;
}

if (!manifest.includes('ReminderBootReceiver')) {
  const bootReceiverXml = `        <receiver
            android:name="app.yapto.notes.ReminderBootReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>`;
  manifest = manifest.replace('    </application>', `${bootReceiverXml}\n    </application>`);
  manifestChanged = true;
}

if (!manifest.includes('android:enableOnBackInvokedCallback')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:enableOnBackInvokedCallback="true"'
  );
  manifestChanged = true;
}

const manifestWithAliases = applyLauncherAliasesToManifest(manifest);
if (manifestWithAliases !== manifest) {
  manifest = manifestWithAliases;
  manifestChanged = true;
}

const manifestWithWidget = applyTodayWidgetToManifest(manifest);
if (manifestWithWidget !== manifest) {
  manifest = manifestWithWidget;
  manifestChanged = true;
}

if (manifestChanged) {
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

// 2. Ensure AndroidX Core & DocumentFile dependencies + dynamic versionCode/versionName exist in app/build.gradle
const pkgJsonPath = path.join(rootDir, 'package.json');
let packageVersion = '1.0.0';
if (fs.existsSync(pkgJsonPath)) {
  try {
    const parsedPkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    if (typeof parsedPkg?.version === 'string' && parsedPkg.version.trim()) {
      packageVersion = parsedPkg.version.trim();
    }
  } catch {
    // Keep default package version
  }
}

const rawVersionCode = Number.parseInt(process.env.ANDROID_VERSION_CODE || '1', 10);
const androidVersionCode =
  Number.isFinite(rawVersionCode) && rawVersionCode > 0 ? rawVersionCode : 1;
const rawVersionName = (process.env.ANDROID_VERSION_NAME || packageVersion)
  .replace(/["\\\r\n]/g, '')
  .trim();
const androidVersionName = rawVersionName || packageVersion;

if (fs.existsSync(appBuildGradlePath)) {
  let gradle = fs.readFileSync(appBuildGradlePath, 'utf8');
  let gradleChanged = false;
  const requiredDeps = [
    'implementation "androidx.core:core:$androidxCoreVersion"',
    'implementation "androidx.documentfile:documentfile:1.0.1"',
  ];

  for (const dep of requiredDeps) {
    if (!gradle.includes(dep)) {
      gradle = gradle.replace(
        "implementation project(':capacitor-android')",
        `implementation project(':capacitor-android')\n    ${dep}`
      );
      gradleChanged = true;
    }
  }

  const nextGradleWithCode = gradle.replace(/(\bversionCode\s+)\d+/, `$1${androidVersionCode}`);
  if (nextGradleWithCode !== gradle) {
    gradle = nextGradleWithCode;
    gradleChanged = true;
  }

  const nextGradleWithName = gradle.replace(
    /(\bversionName\s+)"[^"]*"/,
    `$1"${androidVersionName}"`
  );
  if (nextGradleWithName !== gradle) {
    gradle = nextGradleWithName;
    gradleChanged = true;
  }

  const rawDebugKeystoreFile = (process.env.ANDROID_DEBUG_KEYSTORE_FILE || '').trim();
  if (rawDebugKeystoreFile) {
    const resolvedDebugKeystore = path.resolve(rawDebugKeystoreFile);
    if (!fs.existsSync(resolvedDebugKeystore)) {
      console.error(`ANDROID_DEBUG_KEYSTORE_FILE not found: ${resolvedDebugKeystore}`);
      process.exit(1);
    }
    const escapedKeystorePath = resolvedDebugKeystore.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    if (!gradle.includes('signingConfigs {') && gradle.includes('    buildTypes {')) {
      gradle = gradle.replace(
        '    buildTypes {',
        `    signingConfigs {
        debug {
            storeFile file('${escapedKeystorePath}')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }`
      );
      gradleChanged = true;
    }
  }

  if (gradleChanged) {
    fs.writeFileSync(appBuildGradlePath, gradle, 'utf8');
  }
}

// 3. Install custom Kotlin/Java Capacitor plugin & notification receiver classes
if (fs.existsSync(overlayJavaDir)) {
  fs.mkdirSync(targetJavaDir, { recursive: true });
  for (const fileName of fs.readdirSync(overlayJavaDir)) {
    if (!fileName.endsWith('.java')) continue;
    fs.copyFileSync(path.join(overlayJavaDir, fileName), path.join(targetJavaDir, fileName));
  }
}

// 4. Write monochrome notification status bar icon matching YAPTO [ | ]
const statusIconPath = path.join(resDir, 'drawable', 'ic_stat_yapto.xml');
fs.mkdirSync(path.dirname(statusIconPath), { recursive: true });
fs.writeFileSync(statusIconPath, buildStatusNotificationIconXml(), 'utf8');

// 5. Set original badge background (#121316) + Day/Night color tokens for optional line-art icons
const dayColorsPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(dayColorsPath), { recursive: true });
fs.writeFileSync(dayColorsPath, buildLauncherColorsXml('day'), 'utf8');

const nightColorsPath = path.join(resDir, 'values-night', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(nightColorsPath), { recursive: true });
fs.writeFileSync(nightColorsPath, buildLauncherColorsXml('night'), 'utf8');

// 6. Restore original YAPTO adaptive foreground & write optional transparent line-art vectors
const staleTemplateDrawables = [
  path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable-anydpi-v24', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_background.xml'),
  path.join(resDir, 'drawable-night', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_monochrome.xml'),
  path.join(resDir, 'mipmap-anydpi-v24', 'ic_launcher.xml'),
  path.join(resDir, 'mipmap-anydpi-v24', 'ic_launcher_round.xml'),
  path.join(resDir, 'mipmap-anydpi-v33', 'ic_launcher.xml'),
  path.join(resDir, 'mipmap-anydpi-v33', 'ic_launcher_round.xml'),
  path.join(resDir, 'mipmap-night-anydpi-v26', 'ic_launcher.xml'),
  path.join(resDir, 'mipmap-night-anydpi-v26', 'ic_launcher_round.xml'),
  path.join(resDir, 'mipmap-night-anydpi-v33', 'ic_launcher.xml'),
  path.join(resDir, 'mipmap-night-anydpi-v33', 'ic_launcher_round.xml'),
];
for (const stalePath of staleTemplateDrawables) {
  if (fs.existsSync(stalePath)) {
    fs.unlinkSync(stalePath);
  }
}

const foregroundVectorPath = path.join(resDir, 'drawable', 'ic_launcher_foreground.xml');
fs.mkdirSync(path.dirname(foregroundVectorPath), { recursive: true });
fs.writeFileSync(foregroundVectorPath, buildAdaptiveForegroundVectorXml(), 'utf8');

const defaultBadgeVectorPath = path.join(resDir, 'drawable', 'ic_launcher_color_badge.xml');
fs.writeFileSync(defaultBadgeVectorPath, buildDefaultBadgeVectorXml(), 'utf8');

// Original default adaptive icon (strictly color: #121316 bg + white/cyan foreground, zero monochrome)
const defaultAdaptiveXml = buildAdaptiveIconXml({
  background: '@color/ic_launcher_background',
  foreground: '@drawable/ic_launcher_foreground',
  includeMonochrome: false,
});
for (const iconXml of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const xmlPathV26 = path.join(resDir, 'mipmap-anydpi-v26', iconXml);
  fs.mkdirSync(path.dirname(xmlPathV26), { recursive: true });
  fs.writeFileSync(xmlPathV26, defaultAdaptiveXml, 'utf8');
}

// Optional line-art icons: canonical 48x48 hairline SVGs converted directly to Android VectorDrawable
// XML in drawable-anydpi / drawable-night-anydpi (zero raster line-art PNGs or opaque adaptive plates).
const lightSvgPath = path.join(rootDir, 'public', 'yapto-icon-line-light.svg');
const darkSvgPath = path.join(rootDir, 'public', 'yapto-icon-line-dark.svg');
const lightSvgMarkup = fs.existsSync(lightSvgPath)
  ? fs.readFileSync(lightSvgPath, 'utf8')
  : buildLineArtSvg(LINE_ART_LAUNCHER_COLORS.lightInk);
const darkSvgMarkup = fs.existsSync(darkSvgPath)
  ? fs.readFileSync(darkSvgPath, 'utf8')
  : buildLineArtSvg(LINE_ART_LAUNCHER_COLORS.darkInk);

const drawableAnydpiDir = path.join(resDir, 'drawable-anydpi');
const drawableNightAnydpiDir = path.join(resDir, 'drawable-night-anydpi');
fs.mkdirSync(drawableAnydpiDir, { recursive: true });
fs.mkdirSync(drawableNightAnydpiDir, { recursive: true });

for (const staleDrawable of [
  'ic_launcher_line_monochrome.xml',
  'ic_launcher_line_auto_foreground.xml',
  'ic_launcher_line_light_foreground.xml',
  'ic_launcher_line_dark_foreground.xml',
  'ic_launcher_line_auto_vector.xml',
  'ic_launcher_line_light_vector.xml',
  'ic_launcher_line_dark_vector.xml',
  'ic_launcher_line_auto.xml',
  'ic_launcher_line_light.xml',
  'ic_launcher_line_dark.xml',
]) {
  for (const dir of [path.join(resDir, 'drawable'), path.join(resDir, 'drawable-night')]) {
    const stalePath = path.join(dir, staleDrawable);
    if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
  }
}

fs.writeFileSync(
  path.join(drawableAnydpiDir, 'ic_launcher_line_light.xml'),
  convertSvgToVectorDrawableXml(lightSvgMarkup, {
    strokeColorOverride: '@color/ic_launcher_line_light_ink',
    widthDp: 48,
    heightDp: 48,
  }),
  'utf8'
);
fs.writeFileSync(
  path.join(drawableAnydpiDir, 'ic_launcher_line_dark.xml'),
  convertSvgToVectorDrawableXml(darkSvgMarkup, {
    strokeColorOverride: '@color/ic_launcher_line_dark_ink',
    widthDp: 48,
    heightDp: 48,
  }),
  'utf8'
);
fs.writeFileSync(
  path.join(drawableAnydpiDir, 'ic_launcher_line_auto.xml'),
  convertSvgToVectorDrawableXml(lightSvgMarkup, {
    strokeColorOverride: '@color/ic_launcher_line_auto_ink',
    widthDp: 48,
    heightDp: 48,
  }),
  'utf8'
);
fs.writeFileSync(
  path.join(drawableNightAnydpiDir, 'ic_launcher_line_auto.xml'),
  convertSvgToVectorDrawableXml(darkSvgMarkup, {
    strokeColorOverride: LINE_ART_LAUNCHER_COLORS.darkInk,
    widthDp: 48,
    heightDp: 48,
  }),
  'utf8'
);

for (const aliasName of [
  'ic_launcher_line_auto',
  'ic_launcher_line_light',
  'ic_launcher_line_dark',
]) {
  for (const anydpiDir of ['mipmap-anydpi-v26', 'mipmap-anydpi-v33']) {
    for (const suffix of ['', '_round']) {
      const staleAdaptiveXml = path.join(resDir, anydpiDir, `${aliasName}${suffix}.xml`);
      if (fs.existsSync(staleAdaptiveXml)) {
        fs.unlinkSync(staleAdaptiveXml);
      }
    }
  }
}

// 7. Restore original full-color raster mipmap PNGs for default icon + remove legacy line-art PNGs
const pwa512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const pwa192 = path.join(rootDir, 'public', 'pwa-192x192.png');

const legacyDensities = [
  { suffix: 'mdpi', legacySrc: pwa192, launcherSize: 48, foregroundSize: 108 },
  { suffix: 'hdpi', legacySrc: pwa192, launcherSize: 72, foregroundSize: 162 },
  { suffix: 'xhdpi', legacySrc: pwa192, launcherSize: 96, foregroundSize: 216 },
  { suffix: 'xxhdpi', legacySrc: pwa512, launcherSize: 144, foregroundSize: 324 },
  { suffix: 'xxxhdpi', legacySrc: pwa512, launcherSize: 192, foregroundSize: 432 },
];

for (const { suffix, legacySrc, launcherSize, foregroundSize } of legacyDensities) {
  const dayDir = path.join(resDir, `mipmap-${suffix}`);
  const nightDir = path.join(resDir, `mipmap-night-${suffix}`);
  fs.mkdirSync(dayDir, { recursive: true });
  fs.mkdirSync(nightDir, { recursive: true });

  // Clean up any stale night override for the default icon
  for (const staleDefaultNight of [
    'ic_launcher.png',
    'ic_launcher_round.png',
    'ic_launcher_foreground.png',
  ]) {
    const stalePath = path.join(nightDir, staleDefaultNight);
    if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
  }

  // Remove obsolete raster line-art PNGs (line-art aliases now resolve pure VectorDrawable XMLs)
  for (const staleLinePng of [
    'ic_launcher_line_light.png',
    'ic_launcher_line_light_round.png',
    'ic_launcher_line_dark.png',
    'ic_launcher_line_dark_round.png',
    'ic_launcher_line_auto.png',
    'ic_launcher_line_auto_round.png',
  ]) {
    for (const dir of [dayDir, nightDir]) {
      const stalePath = path.join(dir, staleLinePng);
      if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
    }
  }

  // Ensure exact full-color fallbacks for default icon across every density
  if (fs.existsSync(legacySrc)) {
    fs.copyFileSync(legacySrc, path.join(dayDir, 'ic_launcher.png'));
  } else {
    fs.writeFileSync(
      path.join(dayDir, 'ic_launcher.png'),
      renderDefaultColorBadgePngBuffer({ size: launcherSize, round: false })
    );
  }
  fs.writeFileSync(
    path.join(dayDir, 'ic_launcher_round.png'),
    renderDefaultColorBadgePngBuffer({ size: launcherSize, round: true })
  );
  fs.writeFileSync(
    path.join(dayDir, 'ic_launcher_foreground.png'),
    renderDefaultColorForegroundPngBuffer({ size: foregroundSize })
  );
}

// 8. Install Today home screen widget XML metadata, layouts, drawables, strings, and Day/Night colors
const widgetFiles = [
  [path.join(resDir, 'xml', 'yapto_today_widget_info.xml'), buildTodayWidgetProviderInfoXml()],
  [path.join(resDir, 'layout', 'widget_today.xml'), buildTodayWidgetLayoutXml()],
  [path.join(resDir, 'layout', 'widget_today_item.xml'), buildTodayWidgetItemLayoutXml()],
  [path.join(resDir, 'values', 'yapto_widget_strings.xml'), buildWidgetStringsXml()],
  [path.join(resDir, 'values', 'yapto_widget_colors.xml'), buildWidgetColorsXml('day')],
  [path.join(resDir, 'values-night', 'yapto_widget_colors.xml'), buildWidgetColorsXml('night')],
  [path.join(resDir, 'drawable', 'widget_today_bg.xml'), buildWidgetShapeDrawableXml(14)],
  [path.join(resDir, 'drawable', 'widget_today_header_bg.xml'), buildWidgetHeaderShapeDrawableXml()],
  [path.join(resDir, 'drawable', 'widget_today_add_bg.xml'), buildWidgetShapeDrawableXml(10)],
  [path.join(resDir, 'drawable', 'ic_widget_yapto_mark.xml'), buildWidgetMarkVectorXml()],
  [path.join(resDir, 'drawable', 'ic_widget_add.xml'), buildWidgetAddVectorXml()],
  [path.join(resDir, 'drawable', 'ic_widget_refresh.xml'), buildWidgetRefreshVectorXml()],
  [path.join(resDir, 'drawable', 'ic_widget_checkbox.xml'), buildWidgetCheckboxVectorXml()],
  [path.join(resDir, 'drawable', 'ic_widget_snooze.xml'), buildWidgetSnoozeVectorXml()],
];
for (const [targetPath, xmlContent] of widgetFiles) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, xmlContent, 'utf8');
}

console.log(
  'Configured Android manifest, Share Sheet target, SAF dependencies, native Quick Add plugin, Today widget, and YAPTO icons.'
);
