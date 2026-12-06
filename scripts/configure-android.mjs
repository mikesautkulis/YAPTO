import fs from 'node:fs';
import path from 'node:path';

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
fs.writeFileSync(
  statusIconPath,
  `<?xml version="1.0" encoding="utf-8"?>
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
`,
  'utf8'
);

// 5. Set adaptive launcher background to YAPTO dark badge (#121316)
const bgColorPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(bgColorPath), { recursive: true });
fs.writeFileSync(
  bgColorPath,
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#121316</color>
</resources>
`,
  'utf8'
);

// 6. Write crisp adaptive vector foreground matching public/yapto-icon.svg ([ | ])
const staleTemplateDrawables = [
  path.join(resDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  path.join(resDir, 'drawable', 'ic_launcher_background.xml'),
];
for (const stalePath of staleTemplateDrawables) {
  if (fs.existsSync(stalePath)) {
    fs.unlinkSync(stalePath);
  }
}
const foregroundVectorPath = path.join(resDir, 'drawable', 'ic_launcher_foreground.xml');
fs.mkdirSync(path.dirname(foregroundVectorPath), { recursive: true });
fs.writeFileSync(
  foregroundVectorPath,
  `<?xml version="1.0" encoding="utf-8"?>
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
            android:strokeColor="#e2e8f0"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M14.75,6.75H17.25V17.25H14.75"
            android:strokeColor="#e2e8f0"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M12,7L12,17"
            android:strokeColor="#38bdf8"
            android:strokeWidth="2.35"
            android:strokeLineCap="round" />
    </group>
</vector>
`,
  'utf8'
);

const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
for (const iconXml of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const xmlPath = path.join(resDir, 'mipmap-anydpi-v26', iconXml);
  fs.mkdirSync(path.dirname(xmlPath), { recursive: true });
  fs.writeFileSync(xmlPath, adaptiveXml, 'utf8');
}

// 7. Replace legacy raster mipmap PNGs with YAPTO PNG assets for Android < 8.0 fallback
const pwa512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const pwa192 = path.join(rootDir, 'public', 'pwa-192x192.png');
const pwaMaskable = path.join(rootDir, 'public', 'pwa-maskable-512x512.png');

if (fs.existsSync(pwa512) && fs.existsSync(pwa192)) {
  const densities = [
    { dir: 'mipmap-mdpi', src: pwa192 },
    { dir: 'mipmap-hdpi', src: pwa192 },
    { dir: 'mipmap-xhdpi', src: pwa192 },
    { dir: 'mipmap-xxhdpi', src: pwa512 },
    { dir: 'mipmap-xxxhdpi', src: pwa512 },
  ];
  for (const { dir, src } of densities) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(src, path.join(targetDir, 'ic_launcher_round.png'));
    if (fs.existsSync(pwaMaskable)) {
      fs.copyFileSync(pwaMaskable, path.join(targetDir, 'ic_launcher_foreground.png'));
    }
  }
}

console.log(
  'Configured Android manifest, Share Sheet target, SAF dependencies, native Quick Add plugin, and YAPTO icons.'
);
