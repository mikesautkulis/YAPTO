export const WIDGET_DEFAULT_COLORS = {
  day: {
    canvas: '#eff1f5',
    surface: '#e3e6ed',
    surfaceContainer: '#d5d9e3',
    textPrimary: '#363950',
    textSecondary: '#4d5169',
    accent: '#7c2ae8',
    accentForeground: '#ffffff',
    border: '#a2a7b8',
  },
  night: {
    canvas: '#1e1e2e',
    surface: '#13131e',
    surfaceContainer: '#26273a',
    textPrimary: '#cdd6f4',
    textSecondary: '#a6adc8',
    accent: '#cba6f7',
    accentForeground: '#11111b',
    border: '#4d5066',
  },
};

export function buildWidgetStringsXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="yapto_today_widget_label">YAPTO Today</string>
    <string name="yapto_today_widget_description">Active Today tasks, Daily Note checklist, and 1-tap Quick Capture.</string>
</resources>
`;
}

export function buildWidgetColorsXml(mode = 'day') {
  const palette = mode === 'night' ? WIDGET_DEFAULT_COLORS.night : WIDGET_DEFAULT_COLORS.day;
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="yapto_widget_canvas">${palette.canvas}</color>
    <color name="yapto_widget_surface">${palette.surface}</color>
    <color name="yapto_widget_surface_container">${palette.surfaceContainer}</color>
    <color name="yapto_widget_text_primary">${palette.textPrimary}</color>
    <color name="yapto_widget_text_secondary">${palette.textSecondary}</color>
    <color name="yapto_widget_accent">${palette.accent}</color>
    <color name="yapto_widget_accent_fg">${palette.accentForeground}</color>
    <color name="yapto_widget_border">${palette.border}</color>
</resources>
`;
}

export function buildTodayWidgetProviderInfoXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/yapto_today_widget_description"
    android:initialLayout="@layout/widget_today"
    android:minWidth="250dp"
    android:minHeight="180dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="3"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:widgetCategory="home_screen" />
`;
}

export function buildWidgetShapeDrawableXml(cornerRadiusDp = 14) {
  return `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <corners android:radius="${cornerRadiusDp}dp" />
    <solid android:color="#FFFFFFFF" />
</shape>
`;
}

export function buildWidgetHeaderShapeDrawableXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android"
    android:shape="rectangle">
    <corners
        android:topLeftRadius="14dp"
        android:topRightRadius="14dp"
        android:bottomLeftRadius="0dp"
        android:bottomRightRadius="0dp" />
    <solid android:color="#FFFFFFFF" />
</shape>
`;
}

export function buildWidgetMarkVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="20dp"
    android:height="20dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M9.25,6.75H6.75V17.25H9.25"
        android:strokeWidth="1.9"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:fillColor="#00000000"
        android:pathData="M14.75,6.75H17.25V17.25H14.75"
        android:strokeWidth="1.9"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:fillColor="#00000000"
        android:pathData="M12,7L12,17"
        android:strokeWidth="2.1"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round" />
</vector>
`;
}

export function buildWidgetAddVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="18dp"
    android:height="18dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M12,5V19"
        android:strokeWidth="2.4"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round" />
    <path
        android:fillColor="#00000000"
        android:pathData="M5,12H19"
        android:strokeWidth="2.4"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round" />
</vector>
`;
}

export function buildWidgetRefreshVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="18dp"
    android:height="18dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M21,12A9,9 0 0,0 5.64,5.64L3,8M3,3V8H8"
        android:strokeWidth="2"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:fillColor="#00000000"
        android:pathData="M3,12A9,9 0 0,0 18.36,18.36L21,16M21,21V16H16"
        android:strokeWidth="2"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
</vector>
`;
}

export function buildWidgetCheckboxVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="20dp"
    android:height="20dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M5,3H19A2,2 0 0,1 21,5V19A2,2 0 0,1 19,21H5A2,2 0 0,1 3,19V5A2,2 0 0,1 5,3Z"
        android:strokeWidth="1.9"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineJoin="round" />
</vector>
`;
}

export function buildWidgetSnoozeVectorXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="18dp"
    android:height="18dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#00000000"
        android:pathData="M12,6V12L15.5,14"
        android:strokeWidth="2"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round"
        android:strokeLineJoin="round" />
    <path
        android:fillColor="#00000000"
        android:pathData="M12,21A8,8 0 1,0 12,5A8,8 0 0,0 12,21Z"
        android:strokeWidth="1.9"
        android:strokeColor="#FFFFFFFF" />
    <path
        android:fillColor="#00000000"
        android:pathData="M5,3L2,6M19,3L22,6"
        android:strokeWidth="1.9"
        android:strokeColor="#FFFFFFFF"
        android:strokeLineCap="round" />
