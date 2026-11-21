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
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;

public final class QuickAddNotificationHelper {
    public static final String CHANNEL_ID = "yapto_quick_add";
    public static final int NOTIFICATION_ID = 4401;
    public static final String ACTION_SAVE_NOTE = "app.yapto.notes.ACTION_SAVE_NOTE";
    public static final String ACTION_SAVE_TODO = "app.yapto.notes.ACTION_SAVE_TODO";
    public static final String EXTRA_OPEN_QUICK_CAPTURE = "yapto_open_quick_capture";
    public static final String REMOTE_INPUT_KEY = "yapto_reply_text";
    public static final String BROADCAST_QUEUE_UPDATED = "app.yapto.notes.NATIVE_QUEUE_UPDATED";

    private QuickAddNotificationHelper() {}

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "YAPTO Quick Add",
                    NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Persistent notification for instant Save Note and Save Todo capture");
                channel.setShowBadge(false);
                channel.enableVibration(false);
                channel.setSound(null, null);
                nm.createNotificationChannel(channel);
            }
        }
    }

    private static int getSmallIconRes(Context context) {
        int resId = context.getResources().getIdentifier("ic_stat_yapto", "drawable", context.getPackageName());
        if (resId != 0) return resId;
        return context.getApplicationInfo().icon;
    }

    public static void showOrUpdate(Context context, String statusMessage) {
        ensureChannel(context);

        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setAction(Intent.ACTION_VIEW);
        tapIntent.putExtra(EXTRA_OPEN_QUICK_CAPTURE, true);
        tapIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(
            context,
            4400,
            tapIntent,
            immutableFlags
        );

        int mutableFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);

        // Action 1: Save Note
        Intent noteIntent = new Intent(context, QuickAddNotificationReceiver.class);
        noteIntent.setAction(ACTION_SAVE_NOTE);
        PendingIntent notePendingIntent = PendingIntent.getBroadcast(
            context,
            4402,
            noteIntent,
            mutableFlags
        );
        RemoteInput noteRemoteInput = new RemoteInput.Builder(REMOTE_INPUT_KEY)
            .setLabel("Note for daily-notes.md...")
            .build();
        NotificationCompat.Action noteAction = new NotificationCompat.Action.Builder(
            0,
            "Save Note",
            notePendingIntent
        )
            .addRemoteInput(noteRemoteInput)
            .setAllowGeneratedReplies(false)
            .build();

        // Action 2: Save Todo
        Intent todoIntent = new Intent(context, QuickAddNotificationReceiver.class);
        todoIntent.setAction(ACTION_SAVE_TODO);
        PendingIntent todoPendingIntent = PendingIntent.getBroadcast(
            context,
            4403,
            todoIntent,
            mutableFlags
        );
        RemoteInput todoRemoteInput = new RemoteInput.Builder(REMOTE_INPUT_KEY)
            .setLabel("Task for todo.txt...")
            .build();
        NotificationCompat.Action todoAction = new NotificationCompat.Action.Builder(
            0,
            "Save Todo",
            todoPendingIntent
        )
            .addRemoteInput(todoRemoteInput)
            .setAllowGeneratedReplies(false)
            .build();

        String bodyText = (statusMessage != null && !statusMessage.trim().isEmpty())
            ? statusMessage.trim()
            : "Expand and tap Save Note or Save Todo to type directly from your shade.";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(getSmallIconRes(context))
            .setContentTitle("YAPTO Quick Add")
            .setContentText(bodyText)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(bodyText))
            .setContentIntent(contentPendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .addAction(noteAction)
            .addAction(todoAction);

        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED
        ) {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build());
        }
    }

    public static void dismiss(Context context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID);
    }
}
