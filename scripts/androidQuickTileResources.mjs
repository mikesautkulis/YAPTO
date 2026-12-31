export const QUICK_TILE_SERVICE_NAME = 'app.yapto.notes.QuickAddTileService';
export const QUICK_TILE_LABEL_RESOURCE = '@string/yapto_quick_tile_label';
export const QUICK_TILE_ICON_RESOURCE = '@drawable/ic_stat_yapto';

export const STALE_WIDGET_JAVA_FILES = [
  'TodayWidgetProvider.java',
  'TodayWidgetService.java',
  'TodayWidgetStore.java',
];

export const STALE_WIDGET_RESOURCE_PATHS = [
  ['xml', 'yapto_today_widget_info.xml'],
  ['layout', 'widget_today.xml'],
  ['layout', 'widget_today_item.xml'],
  ['values', 'yapto_widget_strings.xml'],
  ['values', 'yapto_widget_colors.xml'],
  ['values-night', 'yapto_widget_colors.xml'],
  ['drawable', 'widget_today_bg.xml'],
  ['drawable', 'widget_today_header_bg.xml'],
  ['drawable', 'widget_today_add_bg.xml'],
  ['drawable', 'ic_widget_yapto_mark.xml'],
  ['drawable', 'ic_widget_add.xml'],
  ['drawable', 'ic_widget_refresh.xml'],
  ['drawable', 'ic_widget_checkbox.xml'],
  ['drawable', 'ic_widget_snooze.xml'],
];

export function buildQuickTileStringsXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="yapto_quick_tile_label">Quick Add</string>
</resources>
`;
}

export function buildQuickTileServiceManifestBlock() {
  return `        <service
            android:name="${QUICK_TILE_SERVICE_NAME}"
            android:exported="true"
            android:icon="${QUICK_TILE_ICON_RESOURCE}"
            android:label="${QUICK_TILE_LABEL_RESOURCE}"
            android:permission="android.permission.BIND_QUICK_SETTINGS_TILE">
            <intent-filter>
                <action android:name="android.service.quicksettings.action.QS_TILE" />
            </intent-filter>
        </service>`;
}

export function removeTodayWidgetFromManifest(manifestXml) {
  let next = manifestXml;
  next = next.replace(
    /\s*<receiver[\s\S]*?android:name="app\.yapto\.notes\.TodayWidgetProvider"[\s\S]*?<\/receiver>/g,
    ''
  );
  next = next.replace(
    /\s*<service[\s\S]*?android:name="app\.yapto\.notes\.TodayWidgetService"[\s\S]*?(?:\/>|<\/service>)/g,
    ''
  );
  return next;
}

export function applyQuickTileToManifest(manifestXml) {
  const cleaned = removeTodayWidgetFromManifest(manifestXml);
  if (cleaned.includes(QUICK_TILE_SERVICE_NAME)) {
    return cleaned;
  }
  const block = buildQuickTileServiceManifestBlock();
  if (!cleaned.includes('    </application>')) {
    return cleaned;
  }
  return cleaned.replace('    </application>', `${block}\n    </application>`);
}