</vector>
`;
}

export function buildTodayWidgetLayoutXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <ImageView
        android:id="@+id/widget_bg_fill"
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:contentDescription="@null"
        android:scaleType="fitXY"
        android:src="@drawable/widget_today_bg"
        android:tint="@color/yapto_widget_canvas" />

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:orientation="vertical">

        <RelativeLayout
            android:id="@+id/widget_header_container"
            android:layout_width="match_parent"
            android:layout_height="52dp">

            <ImageView
                android:id="@+id/widget_header_bg"
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:contentDescription="@null"
                android:scaleType="fitXY"
                android:src="@drawable/widget_today_header_bg"
                android:tint="@color/yapto_widget_surface" />

            <LinearLayout
                android:id="@+id/widget_header_open_today"
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:layout_toStartOf="@+id/widget_btn_refresh"
                android:clickable="true"
                android:focusable="true"
                android:gravity="center_vertical"
                android:orientation="horizontal"
                android:paddingStart="12dp"
                android:paddingEnd="8dp">

                <ImageView
                    android:id="@+id/widget_header_logo"
                    android:layout_width="20dp"
                    android:layout_height="20dp"
                    android:contentDescription="@string/yapto_today_widget_label"
                    android:src="@drawable/ic_widget_yapto_mark"
                    android:tint="@color/yapto_widget_accent" />

                <LinearLayout
                    android:layout_width="0dp"
                    android:layout_height="wrap_content"
                    android:layout_marginStart="8dp"
                    android:layout_weight="1"
                    android:orientation="vertical">

                    <TextView
                        android:id="@+id/widget_header_title"
                        android:layout_width="wrap_content"
                        android:layout_height="wrap_content"
                        android:ellipsize="end"
                        android:maxLines="1"
                        android:text="Today"
                        android:textColor="@color/yapto_widget_text_primary"
                        android:textSize="14sp"
                        android:textStyle="bold" />

                    <TextView
                        android:id="@+id/widget_header_subtitle"
                        android:layout_width="wrap_content"
                        android:layout_height="wrap_content"
                        android:ellipsize="end"
                        android:maxLines="1"
                        android:text="0 open"
                        android:textColor="@color/yapto_widget_text_secondary"
                        android:textSize="11sp" />
                </LinearLayout>
            </LinearLayout>

            <FrameLayout
                android:id="@+id/widget_btn_refresh"
                android:layout_width="44dp"
                android:layout_height="44dp"
                android:layout_centerVertical="true"
                android:layout_toStartOf="@+id/widget_btn_add"
                android:clickable="true"
                android:contentDescription="Refresh Today widget"
                android:focusable="true">

                <ImageView
                    android:id="@+id/widget_btn_refresh_icon"
                    android:layout_width="18dp"
                    android:layout_height="18dp"
                    android:layout_gravity="center"
                    android:contentDescription="@null"
                    android:src="@drawable/ic_widget_refresh"
                    android:tint="@color/yapto_widget_text_secondary" />
            </FrameLayout>

            <FrameLayout
                android:id="@+id/widget_btn_add"
                android:layout_width="44dp"
                android:layout_height="44dp"
                android:layout_alignParentEnd="true"
                android:layout_centerVertical="true"
                android:layout_marginEnd="6dp"
                android:clickable="true"
                android:contentDescription="Quick Capture"
                android:focusable="true">

                <ImageView
                    android:id="@+id/widget_btn_add_bg"
                    android:layout_width="32dp"
                    android:layout_height="32dp"
                    android:layout_gravity="center"
                    android:contentDescription="@null"
                    android:scaleType="fitXY"
                    android:src="@drawable/widget_today_add_bg"
                    android:tint="@color/yapto_widget_accent" />

                <ImageView
                    android:id="@+id/widget_btn_add_icon"
                    android:layout_width="18dp"
                    android:layout_height="18dp"
                    android:layout_gravity="center"
                    android:contentDescription="@null"
                    android:src="@drawable/ic_widget_add"
                    android:tint="@color/yapto_widget_accent_fg" />
            </FrameLayout>
        </RelativeLayout>

        <View
            android:id="@+id/widget_header_divider"
            android:layout_width="match_parent"
            android:layout_height="1dp"
            android:background="@color/yapto_widget_border" />

        <FrameLayout
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1">

            <ListView
                android:id="@+id/widget_list_view"
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:clipToPadding="false"
                android:divider="@null"
                android:dividerHeight="0dp"
                android:paddingTop="2dp"
                android:paddingBottom="6dp"
                android:scrollbars="none" />

            <LinearLayout
                android:id="@+id/widget_empty_view"
                android:layout_width="match_parent"
                android:layout_height="match_parent"
                android:clickable="true"
                android:focusable="true"
                android:gravity="center"
                android:orientation="vertical"
                android:padding="18dp"
                android:visibility="gone">

                <TextView
                    android:id="@+id/widget_empty_title"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="Clear for Today"
                    android:textColor="@color/yapto_widget_text_primary"
                    android:textSize="13sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/widget_empty_subtitle"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="4dp"
                    android:gravity="center"
                    android:text="Open YAPTO or tap + to capture a task or note."
                    android:textColor="@color/yapto_widget_text_secondary"
                    android:textSize="11sp" />
            </LinearLayout>
        </FrameLayout>
    </LinearLayout>
</FrameLayout>
`;
}

export function buildTodayWidgetItemLayoutXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_item_root"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:minHeight="48dp"
    android:orientation="vertical">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:gravity="center_vertical"
        android:minHeight="47dp"
        android:orientation="horizontal"
        android:paddingStart="4dp"
        android:paddingEnd="12dp">

        <FrameLayout
            android:id="@+id/widget_item_checkbox"
            android:layout_width="44dp"
            android:layout_height="44dp"
            android:clickable="true"
            android:contentDescription="Complete item"
            android:focusable="true">

            <ImageView
                android:id="@+id/widget_item_checkbox_icon"
                android:layout_width="19dp"
                android:layout_height="19dp"
                android:layout_gravity="center"
                android:contentDescription="@null"
                android:src="@drawable/ic_widget_checkbox"
                android:tint="@color/yapto_widget_accent" />
        </FrameLayout>

        <LinearLayout
            android:id="@+id/widget_item_body"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:clickable="true"
            android:focusable="true"
            android:orientation="vertical"
            android:paddingTop="6dp"
            android:paddingBottom="6dp">

            <TextView
                android:id="@+id/widget_item_title"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="Task title"
                android:textColor="@color/yapto_widget_text_primary"
                android:textSize="13sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_item_meta"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="1dp"
                android:ellipsize="end"
                android:maxLines="1"
                android:text="Due today"
                android:textColor="@color/yapto_widget_text_secondary"
                android:textSize="11sp" />
        </LinearLayout>

        <FrameLayout
            android:id="@+id/widget_item_snooze"
            android:layout_width="44dp"
            android:layout_height="44dp"
            android:clickable="true"
            android:contentDescription="Snooze reminder"
            android:focusable="true"
            android:visibility="gone">

            <ImageView
                android:id="@+id/widget_item_snooze_icon"
                android:layout_width="18dp"
                android:layout_height="18dp"
                android:layout_gravity="center"
                android:contentDescription="@null"
                android:src="@drawable/ic_widget_snooze"
                android:tint="@color/yapto_widget_text_secondary" />
        </FrameLayout>
    </LinearLayout>

    <View
        android:id="@+id/widget_item_divider"
        android:layout_width="match_parent"
        android:layout_height="1dp"
        android:layout_marginStart="44dp"
        android:layout_marginEnd="12dp"
        android:background="@color/yapto_widget_border" />
</LinearLayout>
`;
}

export function applyTodayWidgetToManifest(manifest) {
  if (!manifest || typeof manifest !== 'string') return manifest;
  let next = manifest;

  if (!next.includes('app.yapto.notes.TodayWidgetProvider')) {
    const providerXml = `        <receiver
            android:name="app.yapto.notes.TodayWidgetProvider"
            android:exported="true"
            android:label="@string/yapto_today_widget_label">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="app.yapto.notes.ACTION_WIDGET_ITEM_CLICK" />
                <action android:name="app.yapto.notes.ACTION_WIDGET_REFRESH" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/yapto_today_widget_info" />
        </receiver>`;
    next = next.replace('    </application>', `${providerXml}\n    </application>`);
  }

  if (!next.includes('app.yapto.notes.TodayWidgetService')) {
    const serviceXml = `        <service
            android:name="app.yapto.notes.TodayWidgetService"
            android:exported="false"
            android:permission="android.permission.BIND_REMOTEVIEWS" />`;
    next = next.replace('    </application>', `${serviceXml}\n    </application>`);
  }

  return next;
}
