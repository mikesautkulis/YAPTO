import fs from 'node:fs';
import path from 'node:path';
import {
  buildAdaptiveForegroundVectorXml,
  buildAdaptiveIconXml,
  buildAdaptiveMonochromeVectorXml,
  buildLauncherColorsXml,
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

// 5. Set Day (Light) & Night (Dark) adaptive launcher background and stroke color tokens
const dayColorsPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(dayColorsPath), { recursive: true });
fs.writeFileSync(dayColorsPath, buildLauncherColorsXml('day'), 'utf8');

const nightColorsPath = path.join(resDir, 'values-night', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(nightColorsPath), { recursive: true });
fs.writeFileSync(nightColorsPath, buildLauncherColorsXml('night'), 'utf8');

// 6. Write crisp adaptive foreground ([ | ]) and Android 13+ 1px-style monochrome layer
const staleTemplateDrawables = [
  path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_background.xml'),
  path.join(resDir, 'drawable-night', 'ic_launcher_foreground.xml'),
];
for (const stalePath of staleTemplateDrawables) {
  if (fs.existsSync(stalePath)) {
    fs.unlinkSync(stalePath);
  }
}

const foregroundVectorPath = path.join(resDir, 'drawable', 'ic_launcher_foreground.xml');
fs.mkdirSync(path.dirname(foregroundVectorPath), { recursive: true });
fs.writeFileSync(foregroundVectorPath, buildAdaptiveForegroundVectorXml(), 'utf8');

const monochromeVectorPath = path.join(resDir, 'drawable', 'ic_launcher_monochrome.xml');
fs.writeFileSync(monochromeVectorPath, buildAdaptiveMonochromeVectorXml(), 'utf8');

const adaptiveXmlV26 = buildAdaptiveIconXml({ includeMonochrome: false });
const adaptiveXmlV33 = buildAdaptiveIconXml({ includeMonochrome: true });
for (const iconXml of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const xmlPathV26 = path.join(resDir, 'mipmap-anydpi-v26', iconXml);
  fs.mkdirSync(path.dirname(xmlPathV26), { recursive: true });
  fs.writeFileSync(xmlPathV26, adaptiveXmlV26, 'utf8');

  const xmlPathV33 = path.join(resDir, 'mipmap-anydpi-v33', iconXml);
  fs.mkdirSync(path.dirname(xmlPathV33), { recursive: true });
  fs.writeFileSync(xmlPathV33, adaptiveXmlV33, 'utf8');
}

// 7. Generate transparent full-height Day & Night mipmap PNG assets for Android < 8.0 / fallbacks
const densities = [
  { suffix: 'mdpi', launcherSize: 48, foregroundSize: 108 },
  { suffix: 'hdpi', launcherSize: 72, foregroundSize: 162 },
  { suffix: 'xhdpi', launcherSize: 96, foregroundSize: 216 },
  { suffix: 'xxhdpi', launcherSize: 144, foregroundSize: 324 },
  { suffix: 'xxxhdpi', launcherSize: 192, foregroundSize: 432 },
];

for (const { suffix, launcherSize, foregroundSize } of densities) {
  for (const mode of ['day', 'night']) {
    const folderPrefix = mode === 'night' ? 'mipmap-night-' : 'mipmap-';
    const targetDir = path.join(resDir, `${folderPrefix}${suffix}`);
    fs.mkdirSync(targetDir, { recursive: true });

    const launcherPng = renderLauncherPngBuffer({
      size: launcherSize,
      mode,
      safeZonePadding: false,
    });
    const foregroundPng = renderLauncherPngBuffer({
      size: foregroundSize,
      mode,
      safeZonePadding: true,
    });

    fs.writeFileSync(path.join(targetDir, 'ic_launcher.png'), launcherPng);
    fs.writeFileSync(path.join(targetDir, 'ic_launcher_round.png'), launcherPng);
    fs.writeFileSync(path.join(targetDir, 'ic_launcher_foreground.png'), foregroundPng);
  }
}

console.log(
  'Configured Android manifest, Share Sheet target, SAF dependencies, native Quick Add plugin, and YAPTO icons.'
);
