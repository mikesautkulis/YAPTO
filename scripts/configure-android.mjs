import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
const resDir = path.join(appMainDir, 'res');

if (!fs.existsSync(manifestPath)) {
  console.error('Android project not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Ensure Android 13+ POST_NOTIFICATIONS permission & OAuth deep-link intent filter
let manifest = fs.readFileSync(manifestPath, 'utf8');
let manifestChanged = false;
const postNotificationsPerm =
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />';
if (!manifest.includes('android.permission.POST_NOTIFICATIONS')) {
  manifest = manifest.replace(
    '<uses-permission android:name="android.permission.INTERNET" />',
    `<uses-permission android:name="android.permission.INTERNET" />\n    ${postNotificationsPerm}`
  );
  manifestChanged = true;
}

if (!manifest.includes('android:scheme="app.yapto.notes"')) {
  const deepLinkFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="app.yapto.notes" android:host="auth" />
            </intent-filter>`;
  manifest = manifest.replace('        </activity>', `${deepLinkFilter}\n        </activity>`);
  manifestChanged = true;
}

if (manifestChanged) {
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

// 2. Set adaptive launcher background to YAPTO dark badge (#121316)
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

// 3. Write crisp adaptive vector foreground matching public/yapto-icon.svg ([ | ])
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

// 4. Replace legacy raster mipmap PNGs with YAPTO PNG assets for Android < 8.0 fallback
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

console.log('Configured Android manifest permissions and YAPTO launcher icons.');
