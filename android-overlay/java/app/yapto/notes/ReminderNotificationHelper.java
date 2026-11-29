package app.yapto.notes;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

public final class ReminderNotificationHelper {
    public static final String CHANNEL_ID = "yapto_daily_reminders";
    public static final String EXTRA_OPEN_DAILY_LINE = "yapto_open_daily_line";
    public static final String EXTRA_OPEN_DAILY_REMINDER_ID = "yapto_open_daily_reminder_id";

    private static final int NOTIFICATION_ID_BASE = 10000;
    private static final int NOTIFICATION_ID_SPAN = 100000;

    private ReminderNotificationHelper() {}

    public static int computeNotificationId(String dedupeKey) {
        int hash = dedupeKey != null ? dedupeKey.hashCode() : 0;
        return NOTIFICATION_ID_BASE + Math.abs(hash % NOTIFICATION_ID_SPAN);
    }

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Daily Reminders",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Scheduled plaintext reminders from daily-notes.md");
                channel.enableVibration(true);
                channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(channel);
            }
        }
    }

    private static int getSmallIconRes(Context context) {
        int resId = context.getResources().getIdentifier("ic_stat_yapto", "drawable", context.getPackageName());
        if (resId != 0) return resId;
        return context.getApplicationInfo().icon;
    }

    public static void showReminderNotification(
        Context context,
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
        boolean isSnoozed
    ) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
        ) {
            return;
        }

        ensureChannel(context);

        int notifId = computeNotificationId(dedupeKey);
        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setAction(Intent.ACTION_VIEW);
        tapIntent.putExtra(EXTRA_OPEN_DAILY_LINE, lineIndex);
        tapIntent.putExtra(EXTRA_OPEN_DAILY_REMINDER_ID, reminderId != null ? reminderId : "");
        tapIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        PendingIntent tapPendingIntent = PendingIntent.getActivity(
            context,
            notifId + 1,
            tapIntent,
            immutableFlags
        );

        Intent doneIntent = new Intent(context, ReminderAlarmReceiver.class);
        doneIntent.setAction(ReminderAlarmReceiver.ACTION_MARK_DONE);
        fillReminderExtras(doneIntent, reminderId, dedupeKey, targetDateIso, time24, displayTime, title, admonitionSymbol, hasExplicitDate, lineIndex, snoozeMinutes);
        PendingIntent donePendingIntent = PendingIntent.getBroadcast(
            context,
            notifId + 2,
            doneIntent,
            immutableFlags
        );

        Intent snoozeIntent = new Intent(context, ReminderAlarmReceiver.class);
        snoozeIntent.setAction(ReminderAlarmReceiver.ACTION_SNOOZE);
        fillReminderExtras(snoozeIntent, reminderId, dedupeKey, targetDateIso, time24, displayTime, title, admonitionSymbol, hasExplicitDate, lineIndex, snoozeMinutes);
        PendingIntent snoozePendingIntent = PendingIntent.getBroadcast(
            context,
            notifId + 3,
            snoozeIntent,
            immutableFlags
        );

        String prefix = (admonitionSymbol != null && !admonitionSymbol.isEmpty())
            ? admonitionSymbol + " "
            : "";
        String headerLabel = isSnoozed ? "Snoozed Reminder" : "Reminder";
        String notifTitle = prefix + headerLabel + " · " + (displayTime != null && !displayTime.isEmpty() ? displayTime : time24);
        String bodyText = (hasExplicitDate && targetDateIso != null && !targetDateIso.isEmpty())
            ? title + " (" + targetDateIso + ")"
            : title;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(getSmallIconRes(context))
            .setContentTitle(notifTitle)
            .setContentText(bodyText)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(bodyText))
            .setContentIntent(tapPendingIntent)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(0, "Mark Done", donePendingIntent)
            .addAction(0, "Snooze " + snoozeMinutes + "m", snoozePendingIntent);

        NotificationManagerCompat.from(context).notify(notifId, builder.build());
    }

    public static void cancelReminderNotification(Context context, String dedupeKey) {
        if (dedupeKey == null || dedupeKey.isEmpty()) return;
        NotificationManagerCompat.from(context).cancel(computeNotificationId(dedupeKey));
    }

    static void fillReminderExtras(
        Intent intent,
        String reminderId,
        String dedupeKey,
        String targetDateIso,
        String time24,
        String displayTime,
        String title,
        String admonitionSymbol,
        boolean hasExplicitDate,
        int lineIndex,
        int snoozeMinutes
    ) {
        intent.putExtra(ReminderAlarmReceiver.EXTRA_REMINDER_ID, reminderId != null ? reminderId : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_DEDUPE_KEY, dedupeKey != null ? dedupeKey : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_TARGET_DATE, targetDateIso != null ? targetDateIso : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_TIME_24, time24 != null ? time24 : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_DISPLAY_TIME, displayTime != null ? displayTime : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_TITLE, title != null ? title : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_ADMONITION, admonitionSymbol != null ? admonitionSymbol : "");
        intent.putExtra(ReminderAlarmReceiver.EXTRA_HAS_EXPLICIT_DATE, hasExplicitDate);
        intent.putExtra(ReminderAlarmReceiver.EXTRA_LINE_INDEX, lineIndex);
        intent.putExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_MINUTES, snoozeMinutes);
    }
}
