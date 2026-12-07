import fs from 'node:fs';
import path from 'node:path';
import {
  applyLauncherAliasesToManifest,
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildAdaptiveMonochromeVectorXml,
  buildLauncherColorsXml,
  buildLineArtVectorXml,
  buildStatusNotificationIconXml,
  renderLauncherPngBuffer,
} from './androidIconResources.mjs';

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
            </intent-filter>`;
  manifest = manifest.replace('        </activity>', `${shareFilter}\n        </activity>`);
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
  path.join(resDir, 'drawable', 'ic_launcher_background.xml'),
  path.join(resDir, 'drawable-night', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_monochrome.xml'),
  path.join(resDir, 'mipmap-anydpi-v33', 'ic_launcher.xml'),
  path.join(resDir, 'mipmap-anydpi-v33', 'ic_launcher_round.xml'),
];
for (const stalePath of staleTemplateDrawables) {
  if (fs.existsSync(stalePath)) {
    fs.unlinkSync(stalePath);
  }
}

const foregroundVectorPath = path.join(resDir, 'drawable', 'ic_launcher_foreground.xml');
fs.mkdirSync(path.dirname(foregroundVectorPath), { recursive: true });
fs.writeFileSync(foregroundVectorPath, buildAdaptiveForegroundVectorXml(), 'utf8');

// Original default adaptive icon (no monochrome/night override)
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

// Optional line-art icons (same original square proportion, transparent background + v33 monochrome)
const lineMonochromePath = path.join(resDir, 'drawable', 'ic_launcher_line_monochrome.xml');
fs.writeFileSync(lineMonochromePath, buildAdaptiveMonochromeVectorXml(), 'utf8');

const lineVariants = [
  {
    name: 'ic_launcher_line_auto',
    drawableName: 'ic_launcher_line_auto_foreground',
    strokeColor: '@color/ic_launcher_line_auto_ink',
  },
  {
    name: 'ic_launcher_line_light',
    drawableName: 'ic_launcher_line_light_foreground',
    strokeColor: '@color/ic_launcher_line_light_ink',
  },
  {
    name: 'ic_launcher_line_dark',
    drawableName: 'ic_launcher_line_dark_foreground',
    strokeColor: '@color/ic_launcher_line_dark_ink',
  },
];

for (const variant of lineVariants) {
  fs.writeFileSync(
    path.join(resDir, 'drawable', `${variant.drawableName}.xml`),
    buildLineArtVectorXml(variant.strokeColor),
    'utf8'
  );

  const variantV26 = buildAdaptiveIconXml({
    background: '@color/ic_launcher_line_background',
    foreground: `@drawable/${variant.drawableName}`,
    includeMonochrome: false,
  });
  const variantV33 = buildAdaptiveIconXml({
    background: '@color/ic_launcher_line_background',
    foreground: `@drawable/${variant.drawableName}`,
    includeMonochrome: true,
    monochrome: '@drawable/ic_launcher_line_monochrome',
  });

  for (const suffix of ['', '_round']) {
    const fileName = `${variant.name}${suffix}.xml`;
    const xmlPathV26 = path.join(resDir, 'mipmap-anydpi-v26', fileName);
    fs.mkdirSync(path.dirname(xmlPathV26), { recursive: true });
    fs.writeFileSync(xmlPathV26, variantV26, 'utf8');

    const xmlPathV33 = path.join(resDir, 'mipmap-anydpi-v33', fileName);
    fs.mkdirSync(path.dirname(xmlPathV33), { recursive: true });
    fs.writeFileSync(xmlPathV33, variantV33, 'utf8');
  }
}

// 7. Restore original raster mipmap PNGs for default icon + generate transparent line-art PNG fallbacks
const pwa512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const pwa192 = path.join(rootDir, 'public', 'pwa-192x192.png');
const pwaMaskable = path.join(rootDir, 'public', 'pwa-maskable-512x512.png');

const legacyDensities = [
  { suffix: 'mdpi', legacySrc: pwa192, launcherSize: 48 },
  { suffix: 'hdpi', legacySrc: pwa192, launcherSize: 72 },
  { suffix: 'xhdpi', legacySrc: pwa192, launcherSize: 96 },
  { suffix: 'xxhdpi', legacySrc: pwa512, launcherSize: 144 },
  { suffix: 'xxxhdpi', legacySrc: pwa512, launcherSize: 192 },
];

for (const { suffix, legacySrc, launcherSize } of legacyDensities) {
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

  // Restore original PNGs for the default launcher icon
  if (fs.existsSync(pwa512) && fs.existsSync(pwa192) && fs.existsSync(legacySrc)) {
    fs.copyFileSync(legacySrc, path.join(dayDir, 'ic_launcher.png'));
    fs.copyFileSync(legacySrc, path.join(dayDir, 'ic_launcher_round.png'));
    if (fs.existsSync(pwaMaskable)) {
      fs.copyFileSync(pwaMaskable, path.join(dayDir, 'ic_launcher_foreground.png'));
    }
  }

  // Generate transparent original-proportion PNGs for optional line-art aliases
  const lightLinePng = renderLauncherPngBuffer({
    size: launcherSize,
    mode: 'day',
    safeZonePadding: true,
  });
  const darkLinePng = renderLauncherPngBuffer({
    size: launcherSize,
    mode: 'night',
    safeZonePadding: true,
  });

  for (const targetFile of ['ic_launcher_line_light.png', 'ic_launcher_line_light_round.png']) {
    fs.writeFileSync(path.join(dayDir, targetFile), lightLinePng);
  }
  for (const targetFile of ['ic_launcher_line_dark.png', 'ic_launcher_line_dark_round.png']) {
    fs.writeFileSync(path.join(dayDir, targetFile), darkLinePng);
  }
  for (const targetFile of ['ic_launcher_line_auto.png', 'ic_launcher_line_auto_round.png']) {
    fs.writeFileSync(path.join(dayDir, targetFile), lightLinePng);
    fs.writeFileSync(path.join(nightDir, targetFile), darkLinePng);
  }
}

console.log(
  'Configured Android manifest, Share Sheet target, SAF dependencies, native Quick Add plugin, and YAPTO icons.'
);
