package app.yapto.notes;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

public final class TodayWidgetStore {
    private static final String PREFS_NAME = "yapto_native_store";
    private static final String KEY_WIDGET_SNAPSHOT_JSON = "today_widget_snapshot_json";
    private static final String KEY_PENDING_WIDGET_ACTIONS_JSON = "today_widget_pending_actions_json";
    private static final Object LOCK = new Object();

    private TodayWidgetStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveSnapshotJson(Context context, String snapshotJson) {
        if (snapshotJson == null || snapshotJson.trim().isEmpty()) return;
        synchronized (LOCK) {
            prefs(context)
                .edit()
                .putString(KEY_WIDGET_SNAPSHOT_JSON, snapshotJson)
                .apply();
        }
    }

    public static JSONObject getSnapshot(Context context) {
        synchronized (LOCK) {
            String raw = prefs(context).getString(KEY_WIDGET_SNAPSHOT_JSON, "");
            if (raw != null && !raw.trim().isEmpty()) {
                try {
                    return new JSONObject(raw);
                } catch (JSONException ignored) {
                }
            }
            return buildDefaultSnapshot(context);
        }
    }

    private static JSONObject buildDefaultSnapshot(Context context) {
        boolean isNight = (context.getResources().getConfiguration().uiMode
            & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        JSONObject snapshot = new JSONObject();
        JSONObject theme = new JSONObject();
        try {
            if (isNight) {
                theme.put("bgCanvas", "#1e1e2e");
                theme.put("bgSurface", "#13131e");
                theme.put("bgSurfaceContainer", "#26273a");
                theme.put("textPrimary", "#cdd6f4");
                theme.put("textSecondary", "#a6adc8");
                theme.put("accent", "#cba6f7");
                theme.put("accentForeground", "#11111b");
                theme.put("border", "#4d5066");
                theme.put("isLight", false);
            } else {
                theme.put("bgCanvas", "#eff1f5");
                theme.put("bgSurface", "#e3e6ed");
                theme.put("bgSurfaceContainer", "#d5d9e3");
                theme.put("textPrimary", "#363950");
                theme.put("textSecondary", "#4d5169");
                theme.put("accent", "#7c2ae8");
                theme.put("accentForeground", "#ffffff");
                theme.put("border", "#a2a7b8");
                theme.put("isLight", true);
            }
            String subtitle = new SimpleDateFormat("EEE, MMM d", Locale.US).format(new Date());
            snapshot.put("version", 1);
            snapshot.put("headerTitle", "Today");
            snapshot.put("headerSubtitle", subtitle);
            snapshot.put("openCount", 0);
            snapshot.put("displayedCount", 0);
            snapshot.put("emptyTitle", "Open YAPTO to sync");
            snapshot.put("emptySubtitle", "Tap Today or + to view and capture tasks.");
            snapshot.put("theme", theme);
            snapshot.put("items", new JSONArray());
        } catch (JSONException ignored) {
        }
        return snapshot;
    }

    public static boolean enqueueToggleAndRemoveFromSnapshot(
        Context context,
        String source,
        int lineNumber,
        int lineIndex,
        String rawLine,
        String title,
        String reminderKey
    ) {
        String safeSource = "daily".equals(source)
            ? "daily"
            : ("reminder".equals(source) ? "reminder" : "todo");
        String safeRawLine = rawLine != null ? rawLine : "";
        String safeTitle = title != null ? title : "";
        String safeReminderKey = reminderKey != null ? reminderKey : "";
        long now = System.currentTimeMillis();

        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray pending = readJsonArrayLocked(sp, KEY_PENDING_WIDGET_ACTIONS_JSON);
            JSONObject action = new JSONObject();
            try {
                action.put("id", "widget-" + now + "-" + UUID.randomUUID().toString().substring(0, 6));
                action.put("action", "toggle");
                action.put("source", safeSource);
                action.put("lineNumber", lineNumber);
                action.put("lineIndex", lineIndex);
                action.put("rawLine", safeRawLine);
                action.put("title", safeTitle);
                if (!safeReminderKey.isEmpty()) {
                    action.put("reminderKey", safeReminderKey);
                }
                action.put("createdAt", now);
                pending.put(action);
            } catch (JSONException ignored) {
            }

            JSONObject snapshot = removeItemFromSnapshotLocked(
                context,
                safeSource,
                lineNumber,
                lineIndex,
                safeRawLine,
                safeReminderKey
            );

            sp.edit()
                .putString(KEY_PENDING_WIDGET_ACTIONS_JSON, pending.toString())
                .putString(KEY_WIDGET_SNAPSHOT_JSON, snapshot.toString())
                .apply();

            return true;
        }
    }

