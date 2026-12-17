package app.yapto.notes;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.documentfile.provider.DocumentFile;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class ReminderAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_FIRE_REMINDER = "app.yapto.notes.ACTION_FIRE_DAILY_REMINDER";
    public static final String ACTION_MARK_DONE = "app.yapto.notes.ACTION_MARK_DAILY_REMINDER_DONE";
    public static final String ACTION_SNOOZE = "app.yapto.notes.ACTION_SNOOZE_DAILY_REMINDER";

    public static final String EXTRA_REMINDER_ID = "reminder_id";
    public static final String EXTRA_DEDUPE_KEY = "dedupe_key";
    public static final String EXTRA_TARGET_DATE = "target_date";
    public static final String EXTRA_TIME_24 = "time_24";
    public static final String EXTRA_DISPLAY_TIME = "display_time";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ADMONITION = "admonition";
    public static final String EXTRA_HAS_EXPLICIT_DATE = "has_explicit_date";
    public static final String EXTRA_LINE_INDEX = "line_index";
    public static final String EXTRA_SNOOZE_MINUTES = "snooze_minutes";
    public static final String EXTRA_FIRE_AT_MS = "fire_at_ms";
    public static final String EXTRA_IS_SNOOZED = "is_snoozed";

    private static final int ALARM_REQUEST_BASE = 20000;
    private static final int ALARM_REQUEST_SPAN = 100000;
    private static final long FUTURE_OR_RECENT_TOLERANCE_MS = 30_000L;
    private static final ExecutorService DISK_EXECUTOR = Executors.newSingleThreadExecutor();

    public static int computeAlarmRequestCode(String dedupeKey) {
        int hash = dedupeKey != null ? dedupeKey.hashCode() : 0;
        return ALARM_REQUEST_BASE + Math.abs(hash % ALARM_REQUEST_SPAN);
    }

    public static boolean canScheduleExactAlarms(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    public static int rescheduleAll(Context context) {
        Context appCtx = context.getApplicationContext();
        AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0;

        JSONArray reminders = ReminderStore.getReminders(appCtx);
        boolean enabled = ReminderStore.isEnabled(appCtx);
        int snoozeMinutes = ReminderStore.getSnoozeMinutes(appCtx);
        long now = System.currentTimeMillis();
        int scheduledCount = 0;

        for (int i = 0; i < reminders.length(); i++) {
            JSONObject item = reminders.optJSONObject(i);
            if (item == null) continue;
            String reminderId = item.optString("id", "");
            String dedupeKey = item.optString("dedupeKey", "");
            if (dedupeKey.isEmpty()) continue;

            cancelAlarmForKey(appCtx, am, dedupeKey);
            if (!enabled) continue;

            long baseFireMs = item.optLong("fireAtMs", 0L);
            long snoozedUntilMs = ReminderStore.getSnoozeUntil(appCtx, dedupeKey);
            boolean isSnoozed = snoozedUntilMs > baseFireMs && snoozedUntilMs > now - FUTURE_OR_RECENT_TOLERANCE_MS;
            long effectiveFireMs = isSnoozed ? snoozedUntilMs : baseFireMs;

            if (effectiveFireMs <= now - FUTURE_OR_RECENT_TOLERANCE_MS) {
                continue;
            }
            if (ReminderStore.hasFired(appCtx, dedupeKey, effectiveFireMs)) {
                continue;
            }

            scheduleAlarm(
                appCtx,
                am,
                reminderId,
                dedupeKey,
                item.optString("targetDateIso", ""),
                item.optString("time24", ""),
                item.optString("displayTime", ""),
                item.optString("title", "Daily Reminder"),
                item.optString("admonitionSymbol", ""),
                item.optBoolean("hasExplicitDate", false),
                item.optInt("lineIndex", 0),
                snoozeMinutes,
                Math.max(effectiveFireMs, now + 500L),
                isSnoozed
            );
            scheduledCount++;
        }

        return scheduledCount;
    }

    public static void cancelAllScheduled(Context context) {
        Context appCtx = context.getApplicationContext();
        AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        JSONArray reminders = ReminderStore.getReminders(appCtx);
        for (int i = 0; i < reminders.length(); i++) {
            JSONObject item = reminders.optJSONObject(i);
            if (item == null) continue;
            String dedupeKey = item.optString("dedupeKey", "");
            if (!dedupeKey.isEmpty()) {
                cancelAlarmForKey(appCtx, am, dedupeKey);
            }
        }
    }

    private static void cancelAlarmForKey(Context context, AlarmManager am, String dedupeKey) {
        Intent intent = new Intent(context, ReminderAlarmReceiver.class);
        intent.setAction(ACTION_FIRE_REMINDER);
        intent.setData(Uri.parse("yapto-reminder://" + Uri.encode(dedupeKey)));
        int flags = PendingIntent.FLAG_NO_CREATE
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent existing = PendingIntent.getBroadcast(
            context,
            computeAlarmRequestCode(dedupeKey),
            intent,
            flags
        );
        if (existing != null) {
            am.cancel(existing);
            existing.cancel();
        }
    }

    public static void scheduleAlarm(
        Context context,
        AlarmManager am,
        String reminderId,
        String dedupeKey,
        String targetDateIso,
        String time24,
        String displayTime,
        String title,
        String admonitionSymbol,
        boolean hasExplicitDate,
        int lineIndex,
        int snoozeMinutes,
        long triggerAtMs,
        boolean isSnoozed
    ) {
        Intent intent = new Intent(context, ReminderAlarmReceiver.class);
        intent.setAction(ACTION_FIRE_REMINDER);
        intent.setData(Uri.parse("yapto-reminder://" + Uri.encode(dedupeKey)));
        ReminderNotificationHelper.fillReminderExtras(
            intent,
            reminderId,
            dedupeKey,
            targetDateIso,
            time24,
            displayTime,
            title,
            admonitionSymbol,
            hasExplicitDate,
            lineIndex,
            snoozeMinutes
        );
        intent.putExtra(EXTRA_FIRE_AT_MS, triggerAtMs);
        intent.putExtra(EXTRA_IS_SNOOZED, isSnoozed);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            computeAlarmRequestCode(dedupeKey),
            intent,
            flags
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (am.canScheduleExactAlarms()) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        } else {
            am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        Context appCtx = context.getApplicationContext();
        String action = intent.getAction();

        String reminderId = intent.getStringExtra(EXTRA_REMINDER_ID);
        String dedupeKey = intent.getStringExtra(EXTRA_DEDUPE_KEY);
        String targetDateIso = intent.getStringExtra(EXTRA_TARGET_DATE);
        String time24 = intent.getStringExtra(EXTRA_TIME_24);
        String displayTime = intent.getStringExtra(EXTRA_DISPLAY_TIME);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String admonition = intent.getStringExtra(EXTRA_ADMONITION);
        boolean hasExplicitDate = intent.getBooleanExtra(EXTRA_HAS_EXPLICIT_DATE, false);
        int lineIndex = intent.getIntExtra(EXTRA_LINE_INDEX, 0);
        int snoozeMinutes = intent.getIntExtra(EXTRA_SNOOZE_MINUTES, ReminderStore.getSnoozeMinutes(appCtx));
        if (snoozeMinutes <= 0) snoozeMinutes = 15;

        if (ACTION_FIRE_REMINDER.equals(action)) {
            if (!ReminderStore.isEnabled(appCtx)) return;
            long scheduledFireAtMs = intent.getLongExtra(EXTRA_FIRE_AT_MS, System.currentTimeMillis());
            boolean isSnoozed = intent.getBooleanExtra(EXTRA_IS_SNOOZED, false);
            if (ReminderStore.hasFired(appCtx, dedupeKey, scheduledFireAtMs)) {
                return;
            }
            ReminderStore.markFired(appCtx, dedupeKey, scheduledFireAtMs);
            if (isSnoozed) {
                ReminderStore.clearSnooze(appCtx, dedupeKey);
            }
            ReminderNotificationHelper.showReminderNotification(
                appCtx,
                reminderId,
                dedupeKey,
                targetDateIso,
                time24,
                displayTime,
                title != null && !title.isEmpty() ? title : "Reminder",
                admonition,
                hasExplicitDate,
                lineIndex,
                snoozeMinutes,
                isSnoozed
            );
            return;
        }

        if (ACTION_SNOOZE.equals(action)) {
            ReminderNotificationHelper.cancelReminderNotification(appCtx, dedupeKey);
            long snoozeUntilMs = System.currentTimeMillis() + snoozeMinutes * 60_000L;
            ReminderStore.setSnoozeUntil(appCtx, dedupeKey, snoozeUntilMs);

            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (am != null && dedupeKey != null && !dedupeKey.isEmpty()) {
                scheduleAlarm(
                    appCtx,
                    am,
                    reminderId,
                    dedupeKey,
                    targetDateIso,
                    time24,
                    displayTime,
                    title,
                    admonition,
                    hasExplicitDate,
                    lineIndex,
                    snoozeMinutes,
                    snoozeUntilMs,
                    true
                );
            }

            ReminderStore.enqueuePendingAction(
                appCtx,
                "snooze",
                reminderId,
                dedupeKey,
                targetDateIso,
                time24,
                lineIndex,
                title,
                snoozeMinutes,
                snoozeUntilMs,
                false
            );
            notifyQueueUpdated(appCtx);
            return;
        }

        if (ACTION_MARK_DONE.equals(action)) {
            List<String> siblingKeys = ReminderStore.collectSiblingKeys(appCtx, dedupeKey);
            AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            for (String siblingKey : siblingKeys) {
                ReminderNotificationHelper.cancelReminderNotification(appCtx, siblingKey);
                if (am != null && siblingKey != null && !siblingKey.isEmpty()) {
                    cancelAlarmForKey(appCtx, am, siblingKey);
                }
            }
            ReminderStore.clearSnooze(appCtx, dedupeKey, true);
            ReminderStore.removeCachedReminder(appCtx, dedupeKey);

            final PendingResult pendingResult = goAsync();
            final int finalLineIndex = lineIndex;
            final String finalReminderId = reminderId;
            final String finalDedupeKey = dedupeKey;
            final String finalTargetDate = targetDateIso;
            final String finalTime24 = time24;
            final String finalTitle = title;

            DISK_EXECUTOR.execute(() -> {
                boolean appliedToDisk = false;
                try {
                    String safUri = QuickAddStore.getSafTreeUri(appCtx);
                    if (safUri != null && !safUri.isEmpty()) {
                        DocumentFile root = DocumentFile.fromTreeUri(appCtx, Uri.parse(safUri));
                        if (root != null && root.exists() && root.isDirectory() && root.canWrite()) {
                            String notePath = ReminderStore.getDailyNotePath(appCtx);
                            String noteName = ReminderStore.getDailyNoteName(appCtx);
                            DocumentFile noteDoc = YaptoNativePlugin.findNoteDocument(root, notePath, noteName);
                            if (noteDoc != null && noteDoc.isFile()) {
                                String currentText = YaptoNativePlugin.readDocumentTextStatic(appCtx, noteDoc.getUri());
                                String updatedText = ReminderStore.markLineDoneInDailyMarkdown(
                                    currentText,
                                    finalLineIndex,
                                    finalTime24,
                                    finalTitle
                                );
                                if (updatedText != null && !updatedText.equals(currentText)) {
                                    appliedToDisk = YaptoNativePlugin.writeNoteDocumentStatic(
                                        appCtx,
                                        root,
                                        notePath,
                                        noteName,
                                        updatedText
                                    );
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                }

                ReminderStore.enqueuePendingAction(
                    appCtx,
                    "mark-done",
                    finalReminderId,
                    finalDedupeKey,
                    finalTargetDate,
                    finalTime24,
                    finalLineIndex,
                    finalTitle,
                    0,
                    0L,
                    appliedToDisk
                );
                notifyQueueUpdated(appCtx);
                pendingResult.finish();
            });
        }
    }

    private static void notifyQueueUpdated(Context context) {
        Intent notifyUi = new Intent(QuickAddNotificationHelper.BROADCAST_QUEUE_UPDATED);
        notifyUi.setPackage(context.getPackageName());
        context.sendBroadcast(notifyUi);
    }
}
