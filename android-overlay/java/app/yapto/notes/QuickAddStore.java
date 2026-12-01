package app.yapto.notes;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.UUID;

public final class QuickAddStore {
    private static final String PREFS_NAME = "yapto_native_store";
    private static final String KEY_PENDING_CAPTURES = "pending_captures_json";
    private static final String KEY_NOTIFICATION_PINNED = "notification_quick_add_pinned";
    private static final String KEY_SAF_TREE_URI = "saf_tree_uri";
    private static final String KEY_SAF_TREE_LABEL = "saf_tree_label";
    private static final String KEY_PENDING_SHARE_TEXT = "pending_share_text";
    private static final String KEY_PENDING_OPEN_QUICK_CAPTURE = "pending_open_quick_capture";
    private static final String KEY_PENDING_SHORTCUT_ACTION = "pending_shortcut_action";
    private static final Object LOCK = new Object();

    private QuickAddStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static String sanitizeSingleLine(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[\\r\\n]+", " ").trim();
    }

    public static void enqueueCapture(Context context, String target, String text, String source) {
        String cleanText = sanitizeSingleLine(text);
        if (cleanText.isEmpty()) return;
        String safeTarget = "todo".equals(target) ? "todo" : "note";
        String safeSource = (source != null && !source.isEmpty()) ? source : "notification";

        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray array = readCapturesLocked(sp);
            JSONObject item = new JSONObject();
            try {
                item.put("id", "native-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 6));
                item.put("target", safeTarget);
                item.put("text", cleanText);
                item.put("createdAt", System.currentTimeMillis());
                item.put("source", safeSource);
                array.put(item);
                sp.edit().putString(KEY_PENDING_CAPTURES, array.toString()).apply();
            } catch (JSONException ignored) {
            }
        }
    }

    public static JSONArray drainCaptures(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray array = readCapturesLocked(sp);
            if (array.length() > 0) {
                sp.edit().remove(KEY_PENDING_CAPTURES).apply();
            }
            return array;
        }
    }

    private static JSONArray readCapturesLocked(SharedPreferences sp) {
        String raw = sp.getString(KEY_PENDING_CAPTURES, "[]");
        try {
            return new JSONArray(raw != null ? raw : "[]");
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    public static void setNotificationPinned(Context context, boolean pinned) {
        prefs(context).edit().putBoolean(KEY_NOTIFICATION_PINNED, pinned).apply();
    }

    public static boolean isNotificationPinned(Context context) {
        return prefs(context).getBoolean(KEY_NOTIFICATION_PINNED, false);
    }

    public static void saveSafTree(Context context, String uriString, String label) {
        prefs(context)
            .edit()
            .putString(KEY_SAF_TREE_URI, uriString != null ? uriString : "")
            .putString(KEY_SAF_TREE_LABEL, label != null ? label : "")
            .apply();
    }

    public static String getSafTreeUri(Context context) {
        return prefs(context).getString(KEY_SAF_TREE_URI, "");
    }

    public static String getSafTreeLabel(Context context) {
        return prefs(context).getString(KEY_SAF_TREE_LABEL, "");
    }

    public static void clearSafTree(Context context) {
        prefs(context).edit().remove(KEY_SAF_TREE_URI).remove(KEY_SAF_TREE_LABEL).apply();
    }

    public static void setPendingShareText(Context context, String text) {
        String clean = sanitizeSingleLine(text);
        if (clean.isEmpty()) return;
        prefs(context).edit().putString(KEY_PENDING_SHARE_TEXT, clean).apply();
    }

    public static String consumePendingShareText(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            String val = sp.getString(KEY_PENDING_SHARE_TEXT, "");
            if (val != null && !val.isEmpty()) {
                sp.edit().remove(KEY_PENDING_SHARE_TEXT).apply();
                return val;
            }
            return "";
        }
    }

    public static void setPendingOpenQuickCapture(Context context, boolean open) {
        prefs(context).edit().putBoolean(KEY_PENDING_OPEN_QUICK_CAPTURE, open).apply();
    }

    public static boolean consumePendingOpenQuickCapture(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            boolean val = sp.getBoolean(KEY_PENDING_OPEN_QUICK_CAPTURE, false);
            if (val) {
                sp.edit().remove(KEY_PENDING_OPEN_QUICK_CAPTURE).apply();
            }
            return val;
        }
    }

    public static void setPendingShortcutAction(Context context, String action) {
        String clean = sanitizeSingleLine(action);
        if (clean.isEmpty()) return;
        prefs(context).edit().putString(KEY_PENDING_SHORTCUT_ACTION, clean).apply();
    }

    public static String consumePendingShortcutAction(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            String val = sp.getString(KEY_PENDING_SHORTCUT_ACTION, "");
            if (val != null && !val.isEmpty()) {
                sp.edit().remove(KEY_PENDING_SHORTCUT_ACTION).apply();
                return val;
            }
            return "";
        }
    }
}