    public static boolean enqueueSnoozeAndRemoveFromSnapshot(
        Context context,
        int lineNumber,
        int lineIndex,
        String rawLine,
        String title,
        String reminderKey,
        int snoozeMinutes
    ) {
        String safeRawLine = rawLine != null ? rawLine : "";
        String safeTitle = title != null ? title : "";
        String safeReminderKey = reminderKey != null ? reminderKey : "";
        int clampedSnooze = snoozeMinutes >= 1 && snoozeMinutes <= 1440 ? snoozeMinutes : 15;
        long now = System.currentTimeMillis();

        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray pending = readJsonArrayLocked(sp, KEY_PENDING_WIDGET_ACTIONS_JSON);
            JSONObject action = new JSONObject();
            try {
                action.put("id", "widget-" + now + "-" + UUID.randomUUID().toString().substring(0, 6));
                action.put("action", "snooze");
                action.put("source", "reminder");
                action.put("lineNumber", lineNumber);
                action.put("lineIndex", lineIndex);
                action.put("rawLine", safeRawLine);
                action.put("title", safeTitle);
                if (!safeReminderKey.isEmpty()) {
                    action.put("reminderKey", safeReminderKey);
                }
                action.put("snoozeMinutes", clampedSnooze);
                action.put("createdAt", now);
                pending.put(action);
            } catch (JSONException ignored) {
            }

            JSONObject snapshot = removeItemFromSnapshotLocked(
                context,
                "reminder",
                lineNumber,
                lineIndex,
                safeRawLine,
                safeReminderKey
            );

            sp.edit()
                .putString(KEY_PENDING_WIDGET_ACTIONS_JSON, pending.toString())
                .putString(KEY_WIDGET_SNAPSHOT_JSON, snapshot.toString())
                .apply();

            return true;
        }
    }

    private static JSONObject removeItemFromSnapshotLocked(
        Context context,
        String source,
        int lineNumber,
        int lineIndex,
        String rawLine,
        String reminderKey
    ) {
        JSONObject snapshot = getSnapshot(context);
        JSONArray items = snapshot.optJSONArray("items");
        JSONArray nextItems = new JSONArray();
        boolean removed = false;
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                if (!removed && isSameSnapshotItem(item, source, lineNumber, lineIndex, rawLine, reminderKey)) {
                    removed = true;
                    continue;
                }
                nextItems.put(item);
            }
        }

        if (removed) {
            int currentOpen = snapshot.optInt("openCount", nextItems.length() + 1);
            try {
                snapshot.put("items", nextItems);
                snapshot.put("displayedCount", nextItems.length());
                snapshot.put("openCount", Math.max(0, currentOpen - 1));
            } catch (JSONException ignored) {
            }
        }
        return snapshot;
    }

    private static boolean isSameSnapshotItem(
        JSONObject item,
        String source,
        int lineNumber,
        int lineIndex,
        String rawLine,
        String reminderKey
    ) {
        if (!source.equals(item.optString("source", ""))) {
            return false;
        }
        if ("reminder".equals(source) && reminderKey != null && !reminderKey.isEmpty()) {
            String itemKey = item.optString("reminderKey", "");
            if (!itemKey.isEmpty() && reminderKey.equals(itemKey)) {
                return true;
            }
        }
        String itemRaw = item.optString("rawLine", "");
        if (!rawLine.isEmpty() && rawLine.equals(itemRaw)) {
            return true;
        }
        if ("todo".equals(source)) {
            return lineNumber > 0 && lineNumber == item.optInt("lineNumber", -1);
        }
        return lineIndex >= 0 && lineIndex == item.optInt("lineIndex", -1);
    }

    public static JSONArray drainPendingActions(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray array = readJsonArrayLocked(sp, KEY_PENDING_WIDGET_ACTIONS_JSON);
            if (array.length() > 0) {
                sp.edit().remove(KEY_PENDING_WIDGET_ACTIONS_JSON).apply();
            }
            return array;
        }
    }

    private static JSONArray readJsonArrayLocked(SharedPreferences sp, String key) {
        String raw = sp.getString(key, "[]");
        try {
            return new JSONArray(raw != null ? raw : "[]");
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    public static int parseColorSafe(String hex, int fallbackColor) {
        if (hex == null || hex.trim().isEmpty()) {
            return fallbackColor;
        }
        try {
            return Color.parseColor(hex.trim());
        } catch (IllegalArgumentException ignored) {
            return fallbackColor;
        }
    }

    public static int withAlpha(int color, int alpha255) {
        int clamped = Math.max(0, Math.min(255, alpha255));
        return Color.argb(clamped, Color.red(color), Color.green(color), Color.blue(color));
    }
}
