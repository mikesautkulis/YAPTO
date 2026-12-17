package app.yapto.notes;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class ReminderStore {
    private static final String PREFS_NAME = "yapto_native_store";
    private static final String KEY_REMINDERS_JSON = "daily_reminders_json";
    private static final String KEY_REMINDERS_ENABLED = "daily_reminders_enabled";
    private static final String KEY_SNOOZE_MINUTES = "daily_reminder_snooze_minutes";
    private static final String KEY_DAILY_NOTE_NAME = "daily_reminder_note_name";
    private static final String KEY_DAILY_NOTE_PATH = "daily_reminder_note_path";
    private static final String KEY_FIRED_MAP_JSON = "daily_reminder_fired_json";
    private static final String KEY_SNOOZED_MAP_JSON = "daily_reminder_snoozed_json";
    private static final String KEY_PENDING_REMINDER_ACTIONS = "daily_reminder_pending_actions_json";
    private static final String KEY_PENDING_OPEN_LINE = "daily_reminder_pending_open_line";
    private static final String KEY_PENDING_OPEN_ID = "daily_reminder_pending_open_id";
    private static final long FIRED_RETENTION_MS = 14L * 24L * 60L * 60L * 1000L;
    private static final Object LOCK = new Object();

    private static final Pattern CHECKBOX_LINE_PATTERN =
        Pattern.compile("^(\\s*(?:[-*+]|\\d+[.)])\\s+\\[)([^\\]])(\\].*)$");
    private static final Pattern BULLET_LINE_PATTERN =
        Pattern.compile("^(\\s*(?:[-*+]|\\d+[.)])\\s+)(.*)$");
    private static final Pattern INDENT_LINE_PATTERN =
        Pattern.compile("^(\\s*)(.*)$");

    private ReminderStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveConfigAndReminders(
        Context context,
        boolean enabled,
        int snoozeMinutes,
        String dailyNoteName,
        String dailyNotePath,
        JSONArray reminders
    ) {
        int safeSnooze = snoozeMinutes > 0 ? snoozeMinutes : 15;
        String safeName = (dailyNoteName != null && !dailyNoteName.trim().isEmpty())
            ? dailyNoteName.trim()
            : "daily-notes.md";
        String safePath = (dailyNotePath != null && !dailyNotePath.trim().isEmpty())
            ? dailyNotePath.trim()
            : "/";
        String jsonStr = reminders != null ? reminders.toString() : "[]";

        synchronized (LOCK) {
            prefs(context)
                .edit()
                .putBoolean(KEY_REMINDERS_ENABLED, enabled)
                .putInt(KEY_SNOOZE_MINUTES, safeSnooze)
                .putString(KEY_DAILY_NOTE_NAME, safeName)
                .putString(KEY_DAILY_NOTE_PATH, safePath)
                .putString(KEY_REMINDERS_JSON, jsonStr)
                .apply();
        }
    }

    public static boolean isEnabled(Context context) {
        return prefs(context).getBoolean(KEY_REMINDERS_ENABLED, true);
    }

    public static int getSnoozeMinutes(Context context) {
        int val = prefs(context).getInt(KEY_SNOOZE_MINUTES, 15);
        return val > 0 ? val : 15;
    }

    public static String getDailyNoteName(Context context) {
        String name = prefs(context).getString(KEY_DAILY_NOTE_NAME, "daily-notes.md");
        return (name != null && !name.isEmpty()) ? name : "daily-notes.md";
    }

    public static String getDailyNotePath(Context context) {
        String path = prefs(context).getString(KEY_DAILY_NOTE_PATH, "/");
        return (path != null && !path.isEmpty()) ? path : "/";
    }

    public static JSONArray getReminders(Context context) {
        synchronized (LOCK) {
            String raw = prefs(context).getString(KEY_REMINDERS_JSON, "[]");
            try {
                return new JSONArray(raw != null ? raw : "[]");
            } catch (JSONException e) {
                return new JSONArray();
            }
        }
    }

    public static String extractBaseDedupeKey(String dedupeKey) {
        if (dedupeKey == null) return "";
        int idx = dedupeKey.indexOf("|off-");
        return idx >= 0 ? dedupeKey.substring(0, idx) : dedupeKey;
    }

    public static boolean isSiblingKey(String candidateKey, String targetKey) {
        String baseCandidate = extractBaseDedupeKey(candidateKey);
        String baseTarget = extractBaseDedupeKey(targetKey);
        return !baseCandidate.isEmpty() && baseCandidate.equals(baseTarget);
    }

    public static List<String> collectSiblingKeys(Context context, String dedupeKey) {
        List<String> keys = new ArrayList<>();
        if (dedupeKey == null || dedupeKey.isEmpty()) return keys;
        keys.add(dedupeKey);
        synchronized (LOCK) {
            JSONArray current = getReminders(context);
            for (int i = 0; i < current.length(); i++) {
                JSONObject item = current.optJSONObject(i);
                if (item == null) continue;
                String candidate = item.optString("dedupeKey", "");
                if (isSiblingKey(candidate, dedupeKey) && !keys.contains(candidate)) {
                    keys.add(candidate);
                }
            }
        }
        return keys;
    }

    public static void removeCachedReminder(Context context, String dedupeKey) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return;
        synchronized (LOCK) {
            JSONArray current = getReminders(context);
            JSONArray next = new JSONArray();
            for (int i = 0; i < current.length(); i++) {
                JSONObject item = current.optJSONObject(i);
                if (item == null) continue;
                if (!isSiblingKey(item.optString("dedupeKey", ""), dedupeKey)) {
                    next.put(item);
                }
            }
            prefs(context).edit().putString(KEY_REMINDERS_JSON, next.toString()).apply();
        }
    }

    public static void markFired(Context context, String dedupeKey, long fireAtMs) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return;
        long now = System.currentTimeMillis();
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONObject map = readJsonObjectLocked(sp, KEY_FIRED_MAP_JSON);
            pruneOldKeys(map, now - FIRED_RETENTION_MS);
            try {
                map.put(dedupeKey + "|" + fireAtMs, now);
                sp.edit().putString(KEY_FIRED_MAP_JSON, map.toString()).apply();
            } catch (JSONException ignored) {
            }
        }
    }

    public static boolean hasFired(Context context, String dedupeKey, long fireAtMs) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return false;
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONObject map = readJsonObjectLocked(sp, KEY_FIRED_MAP_JSON);
            return map.has(dedupeKey + "|" + fireAtMs);
        }
    }

    public static void setSnoozeUntil(Context context, String dedupeKey, long snoozeUntilMs) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return;
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONObject map = readJsonObjectLocked(sp, KEY_SNOOZED_MAP_JSON);
            try {
                map.put(dedupeKey, snoozeUntilMs);
                sp.edit().putString(KEY_SNOOZED_MAP_JSON, map.toString()).apply();
            } catch (JSONException ignored) {
            }
        }
    }

    public static long getSnoozeUntil(Context context, String dedupeKey) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return 0L;
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONObject map = readJsonObjectLocked(sp, KEY_SNOOZED_MAP_JSON);
            return map.optLong(dedupeKey, 0L);
        }
    }

    public static void clearSnooze(Context context, String dedupeKey) {
        clearSnooze(context, dedupeKey, false);
    }

    public static void clearSnooze(Context context, String dedupeKey, boolean includeSiblings) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return;
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONObject map = readJsonObjectLocked(sp, KEY_SNOOZED_MAP_JSON);
            boolean changed = false;
            if (!includeSiblings) {
                if (map.has(dedupeKey)) {
                    map.remove(dedupeKey);
                    changed = true;
                }
            } else {
                Iterator<String> keys = map.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    if (isSiblingKey(k, dedupeKey)) {
                        keys.remove();
                        changed = true;
                    }
                }
            }
            if (changed) {
                sp.edit().putString(KEY_SNOOZED_MAP_JSON, map.toString()).apply();
            }
        }
    }

    public static void enqueuePendingAction(
        Context context,
        String actionType,
        String reminderId,
        String dedupeKey,
        String targetDateIso,
        String time24,
        int lineIndex,
        String title,
        int snoozeMinutes,
        long snoozeUntilMs,
        boolean appliedToDisk
    ) {
        long now = System.currentTimeMillis();
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray array = readJsonArrayLocked(sp, KEY_PENDING_REMINDER_ACTIONS);
            JSONObject item = new JSONObject();
            try {
                item.put("id", "native-rem-" + now + "-" + UUID.randomUUID().toString().substring(0, 6));
                item.put("action", "snooze".equals(actionType) ? "snooze" : "mark-done");
                item.put("reminderId", reminderId != null ? reminderId : "");
                item.put("dedupeKey", dedupeKey != null ? dedupeKey : "");
                item.put("targetDateIso", targetDateIso != null ? targetDateIso : "");
                item.put("time24", time24 != null ? time24 : "");
                item.put("lineIndex", lineIndex);
                item.put("title", title != null ? title : "");
                if ("snooze".equals(actionType)) {
                    item.put("snoozeMinutes", snoozeMinutes);
                    item.put("snoozeUntilMs", snoozeUntilMs);
                }
                item.put("createdAt", now);
                item.put("appliedToDisk", appliedToDisk);
                array.put(item);
                sp.edit().putString(KEY_PENDING_REMINDER_ACTIONS, array.toString()).apply();
            } catch (JSONException ignored) {
            }
        }
    }

    public static JSONArray drainPendingActions(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            JSONArray array = readJsonArrayLocked(sp, KEY_PENDING_REMINDER_ACTIONS);
            if (array.length() > 0) {
                sp.edit().remove(KEY_PENDING_REMINDER_ACTIONS).apply();
            }
            return array;
        }
    }

    public static void setPendingOpenDaily(Context context, int lineIndex, String reminderId) {
        synchronized (LOCK) {
            prefs(context)
                .edit()
                .putInt(KEY_PENDING_OPEN_LINE, lineIndex)
                .putString(KEY_PENDING_OPEN_ID, reminderId != null ? reminderId : "")
                .apply();
        }
    }

    public static int consumePendingOpenDailyLine(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            int val = sp.getInt(KEY_PENDING_OPEN_LINE, -1);
            if (val >= 0) {
                sp.edit().remove(KEY_PENDING_OPEN_LINE).apply();
            }
            return val;
        }
    }

    public static String consumePendingOpenDailyReminderId(Context context) {
        synchronized (LOCK) {
            SharedPreferences sp = prefs(context);
            String val = sp.getString(KEY_PENDING_OPEN_ID, "");
            if (val != null && !val.isEmpty()) {
                sp.edit().remove(KEY_PENDING_OPEN_ID).apply();
                return val;
            }
            return "";
        }
    }

    /**
     * Marks a reminder line done (- [x] ...) in daily-notes.md for closed-app SAF updates.
     * Returns updated markdown or null if line could not be safely matched/was already closed.
     */
    public static String markLineDoneInDailyMarkdown(
        String content,
        int targetLineIndex,
        String time24,
        String title
    ) {
        if (content == null || content.isEmpty()) return null;
        String lineEnding = content.contains("\r\n") ? "\r\n" : "\n";
        String[] lines = content.split("\\r?\\n", -1);

        int chosenIndex = -1;
        if (targetLineIndex >= 0 && targetLineIndex < lines.length) {
            String candidate = lines[targetLineIndex];
            if (isReminderCandidateLineMatch(candidate, time24, title)) {
                chosenIndex = targetLineIndex;
            }
        }

        if (chosenIndex < 0) {
            for (int i = 0; i < lines.length; i++) {
                if (isReminderCandidateLineMatch(lines[i], time24, title)) {
                    chosenIndex = i;
                    break;
                }
            }
        }

        if (chosenIndex < 0) return null;

        String line = lines[chosenIndex];
        Matcher cb = CHECKBOX_LINE_PATTERN.matcher(line);
        if (cb.matches()) {
            String marker = cb.group(2);
            if ("x".equalsIgnoreCase(marker) || "-".equals(marker)) {
                return null;
            }
            lines[chosenIndex] = cb.group(1) + "x" + cb.group(3);
            return String.join(lineEnding, lines);
        }

        Matcher bullet = BULLET_LINE_PATTERN.matcher(line);
        if (bullet.matches()) {
            lines[chosenIndex] = bullet.group(1) + "[x] " + bullet.group(2);
            return String.join(lineEnding, lines);
        }

        Matcher indent = INDENT_LINE_PATTERN.matcher(line);
        if (indent.matches()) {
            String lead = indent.group(1) != null ? indent.group(1) : "";
            String body = indent.group(2) != null ? indent.group(2) : line;
            if (body.trim().isEmpty()) return null;
            lines[chosenIndex] = lead + "- [x] " + body;
            return String.join(lineEnding, lines);
        }
        return null;
    }

    private static boolean isReminderCandidateLineMatch(String line, String time24, String title) {
        if (line == null || line.trim().isEmpty()) return false;
        Matcher cb = CHECKBOX_LINE_PATTERN.matcher(line);
        if (cb.matches()) {
            String marker = cb.group(2);
            if ("x".equalsIgnoreCase(marker) || "-".equals(marker)) {
                return false;
            }
        }
        String compactTime = time24 != null ? time24.replace(":", "") : "";
        boolean hasScheduleSign =
            line.contains("@") ||
            (time24 != null && !time24.isEmpty() && line.contains(time24)) ||
            (!compactTime.isEmpty() && line.contains(compactTime));
        if (!hasScheduleSign) return false;
        if (title == null || title.trim().isEmpty()) return true;
        return line.toLowerCase().contains(title.trim().toLowerCase());
    }

    private static JSONObject readJsonObjectLocked(SharedPreferences sp, String key) {
        String raw = sp.getString(key, "{}");
        try {
            return new JSONObject(raw != null ? raw : "{}");
        } catch (JSONException e) {
            return new JSONObject();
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

    private static void pruneOldKeys(JSONObject map, long cutoffMs) {
        Iterator<String> keys = map.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            long ts = map.optLong(key, 0L);
            if (ts < cutoffMs) {
                keys.remove();
            }
        }
    }
}
