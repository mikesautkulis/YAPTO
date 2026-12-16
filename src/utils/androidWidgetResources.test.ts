import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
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
  buildWidgetStringsXml,
} from '../../scripts/androidWidgetResources.mjs';

test('applyTodayWidgetToManifest registers TodayWidgetProvider and TodayWidgetService idempotently', () => {
  const sampleManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application>
        <activity android:name=".MainActivity" android:exported="true" />
    </application>
</manifest>`;

  const first = applyTodayWidgetToManifest(sampleManifest);
  assert.match(first, /android:name="app\.yapto\.notes\.TodayWidgetProvider"/);
  assert.match(first, /android:name="android\.appwidget\.action\.APPWIDGET_UPDATE"/);
  assert.match(first, /android:name="app\.yapto\.notes\.ACTION_WIDGET_ITEM_CLICK"/);
  assert.match(first, /android:name="app\.yapto\.notes\.ACTION_WIDGET_REFRESH"/);
  assert.match(first, /android:resource="@xml\/yapto_today_widget_info"/);
  assert.match(first, /android:name="app\.yapto\.notes\.TodayWidgetService"/);
  assert.match(first, /android:permission="android\.permission\.BIND_REMOTEVIEWS"/);

  const second = applyTodayWidgetToManifest(first);
  assert.equal(second, first);
});

test('widget XML layouts, metadata, and colors provide RemoteViews-compatible touch targets and Day/Night tokens', () => {
  const infoXml = buildTodayWidgetProviderInfoXml();
  assert.match(infoXml, /<appwidget-provider/);
  assert.match(infoXml, /android:initialLayout="@layout\/widget_today"/);
  assert.match(infoXml, /android:resizeMode="horizontal\|vertical"/);

  const layoutXml = buildTodayWidgetLayoutXml();
  assert.match(layoutXml, /android:id="@\+id\/widget_list_view"/);
  assert.match(layoutXml, /android:id="@\+id\/widget_empty_view"/);
  assert.match(layoutXml, /android:id="@\+id\/widget_btn_add"/);
  assert.match(layoutXml, /android:id="@\+id\/widget_btn_refresh"/);
  assert.match(layoutXml, /android:layout_width="44dp"/);
  assert.match(layoutXml, /android:layout_height="44dp"/);
  assert.doesNotMatch(layoutXml, /RecyclerView|ConstraintLayout/);

  const itemXml = buildTodayWidgetItemLayoutXml();
  assert.match(itemXml, /android:id="@\+id\/widget_item_checkbox"/);
  assert.match(itemXml, /android:id="@\+id\/widget_item_body"/);
  assert.match(itemXml, /android:minHeight="48dp"/);

  const stringsXml = buildWidgetStringsXml();
  assert.match(stringsXml, /name="yapto_today_widget_label"/);
  assert.match(stringsXml, /name="yapto_today_widget_description"/);

  const dayColors = buildWidgetColorsXml('day');
  const nightColors = buildWidgetColorsXml('night');
  assert.match(dayColors, /yapto_widget_canvas">#eff1f5/);
  assert.match(nightColors, /yapto_widget_canvas">#1e1e2e/);

  assert.match(buildWidgetShapeDrawableXml(14), /android:radius="14dp"/);
  assert.match(buildWidgetHeaderShapeDrawableXml(), /android:topLeftRadius="14dp"/);
  assert.match(buildWidgetMarkVectorXml(), /<vector/);
  assert.match(buildWidgetAddVectorXml(), /<vector/);
  assert.match(buildWidgetRefreshVectorXml(), /<vector/);
  assert.match(buildWidgetCheckboxVectorXml(), /<vector/);
});

test('Android overlay Java widget classes exist and maintain compatible signatures and intents', () => {
  const overlayDir = path.join(process.cwd(), 'android-overlay', 'java', 'app', 'yapto', 'notes');
  const providerJava = fs.readFileSync(path.join(overlayDir, 'TodayWidgetProvider.java'), 'utf8');
  const serviceJava = fs.readFileSync(path.join(overlayDir, 'TodayWidgetService.java'), 'utf8');
  const storeJava = fs.readFileSync(path.join(overlayDir, 'TodayWidgetStore.java'), 'utf8');
  const pluginJava = fs.readFileSync(path.join(overlayDir, 'YaptoNativePlugin.java'), 'utf8');
  const apkWorkflow = fs.readFileSync(
    path.join(process.cwd(), '.github', 'workflows', 'android-apk.yml'),
    'utf8'
  );

  assert.match(providerJava, /FLAG_MUTABLE/);
  assert.match(providerJava, /FLAG_IMMUTABLE/);
  assert.match(providerJava, /EXTRA_OPEN_QUICK_CAPTURE/);
  assert.match(providerJava, /EXTRA_SHORTCUT_ACTION/);
  assert.match(providerJava, /BROADCAST_QUEUE_UPDATED/);
  assert.match(providerJava, /EXTRA_ITEM_REMINDER_KEY/);
  assert.match(providerJava, /EXTRA_ITEM_SNOOZE_MINUTES/);
  assert.match(providerJava, /enqueueToggleAndRemoveFromSnapshot/);
  assert.match(providerJava, /enqueueSnoozeAndRemoveFromSnapshot/);

  assert.match(serviceJava, /import android\.view\.View;/);
  assert.match(serviceJava, /setOnClickFillInIntent/);
  assert.match(serviceJava, /EXTRA_ITEM_REMINDER_KEY/);
  assert.match(serviceJava, /EXTRA_ITEM_SNOOZE_MINUTES/);
  assert.match(serviceJava, /widget_item_snooze/);
  assert.match(serviceJava, /"snooze"/);
  assert.match(serviceJava, /"open_item"/);

  assert.match(
    storeJava,
    /enqueueToggleAndRemoveFromSnapshot\(\s*Context\s+context,\s*String\s+source,\s*int\s+lineNumber,\s*int\s+lineIndex,\s*String\s+rawLine,\s*String\s+title,\s*String\s+reminderKey\s*\)/
  );
  assert.match(
    storeJava,
    /enqueueSnoozeAndRemoveFromSnapshot\(\s*Context\s+context,\s*int\s+lineNumber,\s*int\s+lineIndex,\s*String\s+rawLine,\s*String\s+title,\s*String\s+reminderKey,\s*int\s+snoozeMinutes\s*\)/
  );
  assert.match(storeJava, /"reminder"/);

  assert.match(pluginJava, /syncTodayWidgetSnapshot/);
  assert.match(pluginJava, /drainPendingWidgetActions/);
  assert.match(pluginJava, /isPinWidgetSupported/);
  assert.match(pluginJava, /requestPinTodayWidget/);

  assert.match(apkWorkflow, /java-version:\s*'?21'?/);
  assert.match(apkWorkflow, /platforms;android-36/);
  assert.match(apkWorkflow, /build-tools;36\.0\.0/);
});
