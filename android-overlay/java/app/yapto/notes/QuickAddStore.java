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
    private static final String KEY_PENDING_SHARE_TITLE = "pending_share_title";
    private static final String KEY_PENDING_SHARE_TEXT = "pending_share_text";
    private static final String KEY_PENDING_OPEN_QUICK_CAPTURE = "pending_open_quick_capture";
    private static final String KEY_PENDING_SHORTCUT_ACTION = "pending_shortcut_action";
    private static final String KEY_PENDING_SHORTCUT_PAYLOAD = "pending_shortcut_payload";
    private static final String KEY_PENDING_WIDGET_OPEN_ITEM = "pending_widget_open_item";
    private static final Object LOCK = new Object();

    private QuickAddStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static String sanitizeSingleLine(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[\\r\\n]+", " ").trim();
    }

    public static String sanitizeShareMultiline(String raw) {
        if (raw == null) return "";
        return raw.replace("\r\n", "\n").replace("\r", "\n").trim();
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
        setPendingSharePayload(context, "", text);
    }

    public static void setPendingSharePayload(Context context, String title, String text) {
        String cleanTitle = sanitizeSingleLine(title);
        String cleanText = sanitizeShareMultiline(text);
        if (cleanTitle.isEmpty() && cleanText.isEmpty()) return;
        synchronized (LOCK) {
            SharedPreferences.Editor editor = prefs(context).edit();
            if (cleanTitle.isEmpty()) {
                editor.remove(KEY_PENDING_SHARE_TITLE);
            } else {
                editor.putString(KEY_PENDING_SHARE_TITLE, cleanTitle);
            }
            if (cleanText.isEmpty()) {
                editor.remove(KEY_PENDING_SHARE_TEXT);
            } else {
                editor.putString(KEY_PENDING_SHARE_TEXT, cleanText);
            }
            editor.apply();
        }
    }

    public static String[] consumePendingSharePayload(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            String title = sp.getString(KEY_PENDING_SHARE_TITLE, "");
            String text = sp.getString(KEY_PENDING_SHARE_TEXT, "");
            boolean hasAny = (title != null && !title.isEmpty()) || (text != null && !text.isEmpty());
            if (hasAny) {
                sp.edit().remove(KEY_PENDING_SHARE_TITLE).remove(KEY_PENDING_SHARE_TEXT).apply();
                return new String[] { title != null ? title : "", text != null ? text : "" };
            }
            return new String[] { "", "" };
        }
    }

    public static String consumePendingShareText(Context context) {
        String[] payload = consumePendingSharePayload(context);
        if (payload[0].isEmpty()) return payload[1];
        if (payload[1].isEmpty()) return payload[0];
        return payload[0] + " — " + payload[1];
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

    public static void setPendingShortcutPayload(Context context, String payloadJson) {
        synchronized (LOCK) {
            SharedPreferences.Editor editor = prefs(context).edit();
            if (payloadJson == null || payloadJson.trim().isEmpty()) {
                editor.remove(KEY_PENDING_SHORTCUT_PAYLOAD);
            } else {
                editor.putString(KEY_PENDING_SHORTCUT_PAYLOAD, payloadJson.trim());
            }
            editor.apply();
        }
    }

    public static String consumePendingShortcutPayload(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            String val = sp.getString(KEY_PENDING_SHORTCUT_PAYLOAD, "");
            if (val != null && !val.isEmpty()) {
                sp.edit().remove(KEY_PENDING_SHORTCUT_PAYLOAD).apply();
                return val;
            }
            return "";
        }
    }

    public static void setPendingWidgetOpenItem(Context context, String payloadJson) {
        if (payloadJson == null || payloadJson.trim().isEmpty()) return;
        prefs(context).edit().putString(KEY_PENDING_WIDGET_OPEN_ITEM, payloadJson.trim()).apply();
    }

    public static String consumePendingWidgetOpenItem(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            String val = sp.getString(KEY_PENDING_WIDGET_OPEN_ITEM, "");
            if (val != null && !val.isEmpty()) {
                sp.edit().remove(KEY_PENDING_WIDGET_OPEN_ITEM).apply();
                return val;
            }
            return "";
        }
    }
}
