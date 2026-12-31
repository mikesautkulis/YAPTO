import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  applyQuickTileToManifest,
  buildQuickTileStringsXml,
  QUICK_TILE_ICON_RESOURCE,
  QUICK_TILE_LABEL_RESOURCE,
  QUICK_TILE_SERVICE_NAME,
  removeTodayWidgetFromManifest,
  STALE_WIDGET_JAVA_FILES,
  STALE_WIDGET_RESOURCE_PATHS,
} from '../../scripts/androidQuickTileResources.mjs';

const SAMPLE_MANIFEST_WITH_WIDGET = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="YAPTO">
        <receiver
            android:name="app.yapto.notes.TodayWidgetProvider"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
        </receiver>
        <service
            android:name="app.yapto.notes.TodayWidgetService"
            android:permission="android.permission.BIND_REMOTEVIEWS"
            android:exported="false" />
    </application>
</manifest>
`;

describe('androidQuickTileResources', () => {
  it('registers QuickAddTileService with BIND_QUICK_SETTINGS_TILE and QS_TILE action', () => {
    const baseManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest>
    <application>
    </application>
</manifest>
`;
    const result = applyQuickTileToManifest(baseManifest);
    assert.ok(result.includes(`android:name="${QUICK_TILE_SERVICE_NAME}"`));
    assert.ok(result.includes(`android:icon="${QUICK_TILE_ICON_RESOURCE}"`));
    assert.ok(result.includes(`android:label="${QUICK_TILE_LABEL_RESOURCE}"`));
    assert.ok(result.includes('android:permission="android.permission.BIND_QUICK_SETTINGS_TILE"'));
    assert.ok(result.includes('android.service.quicksettings.action.QS_TILE'));
    assert.ok(result.includes('android:exported="true"'));
  });

  it('is idempotent when applied multiple times', () => {
    const once = applyQuickTileToManifest(SAMPLE_MANIFEST_WITH_WIDGET);
    const twice = applyQuickTileToManifest(once);
    assert.equal(twice, once);
    assert.equal(once.split(QUICK_TILE_SERVICE_NAME).length - 1, 1);
  });

  it('strips legacy TodayWidgetProvider and TodayWidgetService entries', () => {
    const cleaned = removeTodayWidgetFromManifest(SAMPLE_MANIFEST_WITH_WIDGET);
    assert.ok(!cleaned.includes('TodayWidgetProvider'));
    assert.ok(!cleaned.includes('TodayWidgetService'));
    assert.ok(cleaned.includes('</application>'));
  });

  it('builds valid quick tile strings XML and stale widget cleanup lists', () => {
    const xml = buildQuickTileStringsXml();
    assert.ok(xml.includes('name="yapto_quick_tile_label"'));
    assert.ok(xml.includes('Quick Add'));
    assert.ok(STALE_WIDGET_JAVA_FILES.includes('TodayWidgetProvider.java'));
    assert.ok(STALE_WIDGET_RESOURCE_PATHS.length >= 10);
  });
});

describe('Android Quick Settings Tile native source contracts', () => {
  const rootDir = process.cwd();
  const tileJavaPath = path.join(
    rootDir,
    'android-overlay',
    'java',
    'app',
    'yapto',
    'notes',
    'QuickAddTileService.java'
  );
  const pluginJavaPath = path.join(
    rootDir,
    'android-overlay',
    'java',
    'app',
    'yapto',
    'notes',
    'YaptoNativePlugin.java'
  );
  const storeJavaPath = path.join(
    rootDir,
    'android-overlay',
    'java',
    'app',
    'yapto',
    'notes',
    'QuickAddStore.java'
  );

  it('QuickAddTileService unlocks before opening compact quick capture with API 34 PendingIntent support', () => {
    const source = fs.readFileSync(tileJavaPath, 'utf8');
    assert.ok(source.includes('extends TileService'));
    assert.ok(source.includes('unlockAndRun'));
    assert.ok(source.includes('QuickAddNotificationHelper.EXTRA_OPEN_QUICK_CAPTURE'));
    assert.ok(source.includes('UPSIDE_DOWN_CAKE'));
    assert.ok(source.includes('PendingIntent.getActivity'));
    assert.ok(source.includes('startActivityAndCollapse(pendingIntent)'));
    assert.ok(source.includes('ic_stat_yapto'));
    assert.ok(source.includes('Tile.STATE_INACTIVE'));
  });

  it('YaptoNativePlugin exposes Quick Tile APIs and removes all Today widget symbols', () => {
    const pluginSource = fs.readFileSync(pluginJavaPath, 'utf8');
    assert.ok(pluginSource.includes('public void isQuickTileSupported('));
    assert.ok(pluginSource.includes('public void requestAddQuickTile('));
    assert.ok(pluginSource.includes('StatusBarManager'));
    assert.ok(pluginSource.includes('requestAddTileService'));
    assert.ok(pluginSource.includes('QuickAddTileService.class'));
    assert.ok(!pluginSource.includes('TodayWidget'));
    assert.ok(!pluginSource.includes('EXTRA_WIDGET_OPEN_ITEM'));
    assert.ok(!pluginSource.includes('widgetItemOpen'));
  });

  it('QuickAddStore removes legacy widget open item preference keys', () => {
    const storeSource = fs.readFileSync(storeJavaPath, 'utf8');
    assert.ok(!storeSource.includes('KEY_PENDING_WIDGET_OPEN_ITEM'));
    assert.ok(!storeSource.includes('WidgetOpenItem'));
  });
});
