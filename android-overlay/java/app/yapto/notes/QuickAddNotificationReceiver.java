package app.yapto.notes;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;

public class QuickAddNotificationReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;

        String action = intent.getAction();
        String target;
        if (QuickAddNotificationHelper.ACTION_SAVE_TODO.equals(action)) {
            target = "todo";
        } else if (QuickAddNotificationHelper.ACTION_SAVE_NOTE.equals(action)) {
            target = "note";
        } else {
            return;
        }

        Bundle remoteResults = RemoteInput.getResultsFromIntent(intent);
        if (remoteResults == null) return;

        CharSequence rawSeq = remoteResults.getCharSequence(QuickAddNotificationHelper.REMOTE_INPUT_KEY);
        String cleanText = QuickAddStore.sanitizeSingleLine(rawSeq != null ? rawSeq.toString() : "");
        if (cleanText.isEmpty()) {
            if (QuickAddStore.isNotificationPinned(context) && hasPostPermission(context)) {
                QuickAddNotificationHelper.showOrUpdate(context, null);
            }
            return;
        }

        QuickAddStore.enqueueCapture(context, target, cleanText, "notification");

        if (QuickAddStore.isNotificationPinned(context) && hasPostPermission(context)) {
            String preview = cleanText.length() > 42 ? cleanText.substring(0, 42) + "..." : cleanText;
            String label = "todo".equals(target) ? "Todo" : "Daily Note";
            QuickAddNotificationHelper.showOrUpdate(
                context,
                "Saved " + label + ": \"" + preview + "\" — Ready for next entry."
            );
        }

        Intent notifyUi = new Intent(QuickAddNotificationHelper.BROADCAST_QUEUE_UPDATED);
        notifyUi.setPackage(context.getPackageName());
        context.sendBroadcast(notifyUi);
    }

    private static boolean hasPostPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
    }
}
