export const ANDROID_LAUNCHER_PALETTES = {
  day: {
    background: '#f8fafc',
    bracket: '#18181b',
    cursor: '#0284c7',
  },
  night: {
    background: '#121316',
    bracket: '#e2e8f0',
    cursor: '#38bdf8',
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

export function buildAdaptiveForegroundVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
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
            android:strokeColor="@color/ic_launcher_bracket_color"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M14.75,6.75H17.25V17.25H14.75"
            android:strokeColor="@color/ic_launcher_bracket_color"
            android:strokeWidth="2.1"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M12,7L12,17"
            android:strokeColor="@color/ic_launcher_cursor_color"
            android:strokeWidth="2.35"
            android:strokeLineCap="round" />
    </group>
</vector>
`;
}

/**
 * Uniform crisp 1px-proportion line-art [ | ] mark for Android 13+ monochrome / themed launchers.
 */
export function buildAdaptiveMonochromeVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="18"
        android:translateY="18"
        android:scaleX="3"
        android:scaleY="3">
        <path
            android:pathData="M9.25,6.75H6.75V17.25H9.25"
            android:strokeColor="#FFFFFF"
            android:strokeWidth="1.15"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M14.75,6.75H17.25V17.25H14.75"
            android:strokeColor="#FFFFFF"
            android:strokeWidth="1.15"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />
        <path
            android:pathData="M12,6.75L12,17.25"
            android:strokeColor="#FFFFFF"
            android:strokeWidth="1.15"
            android:strokeLineCap="round" />
    </group>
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
