package app.yapto.notes;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.UriPermission;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.provider.CalendarContract;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "YaptoNative",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        ),
        @Permission(
            strings = { Manifest.permission.READ_CALENDAR },
            alias = "calendar"
        )
    }
)
public class YaptoNativePlugin extends Plugin {
    public static final String EXTRA_SHORTCUT_ACTION = "yapto_shortcut_action";
    public static final String EXTRA_SHORTCUT_PAYLOAD = "yapto_shortcut_payload";
    public static final String EXTRA_WIDGET_OPEN_ITEM = "yapto_widget_open_item";
    private static final String EXTRA_INTENT_CONSUMED = "yapto_intent_consumed";
    private static final int MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_HIDDEN_FILE_BYTES = 10 * 1024 * 1024;
    private static final int MAX_ASSET_BYTES = 15 * 1024 * 1024;
    private BroadcastReceiver queueReceiver;
    private final ExecutorService networkExecutor = Executors.newCachedThreadPool();
    private final ExecutorService ioExecutor = Executors.newFixedThreadPool(3);

    @Override
    public void load() {
        super.load();
        registerQueueReceiver();
        AppCompatActivity activity = getActivity();
        if (activity instanceof MainActivity) {
            ((MainActivity) activity).attachNativePlugin(this);
        }
        if (activity != null && activity.getIntent() != null) {
            processIncomingIntent(activity.getIntent(), false);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null) {
            processIncomingIntent(intent, true);
        }
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (queueReceiver != null) {
            try {
                getContext().unregisterReceiver(queueReceiver);
            } catch (Exception ignored) {
            }
            queueReceiver = null;
        }
        networkExecutor.shutdownNow();
        ioExecutor.shutdownNow();
    }

    private void registerQueueReceiver() {
        if (queueReceiver != null) return;
        queueReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                notifyListeners("nativeQueueUpdated", new JSObject(), true);
            }
        };
        IntentFilter filter = new IntentFilter(QuickAddNotificationHelper.BROADCAST_QUEUE_UPDATED);
        ContextCompat.registerReceiver(getContext(), queueReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    private void processIncomingIntent(Intent intent, boolean emitEvents) {
        if (intent == null || intent.getBooleanExtra(EXTRA_INTENT_CONSUMED, false)) {
            return;
        }

        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action) && intent.getType() != null && intent.getType().startsWith("text/")) {
            String rawText = QuickAddStore.sanitizeShareMultiline(intent.getStringExtra(Intent.EXTRA_TEXT));
            String rawSubject = QuickAddStore.sanitizeSingleLine(intent.getStringExtra(Intent.EXTRA_SUBJECT));
            if (!rawText.isEmpty() || !rawSubject.isEmpty()) {
                intent.putExtra(EXTRA_INTENT_CONSUMED, true);
                QuickAddStore.setPendingSharePayload(getContext(), rawSubject, rawText);
                if (emitEvents) {
                    JSObject payload = new JSObject();
                    payload.put("title", rawSubject);
                    payload.put("text", rawText);
                    notifyListeners("shareCaptureReceived", payload, true);
                }
                return;
            }
        }

        if (intent.getBooleanExtra(QuickAddNotificationHelper.EXTRA_OPEN_QUICK_CAPTURE, false)) {
            intent.putExtra(EXTRA_INTENT_CONSUMED, true);
            QuickAddStore.setPendingOpenQuickCapture(getContext(), true);
            if (emitEvents) {
                notifyListeners("quickCaptureRequested", new JSObject(), true);
            }
            return;
        }

        if (intent.hasExtra(ReminderNotificationHelper.EXTRA_OPEN_DAILY_LINE)) {
            int lineIndex = intent.getIntExtra(ReminderNotificationHelper.EXTRA_OPEN_DAILY_LINE, -1);
            String reminderId = intent.getStringExtra(ReminderNotificationHelper.EXTRA_OPEN_DAILY_REMINDER_ID);
            if (lineIndex >= 0) {
                intent.putExtra(EXTRA_INTENT_CONSUMED, true);
                ReminderStore.setPendingOpenDaily(getContext(), lineIndex, reminderId);
                if (emitEvents) {
                    JSObject payload = new JSObject();
                    payload.put("lineIndex", lineIndex);
                    payload.put("reminderId", reminderId != null ? reminderId : "");
                    notifyListeners("dailyReminderOpenRequested", payload, true);
                }
                return;
            }
        }

        if (intent.hasExtra(EXTRA_WIDGET_OPEN_ITEM)) {
            String widgetOpenPayload = intent.getStringExtra(EXTRA_WIDGET_OPEN_ITEM);
            if (widgetOpenPayload != null && !widgetOpenPayload.trim().isEmpty()) {
                intent.putExtra(EXTRA_INTENT_CONSUMED, true);
                QuickAddStore.setPendingWidgetOpenItem(getContext(), widgetOpenPayload);
                if (emitEvents) {
                    JSObject payload = new JSObject();
                    payload.put("payload", widgetOpenPayload);
                    notifyListeners("widgetItemOpenRequested", payload, true);
                }
                return;
            }
        }

        if (intent.hasExtra(EXTRA_SHORTCUT_ACTION)) {
            String shortcutAction = QuickAddStore.sanitizeSingleLine(intent.getStringExtra(EXTRA_SHORTCUT_ACTION));
            String shortcutPayload = intent.getStringExtra(EXTRA_SHORTCUT_PAYLOAD);
            if (!shortcutAction.isEmpty()) {
                intent.putExtra(EXTRA_INTENT_CONSUMED, true);
                QuickAddStore.setPendingShortcutAction(getContext(), shortcutAction);
                QuickAddStore.setPendingShortcutPayload(getContext(), shortcutPayload);
                if (emitEvents) {
                    JSObject payload = new JSObject();
                    payload.put("action", shortcutAction);
                    if (shortcutPayload != null && !shortcutPayload.trim().isEmpty()) {
                        payload.put("payload", shortcutPayload.trim());
                    }
                    notifyListeners("shortcutActionRequested", payload, true);
                }
            }
        }
    }

    private String resolveNotificationPermissionStatus() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") == PermissionState.GRANTED) {
                return NotificationManagerCompat.from(ctx).areNotificationsEnabled() ? "granted" : "denied";
            }
            if (getPermissionState("notifications") == PermissionState.DENIED) {
                return "denied";
            }
            return "default";
        }
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled() ? "granted" : "denied";
    }

    @PluginMethod
    public void getNotificationStatus(PluginCall call) {
        JSObject res = new JSObject();
        res.put("permission", resolveNotificationPermissionStatus());
        res.put("inlineReplySupported", true);
        res.put("pinned", QuickAddStore.isNotificationPinned(getContext()));
        call.resolve(res);
    }

    @PluginMethod
    public void requestAndPinQuickAddNotification(PluginCall call) {
        String statusMessage = call.getString("statusMessage");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
            return;
        }

        String perm = resolveNotificationPermissionStatus();
        if (!"granted".equals(perm)) {
            QuickAddStore.setNotificationPinned(getContext(), false);
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("permission", perm);
            res.put("error", "Notifications are disabled in Android App Settings for YAPTO.");
            call.resolve(res);
            return;
        }

        QuickAddStore.setNotificationPinned(getContext(), true);
        QuickAddNotificationHelper.showOrUpdate(getContext(), statusMessage);
        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("permission", "granted");
        call.resolve(res);
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        String perm = resolveNotificationPermissionStatus();
        if ("granted".equals(perm)) {
            String statusMessage = call.getString("statusMessage");
            QuickAddStore.setNotificationPinned(getContext(), true);
            QuickAddNotificationHelper.showOrUpdate(getContext(), statusMessage);
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("permission", "granted");
            call.resolve(res);
        } else {
            QuickAddStore.setNotificationPinned(getContext(), false);
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("permission", perm);
            res.put("error", "Android notification permission was denied. Enable notifications for YAPTO in Android App Settings.");
            call.resolve(res);
        }
    }

    @PluginMethod
    public void pinQuickAddNotification(PluginCall call) {
        String perm = resolveNotificationPermissionStatus();
        if (!"granted".equals(perm)) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Android notification permission has not been granted.");
            call.resolve(res);
            return;
        }
        String statusMessage = call.getString("statusMessage");
        QuickAddStore.setNotificationPinned(getContext(), true);
        QuickAddNotificationHelper.showOrUpdate(getContext(), statusMessage);
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void ensureQuickAddNotificationPinned(PluginCall call) {
        if ("granted".equals(resolveNotificationPermissionStatus())) {
            QuickAddStore.setNotificationPinned(getContext(), true);
            QuickAddNotificationHelper.showOrUpdate(getContext(), null);
        }
        call.resolve();
    }

    @PluginMethod
    public void dismissQuickAddNotification(PluginCall call) {
        QuickAddStore.setNotificationPinned(getContext(), false);
        QuickAddNotificationHelper.dismiss(getContext());
        call.resolve();
    }

    @PluginMethod
    public void drainNativeQuickAddCaptures(PluginCall call) {
        JSONArray raw = QuickAddStore.drainCaptures(getContext());
        JSArray arr = new JSArray();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject obj = raw.optJSONObject(i);
            if (obj != null) {
                try {
                    arr.put(JSObject.fromJSONObject(obj));
                } catch (JSONException ignored) {
                }
            }
        }
        JSObject res = new JSObject();
        res.put("captures", arr);
        call.resolve(res);
    }

    @PluginMethod
    public void consumePendingLaunchCapture(PluginCall call) {
        String[] sharePayload = QuickAddStore.consumePendingSharePayload(getContext());
        boolean openQuickCapture = QuickAddStore.consumePendingOpenQuickCapture(getContext());
        int openDailyLine = ReminderStore.consumePendingOpenDailyLine(getContext());
        String openDailyReminderId = ReminderStore.consumePendingOpenDailyReminderId(getContext());
        String shortcutAction = QuickAddStore.consumePendingShortcutAction(getContext());
        String shortcutPayload = QuickAddStore.consumePendingShortcutPayload(getContext());
        String widgetItemOpen = QuickAddStore.consumePendingWidgetOpenItem(getContext());
        JSObject res = new JSObject();
        res.put("shareTitle", sharePayload[0]);
        res.put("shareText", sharePayload[1]);
        res.put("openQuickCapture", openQuickCapture);
        if (openDailyLine >= 0) {
            res.put("openDailyLine", openDailyLine);
            res.put("openDailyReminderId", openDailyReminderId);
        }
        if (!shortcutAction.isEmpty()) {
            res.put("shortcutAction", shortcutAction);
            if (!shortcutPayload.isEmpty()) {
                res.put("shortcutPayload", shortcutPayload);
            }
        }
        if (!widgetItemOpen.isEmpty()) {
            res.put("widgetItemOpen", widgetItemOpen);
        }
        call.resolve(res);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "dailyReminderNotificationPermCallback");
            return;
        }
        String perm = resolveNotificationPermissionStatus();
        JSObject res = new JSObject();
        res.put("ok", "granted".equals(perm));
        res.put("permission", perm);
        call.resolve(res);
    }

    @PermissionCallback
    private void dailyReminderNotificationPermCallback(PluginCall call) {
        String perm = resolveNotificationPermissionStatus();
        JSObject res = new JSObject();
        res.put("ok", "granted".equals(perm));
        res.put("permission", perm);
        call.resolve(res);
    }

    @PluginMethod
    public void syncDailyReminders(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        Integer snoozeObj = call.getInt("snoozeMinutes", 15);
        int snoozeMinutes = snoozeObj != null && snoozeObj > 0 ? snoozeObj : 15;
        String dailyNoteName = call.getString("dailyNoteName", "daily-notes.md");
        String dailyNotePath = call.getString("dailyNotePath", "/");
        JSArray reminders = call.getArray("reminders");

        ReminderAlarmReceiver.cancelAllScheduled(getContext());
        ReminderStore.saveConfigAndReminders(
            getContext(),
            enabled,
            snoozeMinutes,
            dailyNoteName,
            dailyNotePath,
            reminders != null ? reminders : new JSONArray()
        );

        int scheduledCount = ReminderAlarmReceiver.rescheduleAll(getContext());
        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("scheduledCount", scheduledCount);
        call.resolve(res);
    }

    @PluginMethod
    public void drainPendingReminderActions(PluginCall call) {
        JSONArray raw = ReminderStore.drainPendingActions(getContext());
        JSArray arr = new JSArray();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject obj = raw.optJSONObject(i);
            if (obj != null) {
                try {
                    arr.put(JSObject.fromJSONObject(obj));
                } catch (JSONException ignored) {
                }
            }
        }
        JSObject res = new JSObject();
        res.put("actions", arr);
        call.resolve(res);
    }

    @PluginMethod
    public void checkExactAlarmPermission(PluginCall call) {
        boolean requiresPerm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
        boolean canExact = ReminderAlarmReceiver.canScheduleExactAlarms(getContext());
        JSObject res = new JSObject();
        res.put("requiresPermission", requiresPerm);
        res.put("canScheduleExactAlarms", canExact);
        call.resolve(res);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        boolean ok = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                ok = true;
            } catch (Exception ignored) {
            }
        }
        JSObject res = new JSObject();
        res.put("ok", ok);
        call.resolve(res);
    }

    @PluginMethod
    public void pickStorageFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "handleSafFolderResult");
    }

    @ActivityCallback
    private void handleSafFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("ok", false);
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        Uri treeUri = result.getData().getData();
        int takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
        } catch (SecurityException err) {
            call.reject("Could not persist read/write folder permission: " + err.getMessage());
            return;
        }

        DocumentFile root = DocumentFile.fromTreeUri(getContext(), treeUri);
        if (root == null || !root.exists() || !root.isDirectory()) {
            call.reject("Selected location is not a valid readable folder.");
            return;
        }

        String label = root.getName();
        if (label == null || label.trim().isEmpty()) {
            label = "Selected Folder";
        }
        QuickAddStore.saveSafTree(getContext(), treeUri.toString(), label);

        JSObject res = new JSObject();
        res.put("ok", true);
        res.put("treeUri", treeUri.toString());
        res.put("folderLabel", label);
        call.resolve(res);
    }

    private static final String[] ROOT_DOC_PROJECTION = new String[] {
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_FLAGS,
    };

    private static final String[] CHILD_DOC_PROJECTION = new String[] {
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_SIZE,
        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
    };

    private static final class SafTreeProbe {
        final boolean configured;
        final boolean accessible;
        final String treeUriString;
        final Uri treeUri;
        final String rootDocumentId;
        final String folderLabel;

        SafTreeProbe(
            boolean configured,
            boolean accessible,
            String treeUriString,
            Uri treeUri,
            String rootDocumentId,
            String folderLabel
        ) {
            this.configured = configured;
            this.accessible = accessible;
            this.treeUriString = treeUriString;
            this.treeUri = treeUri;
            this.rootDocumentId = rootDocumentId;
            this.folderLabel = folderLabel;
        }
    }

    private static boolean hasPersistedReadWriteGrant(Context context, Uri treeUri) {
        try {
            List<UriPermission> grants = context.getContentResolver().getPersistedUriPermissions();
            if (grants == null) return false;
            for (UriPermission perm : grants) {
                if (perm != null && treeUri.equals(perm.getUri())) {
                    return perm.isReadPermission() && perm.isWritePermission();
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    private static SafTreeProbe probeSafTreeOnce(
        Context context,
        String uriStr,
        Uri treeUri,
        String storedLabel,
        boolean hasPersistedWrite
    ) {
        String rootDocId = null;
        try {
            rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId);
            try (Cursor cursor = context.getContentResolver().query(
                rootDocUri,
                ROOT_DOC_PROJECTION,
                null,
                null,
                null
            )) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                    int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                    int flagsIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_FLAGS);

                    String displayName = nameIdx >= 0 ? cursor.getString(nameIdx) : null;
                    String mimeType = mimeIdx >= 0 ? cursor.getString(mimeIdx) : null;
                    int flags = flagsIdx >= 0 ? cursor.getInt(flagsIdx) : 0;

                    boolean isDir = DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType);
                    boolean canWrite = hasPersistedWrite
                        || (flags & DocumentsContract.Document.FLAG_DIR_SUPPORTS_CREATE) != 0
                        || (flags & DocumentsContract.Document.FLAG_SUPPORTS_WRITE) != 0;
                    String label = (displayName != null && !displayName.trim().isEmpty())
                        ? displayName
                        : (storedLabel != null && !storedLabel.trim().isEmpty() ? storedLabel : "Android Notebook Folder");
                    if (isDir && canWrite) {
                        return new SafTreeProbe(true, true, uriStr, treeUri, rootDocId, label);
                    }
                    if (!isDir && mimeType == null) {
                        // Fall through to DocumentFile check when provider omits MIME_TYPE
                    } else {
                        return new SafTreeProbe(true, false, uriStr, treeUri, rootDocId, label);
                    }
                }
            }
        } catch (Exception ignored) {
        }

        try {
            DocumentFile root = DocumentFile.fromTreeUri(context, treeUri);
            boolean accessible = root != null && root.exists() && root.isDirectory() && root.canWrite();
            String docName = root != null ? root.getName() : null;
            String label = (docName != null && !docName.trim().isEmpty())
                ? docName
                : (storedLabel != null && !storedLabel.trim().isEmpty() ? storedLabel : "Android Notebook Folder");
            return new SafTreeProbe(true, accessible, uriStr, treeUri, rootDocId, label);
        } catch (Exception ignored) {
            String fallbackLabel = (storedLabel != null && !storedLabel.trim().isEmpty())
                ? storedLabel
                : "Android Notebook Folder";
            return new SafTreeProbe(true, false, uriStr, treeUri, rootDocId, fallbackLabel);
        }
    }

    private SafTreeProbe inspectSafFolderWithRetry() {
        Context context = getContext();
        String uriStr = QuickAddStore.getSafTreeUri(context);
        String storedLabel = QuickAddStore.getSafTreeLabel(context);
        if (uriStr == null || uriStr.isEmpty()) {
            return new SafTreeProbe(false, false, "", null, null, "");
        }
        Uri treeUri = Uri.parse(uriStr);
        boolean hasGrant = hasPersistedReadWriteGrant(context, treeUri);
        SafTreeProbe probe = probeSafTreeOnce(context, uriStr, treeUri, storedLabel, hasGrant);
        if (!probe.accessible && hasGrant) {
            // Brief retry handles ExternalStorageProvider cold-start right after an app update
            try {
                Thread.sleep(180);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            probe = probeSafTreeOnce(context, uriStr, treeUri, storedLabel, true);
        }
        return probe;
    }

    @PluginMethod
    public void getStorageFolderInfo(PluginCall call) {
        ioExecutor.execute(() -> {
            SafTreeProbe probe = inspectSafFolderWithRetry();
            JSObject res = new JSObject();
            if (!probe.configured) {
                res.put("configured", false);
                res.put("accessible", false);
                call.resolve(res);
                return;
            }
            res.put("configured", true);
            res.put("accessible", probe.accessible);
            res.put("treeUri", probe.treeUriString);
            res.put("folderLabel", probe.folderLabel);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void loadWorkspaceFromFolder(PluginCall call) {
        ioExecutor.execute(() -> {
            SafTreeProbe probe = inspectSafFolderWithRetry();
            JSObject res = new JSObject();
            if (!probe.configured) {
                res.put("configured", false);
                res.put("accessible", false);
                res.put("files", new JSArray());
                res.put("assets", new JSArray());
                call.resolve(res);
                return;
            }
            if (!probe.accessible || probe.treeUri == null) {
                res.put("configured", true);
                res.put("accessible", false);
                res.put("treeUri", probe.treeUriString);
                res.put("folderLabel", probe.folderLabel);
                res.put("files", new JSArray());
                res.put("assets", new JSArray());
                call.resolve(res);
                return;
            }

            JSArray files = new JSArray();
            JSArray assets = new JSArray();
            scanSafTreeFast(probe.treeUri, probe.rootDocumentId, files, assets);

            res.put("configured", true);
            res.put("accessible", true);
            res.put("treeUri", probe.treeUriString);
            res.put("folderLabel", probe.folderLabel);
            res.put("files", files);
            res.put("assets", assets);
            res.put("count", files.length());
            call.resolve(res);
        });
    }

    @PluginMethod
    public void clearStorageFolder(PluginCall call) {
        String uriStr = QuickAddStore.getSafTreeUri(getContext());
        if (uriStr != null && !uriStr.isEmpty()) {
            try {
                getContext().getContentResolver().releasePersistableUriPermission(
                    Uri.parse(uriStr),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                );
            } catch (Exception ignored) {
            }
        }
        QuickAddStore.clearSafTree(getContext());
        call.resolve();
    }

    @PluginMethod
    public void pullNotesFromFolder(PluginCall call) {
        ioExecutor.execute(() -> {
            SafTreeProbe probe = inspectSafFolderWithRetry();
            if (!probe.configured || !probe.accessible || probe.treeUri == null) {
                call.reject("No accessible Android folder is selected. Choose a folder first.");
                return;
            }

            JSArray files = new JSArray();
            scanSafTreeFast(probe.treeUri, probe.rootDocumentId, files, null);

            JSObject res = new JSObject();
            res.put("files", files);
            res.put("count", files.length());
            res.put("folderLabel", probe.folderLabel);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void pushNotesToFolder(PluginCall call) {
        JSArray inputFiles = call.getArray("files");
        if (inputFiles == null) {
            call.reject("Missing files array.");
            return;
        }
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null) {
                call.reject("No accessible Android folder is selected. Choose a folder first.");
                return;
            }

            int writtenCount = 0;
            for (int i = 0; i < inputFiles.length(); i++) {
                JSONObject item = inputFiles.optJSONObject(i);
                if (item == null) continue;
                String rawName = item.optString("name", "");
                String rawPath = item.optString("path", "/");
                String content = item.optString("content", "");
                if (writeNoteDocument(root, rawPath, rawName, content)) {
                    writtenCount++;
                }
            }

            JSObject res = new JSObject();
            res.put("writtenCount", writtenCount);
            res.put("folderLabel", root.getName() != null ? root.getName() : QuickAddStore.getSafTreeLabel(getContext()));
            call.resolve(res);
        });
    }

    @PluginMethod
    public void writeSingleNoteToFolder(PluginCall call) {
        String rawName = call.getString("name", "");
        String rawPath = call.getString("path", "/");
        String content = call.getString("content", "");
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", "Selected Android folder is unavailable.");
                call.resolve(res);
                return;
            }

            boolean written = writeNoteDocument(root, rawPath, rawName, content);
            JSObject res = new JSObject();
            res.put("ok", written);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void deleteNoteFromFolder(PluginCall call) {
        String rawName = call.getString("name", "");
        String rawPath = call.getString("path", "/");
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", "Selected Android folder is unavailable.");
                call.resolve(res);
                return;
            }

            boolean deleted = deleteNoteDocument(root, rawPath, rawName);
            JSObject res = new JSObject();
            res.put("ok", deleted);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void moveOrRenameNoteInFolder(PluginCall call) {
        String oldName = call.getString("oldName", "");
        String oldPath = call.getString("oldPath", "/");
        String newName = call.getString("newName", "");
        String newPath = call.getString("newPath", "/");
        String content = call.getString("content", "");
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", "Selected Android folder is unavailable.");
                call.resolve(res);
                return;
            }

            if (!writeNoteDocument(root, newPath, newName, content)) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", "Could not write destination note file.");
                call.resolve(res);
                return;
            }

            List<String> oldSegs = sanitizeFolderSegments(oldPath);
            List<String> newSegs = sanitizeFolderSegments(newPath);
            String oldSafeName = sanitizeSegment(oldName);
            String newSafeName = sanitizeSegment(newName);

            boolean sameTarget = oldSegs.equals(newSegs) && oldSafeName.equals(newSafeName);
            if (!sameTarget && !oldSafeName.isEmpty()) {
                deleteNoteDocument(root, oldPath, oldName);
            }

            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        });
    }

    private DocumentFile resolveConfiguredRoot() {
        String uriStr = QuickAddStore.getSafTreeUri(getContext());
        if (uriStr == null || uriStr.isEmpty()) return null;
        try {
            DocumentFile root = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
            if (root != null && root.exists() && root.isDirectory() && root.canRead()) {
                return root;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private void scanSafTreeFast(Uri treeUri, String rootDocId, JSArray notesOut, JSArray assetsOut) {
        String startDocId = rootDocId;
        if (startDocId == null || startDocId.isEmpty()) {
            try {
                startDocId = DocumentsContract.getTreeDocumentId(treeUri);
            } catch (Exception e) {
                startDocId = null;
            }
        }
        if (startDocId == null || startDocId.isEmpty() || !collectEntriesViaCursor(
            treeUri,
            startDocId,
            new ArrayList<>(),
            notesOut,
            assetsOut
        )) {
            DocumentFile root = DocumentFile.fromTreeUri(getContext(), treeUri);
            if (root != null) {
                if (notesOut != null) {
                    collectTextFiles(root, new ArrayList<>(), notesOut);
                }
                if (assetsOut != null) {
                    collectAssetFiles(root, new ArrayList<>(), assetsOut);
                }
            }
        }
    }

    private boolean collectEntriesViaCursor(
        Uri treeUri,
        String parentDocId,
        List<String> segments,
        JSArray notesOut,
        JSArray assetsOut
    ) {
        ContentResolver resolver = getContext().getContentResolver();
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        List<String> subDirIds = new ArrayList<>();
        List<String> subDirNames = new ArrayList<>();

        try (Cursor cursor = resolver.query(childrenUri, CHILD_DOC_PROJECTION, null, null, null)) {
            if (cursor == null) {
                return false;
            }
            int idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
            int sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
            int modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);

            if (idIdx < 0 || nameIdx < 0) {
                return false;
            }

            long now = System.currentTimeMillis();
            String folderPath = segments.isEmpty() ? "/" : "/" + String.join("/", segments);

            while (cursor.moveToNext()) {
                String docId = cursor.getString(idIdx);
                String name = cursor.getString(nameIdx);
                if (docId == null || name == null || name.isEmpty() || name.startsWith(".") || "node_modules".equals(name)) {
                    continue;
                }
                String mimeType = mimeIdx >= 0 ? cursor.getString(mimeIdx) : null;
                boolean isDir = DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType);
                if (isDir) {
                    if (segments.size() < 6) {
                        subDirIds.add(docId);
                        subDirNames.add(name);
                    }
                    continue;
                }

                long size = (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) ? cursor.getLong(sizeIdx) : -1L;
                long modifiedAt = (modIdx >= 0 && !cursor.isNull(modIdx)) ? cursor.getLong(modIdx) : 0L;
                long safeMod = modifiedAt > 0 ? modifiedAt : now;

                if (isSupportedTextFilename(name)) {
                    if (notesOut != null && (size < 0 || size <= MAX_TEXT_FILE_BYTES)) {
                        Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                        String content = readDocumentText(fileUri);
                        if (content != null) {
                            JSObject fileObj = new JSObject();
                            fileObj.put("name", name);
                            fileObj.put("path", folderPath);
                            fileObj.put("content", content);
                            fileObj.put("modifiedAt", safeMod);
                            notesOut.put(fileObj);
                        }
                    }
                } else if (assetsOut != null && isSupportedAssetFilename(name)) {
                    if (size >= 0 && size <= MAX_ASSET_BYTES) {
                        JSObject obj = new JSObject();
                        obj.put("name", name);
                        obj.put("path", folderPath);
                        obj.put("size", size);
                        obj.put("mimeType", inferAssetMimeType(name, mimeType));
                        obj.put("modifiedAt", safeMod);
                        assetsOut.put(obj);
                    }
                }
            }
        } catch (Exception e) {
            return false;
        }

        for (int i = 0; i < subDirIds.size(); i++) {
            List<String> nextSegs = new ArrayList<>(segments);
            nextSegs.add(subDirNames.get(i));
            collectEntriesViaCursor(treeUri, subDirIds.get(i), nextSegs, notesOut, assetsOut);
        }
        return true;
    }

    private void collectTextFiles(DocumentFile dir, List<String> segments, JSArray out) {
        DocumentFile[] children = dir.listFiles();
        for (DocumentFile child : children) {
            String name = child.getName();
            if (name == null || name.isEmpty() || name.startsWith(".") || "node_modules".equals(name)) continue;

            if (child.isDirectory()) {
                if (segments.size() >= 6) continue;
                List<String> nextSegs = new ArrayList<>(segments);
                nextSegs.add(name);
                collectTextFiles(child, nextSegs, out);
            } else if (child.isFile() && isSupportedTextFilename(name)) {
                if (child.length() > MAX_TEXT_FILE_BYTES) continue;
                String content = readDocumentText(child.getUri());
                if (content == null) continue;
                JSObject fileObj = new JSObject();
                fileObj.put("name", name);
                fileObj.put("path", segments.isEmpty() ? "/" : "/" + String.join("/", segments));
                fileObj.put("content", content);
                fileObj.put("modifiedAt", child.lastModified() > 0 ? child.lastModified() : System.currentTimeMillis());
                out.put(fileObj);
            }
        }
    }

    private static boolean isSupportedTextFilename(String name) {
        String lower = name.toLowerCase();
        return lower.endsWith(".md")
            || lower.endsWith(".txt")
            || lower.endsWith(".markdown")
            || lower.endsWith(".mdown")
            || lower.endsWith(".mkd");
    }

    private String readDocumentText(Uri uri) {
        return readDocumentTextStatic(getContext(), uri);
    }

    public static String readDocumentTextStatic(Context context, Uri uri) {
        ContentResolver resolver = context.getContentResolver();
        try (InputStream is = resolver.openInputStream(uri)) {
            if (is == null) return null;
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] data = new byte[8192];
            int total = 0;
            int nRead;
            while ((nRead = is.read(data, 0, data.length)) != -1) {
                total += nRead;
                if (total > MAX_TEXT_FILE_BYTES) return null;
                buffer.write(data, 0, nRead);
            }
            return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    public static DocumentFile findNoteDocument(DocumentFile root, String rawPath, String rawName) {
        if (root == null || !root.exists() || !root.isDirectory()) return null;
        String safeName = sanitizeSegment(rawName);
        if (safeName.isEmpty()) return null;

        List<String> folderSegments = sanitizeFolderSegments(rawPath);
        DocumentFile targetDir = root;
        for (String seg : folderSegments) {
            DocumentFile next = targetDir.findFile(seg);
            if (next == null || !next.isDirectory()) {
                return null;
            }
            targetDir = next;
        }
        return targetDir.findFile(safeName);
    }

    private boolean writeNoteDocument(DocumentFile root, String rawPath, String rawName, String content) {
        return writeNoteDocumentStatic(getContext(), root, rawPath, rawName, content);
    }

    public static boolean writeNoteDocumentStatic(
        Context context,
        DocumentFile root,
        String rawPath,
        String rawName,
        String content
    ) {
        if (!root.canWrite()) return false;
        String safeName = sanitizeSegment(rawName);
        if (safeName.isEmpty()) return false;

        List<String> folderSegments = sanitizeFolderSegments(rawPath);
        DocumentFile targetDir = root;
        for (String seg : folderSegments) {
            DocumentFile next = targetDir.findFile(seg);
            if (next == null) {
                next = targetDir.createDirectory(seg);
            }
            if (next == null || !next.isDirectory()) {
                return false;
            }
            targetDir = next;
        }

        DocumentFile existing = targetDir.findFile(safeName);
        if (existing != null && existing.isDirectory()) {
            return false;
        }
        DocumentFile targetFile = existing;
        if (targetFile == null) {
            String mimeType = safeName.toLowerCase().endsWith(".txt")
                ? "text/plain"
                : "application/octet-stream";
            targetFile = targetDir.createFile(mimeType, safeName);
        }
        if (targetFile == null) return false;

        ContentResolver resolver = context.getContentResolver();
        byte[] bytes = (content != null ? content : "").getBytes(StandardCharsets.UTF_8);
        try (OutputStream os = resolver.openOutputStream(targetFile.getUri(), "wt")) {
            if (os == null) return false;
            os.write(bytes);
            os.flush();
            return true;
        } catch (Exception e) {
            try (OutputStream osFallback = resolver.openOutputStream(targetFile.getUri(), "w")) {
                if (osFallback == null) return false;
                osFallback.write(bytes);
                osFallback.flush();
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private boolean deleteNoteDocument(DocumentFile root, String rawPath, String rawName) {
        if (!root.canWrite()) return false;
        String safeName = sanitizeSegment(rawName);
        if (safeName.isEmpty()) return false;

        List<String> folderSegments = sanitizeFolderSegments(rawPath);
        DocumentFile targetDir = root;
        for (String seg : folderSegments) {
            DocumentFile next = targetDir.findFile(seg);
            if (next == null || !next.isDirectory()) {
                return true;
            }
            targetDir = next;
        }

        DocumentFile existing = targetDir.findFile(safeName);
        if (existing == null) {
            return true;
        }
        if (existing.isDirectory()) {
            return false;
        }
        return existing.delete();
    }

    private static List<String> sanitizeFolderSegments(String rawPath) {
        List<String> clean = new ArrayList<>();
        if (rawPath == null || rawPath.trim().isEmpty()) return clean;
        String[] parts = rawPath.replace('\\', '/').split("/");
        for (String part : parts) {
            String seg = sanitizeSegment(part);
            if (!seg.isEmpty()) {
                clean.add(seg);
            }
        }
        return clean;
    }

    private static String sanitizeSegment(String segment) {
        if (segment == null) return "";
        String trimmed = segment.trim().replaceAll("[\\x00-\\x1F/\\\\:*?\"<>|]", "");
        if (trimmed.isEmpty() || ".".equals(trimmed) || "..".equals(trimmed) || trimmed.startsWith(".")) {
            return "";
        }
        return trimmed;
    }

    private static String sanitizeHiddenSegment(String segment) {
        if (segment == null) return "";
        String trimmed = segment.trim().replaceAll("[\\x00-\\x1F/\\\\:*?\"<>|]", "");
        if (trimmed.isEmpty() || ".".equals(trimmed) || "..".equals(trimmed)) {
            return "";
        }
        return trimmed;
    }

    private static List<String> sanitizeHiddenSubpathSegments(String rawSubPath) {
        List<String> segs = new ArrayList<>();
        if (rawSubPath != null && !rawSubPath.trim().isEmpty()) {
            String[] parts = rawSubPath.replace('\\', '/').split("/");
            for (String part : parts) {
                String clean = sanitizeHiddenSegment(part);
                if (!clean.isEmpty()) {
                    segs.add(clean);
                }
            }
        }
        if (segs.isEmpty() || !".yapto".equals(segs.get(0))) {
            segs.add(0, ".yapto");
        }
        return segs;
    }

    private static boolean isSupportedAssetFilename(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        int dot = lower.lastIndexOf('.');
        if (dot <= 0) return false;
        String ext = lower.substring(dot + 1);
        return ext.equals("png")
            || ext.equals("jpg")
            || ext.equals("jpeg")
            || ext.equals("gif")
            || ext.equals("webp")
            || ext.equals("svg")
            || ext.equals("avif")
            || ext.equals("bmp")
            || ext.equals("ico")
            || ext.equals("pdf")
            || ext.equals("mp3")
            || ext.equals("wav")
            || ext.equals("ogg")
            || ext.equals("m4a")
            || ext.equals("mp4")
            || ext.equals("webm")
            || ext.equals("csv")
            || ext.equals("json");
    }

    private static String inferAssetMimeType(String name, String fallback) {
        String lower = name != null ? name.toLowerCase(Locale.US) : "";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".avif")) return "image/avif";
        if (lower.endsWith(".bmp")) return "image/bmp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".json")) return "application/json";
        return (fallback != null && !fallback.trim().isEmpty()) ? fallback : "application/octet-stream";
    }

    private byte[] readDocumentBytes(Uri uri, int maxBytes) {
        ContentResolver resolver = getContext().getContentResolver();
        try (InputStream is = resolver.openInputStream(uri)) {
            if (is == null) return null;
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] data = new byte[8192];
            int total = 0;
            int nRead;
            while ((nRead = is.read(data, 0, data.length)) != -1) {
                total += nRead;
                if (total > maxBytes) return null;
                buffer.write(data, 0, nRead);
            }
            return buffer.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    private void collectAssetFiles(DocumentFile dir, List<String> segments, JSArray out) {
        DocumentFile[] children = dir.listFiles();
        for (DocumentFile child : children) {
            String name = child.getName();
            if (name == null || name.isEmpty() || name.startsWith(".") || "node_modules".equals(name)) continue;

            if (child.isDirectory()) {
                if (segments.size() >= 6) continue;
                List<String> nextSegs = new ArrayList<>(segments);
                nextSegs.add(name);
                collectAssetFiles(child, nextSegs, out);
            } else if (child.isFile() && !isSupportedTextFilename(name) && isSupportedAssetFilename(name)) {
                long size = child.length();
                if (size > MAX_ASSET_BYTES) continue;
                JSObject obj = new JSObject();
                obj.put("name", name);
                obj.put("path", segments.isEmpty() ? "/" : "/" + String.join("/", segments));
                obj.put("size", size);
                obj.put("mimeType", inferAssetMimeType(name, child.getType()));
                obj.put("modifiedAt", child.lastModified() > 0 ? child.lastModified() : System.currentTimeMillis());
                out.put(obj);
            }
        }
    }

    @PluginMethod
    public void writeHiddenWorkspaceFile(PluginCall call) {
        String subPath = call.getString("subPath", "snapshots");
        String safeName = sanitizeHiddenSegment(call.getString("name", ""));
        String content = call.getString("content", "");
        if (safeName.isEmpty()) {
            JSObject res = new JSObject();
            res.put("ok", false);
            call.resolve(res);
            return;
        }
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null || !root.canWrite()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }

            DocumentFile targetDir = root;
            for (String seg : sanitizeHiddenSubpathSegments(subPath)) {
                DocumentFile next = targetDir.findFile(seg);
                if (next == null) {
                    next = targetDir.createDirectory(seg);
                }
                if (next == null || !next.isDirectory()) {
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
                }
                targetDir = next;
            }

            DocumentFile existing = targetDir.findFile(safeName);
            if (existing != null && existing.isDirectory()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }
            DocumentFile targetFile = existing != null ? existing : targetDir.createFile("application/json", safeName);
            if (targetFile == null) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }

            boolean ok = false;
            byte[] bytes = (content != null ? content : "").getBytes(StandardCharsets.UTF_8);
            ContentResolver resolver = getContext().getContentResolver();
            try (OutputStream os = resolver.openOutputStream(targetFile.getUri(), "wt")) {
                if (os != null) {
                    os.write(bytes);
                    os.flush();
                    ok = true;
                }
            } catch (Exception e) {
                try (OutputStream osFallback = resolver.openOutputStream(targetFile.getUri(), "w")) {
                    if (osFallback != null) {
                        osFallback.write(bytes);
                        osFallback.flush();
                        ok = true;
                    }
                } catch (Exception ignored) {
                    ok = false;
                }
            }
            JSObject res = new JSObject();
            res.put("ok", ok);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void readHiddenWorkspaceFile(PluginCall call) {
        String subPath = call.getString("subPath", "snapshots");
        String safeName = sanitizeHiddenSegment(call.getString("name", ""));
        if (safeName.isEmpty()) {
            JSObject res = new JSObject();
            res.put("found", false);
            call.resolve(res);
            return;
        }
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null) {
                JSObject res = new JSObject();
                res.put("found", false);
                call.resolve(res);
                return;
            }

            DocumentFile targetDir = root;
            for (String seg : sanitizeHiddenSubpathSegments(subPath)) {
                DocumentFile next = targetDir.findFile(seg);
                if (next == null || !next.isDirectory()) {
                    JSObject res = new JSObject();
                    res.put("found", false);
                    call.resolve(res);
                    return;
                }
                targetDir = next;
            }
            DocumentFile targetFile = targetDir.findFile(safeName);
            if (targetFile == null || !targetFile.isFile()) {
                JSObject res = new JSObject();
                res.put("found", false);
                call.resolve(res);
                return;
            }
            byte[] bytes = readDocumentBytes(targetFile.getUri(), MAX_HIDDEN_FILE_BYTES);
            if (bytes == null) {
                JSObject res = new JSObject();
                res.put("found", false);
                call.resolve(res);
                return;
            }
            JSObject res = new JSObject();
            res.put("found", true);
            res.put("content", new String(bytes, StandardCharsets.UTF_8));
            res.put("modifiedAt", targetFile.lastModified() > 0 ? targetFile.lastModified() : System.currentTimeMillis());
            call.resolve(res);
        });
    }

    @PluginMethod
    public void listHiddenWorkspaceFiles(PluginCall call) {
        String subPath = call.getString("subPath", "snapshots");
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            JSArray files = new JSArray();
            if (root != null) {
                DocumentFile targetDir = root;
                boolean valid = true;
                for (String seg : sanitizeHiddenSubpathSegments(subPath)) {
                    DocumentFile next = targetDir.findFile(seg);
                    if (next == null || !next.isDirectory()) {
                        valid = false;
                        break;
                    }
                    targetDir = next;
                }
                if (valid) {
                    String uriStr = QuickAddStore.getSafTreeUri(getContext());
                    boolean cursorOk = false;
                    if (uriStr != null && !uriStr.isEmpty()) {
                        try {
                            Uri treeUri = Uri.parse(uriStr);
                            String dirDocId = DocumentsContract.getDocumentId(targetDir.getUri());
                            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dirDocId);
                            try (Cursor cursor = getContext().getContentResolver().query(
                                childrenUri,
                                CHILD_DOC_PROJECTION,
                                null,
                                null,
                                null
                            )) {
                                if (cursor != null) {
                                    cursorOk = true;
                                    int nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                                    int mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                                    int sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
                                    int modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
                                    long now = System.currentTimeMillis();
                                    while (cursor.moveToNext()) {
                                        String name = nameIdx >= 0 ? cursor.getString(nameIdx) : null;
                                        String mime = mimeIdx >= 0 ? cursor.getString(mimeIdx) : null;
                                        if (name != null && !DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                                            JSObject item = new JSObject();
                                            item.put("name", name);
                                            item.put("size", (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) ? cursor.getLong(sizeIdx) : 0L);
                                            long mod = (modIdx >= 0 && !cursor.isNull(modIdx)) ? cursor.getLong(modIdx) : 0L;
                                            item.put("modifiedAt", mod > 0 ? mod : now);
                                            files.put(item);
                                        }
                                    }
                                }
                            }
                        } catch (Exception ignored) {
                            cursorOk = false;
                        }
                    }
                    if (!cursorOk) {
                        for (DocumentFile child : targetDir.listFiles()) {
                            String name = child.getName();
                            if (name != null && child.isFile()) {
                                JSObject item = new JSObject();
                                item.put("name", name);
                                item.put("size", child.length());
                                item.put("modifiedAt", child.lastModified() > 0 ? child.lastModified() : System.currentTimeMillis());
                                files.put(item);
                            }
                        }
                    }
                }
            }
            JSObject res = new JSObject();
            res.put("files", files);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void deleteHiddenWorkspaceFile(PluginCall call) {
        String subPath = call.getString("subPath", "snapshots");
        String safeName = sanitizeHiddenSegment(call.getString("name", ""));
        if (safeName.isEmpty()) {
            JSObject res = new JSObject();
            res.put("ok", false);
            call.resolve(res);
            return;
        }
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null || !root.canWrite()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }
            DocumentFile targetDir = root;
            for (String seg : sanitizeHiddenSubpathSegments(subPath)) {
                DocumentFile next = targetDir.findFile(seg);
                if (next == null || !next.isDirectory()) {
                    JSObject res = new JSObject();
                    res.put("ok", true);
                    call.resolve(res);
                    return;
                }
                targetDir = next;
            }
            DocumentFile targetFile = targetDir.findFile(safeName);
            boolean ok = targetFile == null || (!targetFile.isDirectory() && targetFile.delete());
            JSObject res = new JSObject();
            res.put("ok", ok);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void listWorkspaceAssetFiles(PluginCall call) {
        ioExecutor.execute(() -> {
            SafTreeProbe probe = inspectSafFolderWithRetry();
            JSArray assets = new JSArray();
            if (probe.configured && probe.accessible && probe.treeUri != null) {
                scanSafTreeFast(probe.treeUri, probe.rootDocumentId, null, assets);
            }
            JSObject res = new JSObject();
            res.put("assets", assets);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void readWorkspaceAssetBase64(PluginCall call) {
        String rawPath = call.getString("path", "/");
        String rawName = call.getString("name", "");
        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null) {
                JSObject res = new JSObject();
                res.put("found", false);
                call.resolve(res);
                return;
            }
            DocumentFile target = findNoteDocument(root, rawPath, rawName);
            if (target == null || !target.isFile()) {
                JSObject res = new JSObject();
                res.put("found", false);
                call.resolve(res);
                return;
            }
            byte[] bytes = readDocumentBytes(target.getUri(), MAX_ASSET_BYTES);
            if (bytes == null) {
                JSObject res = new JSObject();
                res.put("found", false);
                call.resolve(res);
                return;
            }
            JSObject res = new JSObject();
            res.put("found", true);
            res.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
            res.put("mimeType", inferAssetMimeType(rawName, target.getType()));
            call.resolve(res);
        });
    }

    @PluginMethod
    public void writeWorkspaceAssetBase64(PluginCall call) {
        String rawPath = call.getString("path", "/assets");
        String safeName = sanitizeSegment(call.getString("name", ""));
        String base64 = call.getString("base64", "");
        String mimeType = inferAssetMimeType(safeName, call.getString("mimeType", "application/octet-stream"));
        if (safeName.isEmpty() || base64 == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            call.resolve(res);
            return;
        }

        ioExecutor.execute(() -> {
            DocumentFile root = resolveConfiguredRoot();
            if (root == null || !root.canWrite()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }

            byte[] decoded;
            try {
                decoded = Base64.decode(base64, Base64.DEFAULT);
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }
            if (decoded.length > MAX_ASSET_BYTES) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }

            DocumentFile targetDir = root;
            for (String seg : sanitizeFolderSegments(rawPath)) {
                DocumentFile next = targetDir.findFile(seg);
                if (next == null) {
                    next = targetDir.createDirectory(seg);
                }
                if (next == null || !next.isDirectory()) {
                    JSObject res = new JSObject();
                    res.put("ok", false);
                    call.resolve(res);
                    return;
                }
                targetDir = next;
            }

            DocumentFile existing = targetDir.findFile(safeName);
            if (existing != null && existing.isDirectory()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }
            DocumentFile targetFile = existing != null ? existing : targetDir.createFile(mimeType, safeName);
            if (targetFile == null) {
                JSObject res = new JSObject();
                res.put("ok", false);
                call.resolve(res);
                return;
            }

            boolean ok = false;
            ContentResolver resolver = getContext().getContentResolver();
            try (OutputStream os = resolver.openOutputStream(targetFile.getUri(), "wt")) {
                if (os != null) {
                    os.write(decoded);
                    os.flush();
                    ok = true;
                }
            } catch (Exception e) {
                try (OutputStream osFallback = resolver.openOutputStream(targetFile.getUri(), "w")) {
                    if (osFallback != null) {
                        osFallback.write(decoded);
                        osFallback.flush();
                        ok = true;
                    }
                } catch (Exception ignored) {
                    ok = false;
                }
            }

            JSObject res = new JSObject();
            res.put("ok", ok);
            call.resolve(res);
        });
    }

    @SuppressWarnings("deprecation")
    @PluginMethod
    public void getAppSigningSha1(PluginCall call) {
        JSObject res = new JSObject();
        String pkgName = getContext().getPackageName();
        res.put("packageName", pkgName);
        res.put("sha1", readAppSigningFingerprint("SHA1"));
        res.put("sha256", readAppSigningFingerprint("SHA-256"));
        try {
            PackageInfo pkgInfo = getContext().getPackageManager().getPackageInfo(pkgName, 0);
            if (pkgInfo != null) {
                res.put("versionName", pkgInfo.versionName != null ? pkgInfo.versionName : "");
                long vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pkgInfo.getLongVersionCode()
                    : pkgInfo.versionCode;
                res.put("versionCode", vCode);
            }
        } catch (Exception ignored) {
        }
        call.resolve(res);
    }

    @SuppressWarnings("deprecation")
    private String readAppSigningFingerprint(String algorithm) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String pkgName = getContext().getPackageName();
            byte[] certBytes = null;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo pkgInfo = pm.getPackageInfo(pkgName, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo signingInfo = pkgInfo.signingInfo;
                if (signingInfo != null) {
                    Signature[] sigs = signingInfo.hasMultipleSigners()
                        ? signingInfo.getApkContentsSigners()
                        : signingInfo.getSigningCertificateHistory();
                    if (sigs != null && sigs.length > 0) {
                        certBytes = sigs[0].toByteArray();
                    }
                }
            } else {
                PackageInfo pkgInfo = pm.getPackageInfo(pkgName, PackageManager.GET_SIGNATURES);
                if (pkgInfo.signatures != null && pkgInfo.signatures.length > 0) {
                    certBytes = pkgInfo.signatures[0].toByteArray();
                }
            }

            if (certBytes == null) return "";
            MessageDigest md = MessageDigest.getInstance(algorithm);
            byte[] digest = md.digest(certBytes);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format(Locale.US, "%02X", digest[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    @PluginMethod
    public void startGitHubDeviceFlow(PluginCall call) {
        String clientId = call.getString("clientId", "").trim();
        String scope = call.getString("scope", "repo read:user user:email").trim();
        if (clientId.isEmpty()) {
            call.reject("Missing GitHub OAuth Client ID.");
            return;
        }

        networkExecutor.execute(() -> {
            try {
                String body = "client_id=" + URLEncoder.encode(clientId, "UTF-8")
                    + "&scope=" + URLEncoder.encode(scope, "UTF-8");
                JSONObject json = postFormJson("https://github.com/login/device/code", body);
                JSObject res = JSObject.fromJSONObject(json);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unable to start GitHub Device Flow.");
            }
        });
    }

    @PluginMethod
    public void pollGitHubDeviceToken(PluginCall call) {
        String clientId = call.getString("clientId", "").trim();
        String deviceCode = call.getString("deviceCode", "").trim();
        if (clientId.isEmpty() || deviceCode.isEmpty()) {
            call.reject("Missing GitHub clientId or deviceCode.");
            return;
        }

        networkExecutor.execute(() -> {
            try {
                String body = "client_id=" + URLEncoder.encode(clientId, "UTF-8")
                    + "&device_code=" + URLEncoder.encode(deviceCode, "UTF-8")
                    + "&grant_type=" + URLEncoder.encode("urn:ietf:params:oauth:grant-type:device_code", "UTF-8");
                JSONObject json = postFormJson("https://github.com/login/oauth/access_token", body);
                JSObject res = JSObject.fromJSONObject(json);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unable to poll GitHub Device Flow token.");
            }
        });
    }

    private static JSONObject postFormJson(String urlString, String formBody) throws Exception {
        URL url = new URL(urlString);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        conn.setRequestProperty("User-Agent", "YAPTO-Android");

        byte[] payload = formBody.getBytes(StandardCharsets.UTF_8);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(payload);
            os.flush();
        }

        int status = conn.getResponseCode();
        InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        StringBuilder responseText = new StringBuilder();
        if (stream != null) {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    responseText.append(line);
                }
            }
        }
        conn.disconnect();

        String raw = responseText.toString().trim();
        if (raw.isEmpty()) {
            throw new Exception("Remote OAuth endpoint returned empty response (HTTP " + status + ").");
        }
        return new JSONObject(raw);
    }

    public void dispatchNativeBackPressed() {
        notifyListeners("nativeBackPressed", new JSObject(), true);
    }

    @PluginMethod
    public void setSystemBarStyle(PluginCall call) {
        String backgroundColor = call.getString("backgroundColor", "#21252b");
        boolean isLight = Boolean.TRUE.equals(call.getBoolean("isLight", false));
        AppCompatActivity activity = getActivity();
        if (activity instanceof MainActivity) {
            activity.runOnUiThread(() -> {
                ((MainActivity) activity).applySystemBarAppearance(backgroundColor, isLight);
                call.resolve();
            });
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void setPredictiveBackState(PluginCall call) {
        boolean canHandleBack = Boolean.TRUE.equals(call.getBoolean("canHandleBack", false));
        AppCompatActivity activity = getActivity();
        if (activity instanceof MainActivity) {
            activity.runOnUiThread(() -> {
                ((MainActivity) activity).setPredictiveBackEnabled(canHandleBack);
                call.resolve();
            });
            return;
        }
        call.resolve();
    }

    private String resolveCalendarPermissionStatus() {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_CALENDAR)
            == PackageManager.PERMISSION_GRANTED) {
            return "granted";
        }
        PermissionState state = getPermissionState("calendar");
        if (state == PermissionState.DENIED) {
            return "denied";
        }
        return "default";
    }

    @PluginMethod
    public void checkCalendarPermission(PluginCall call) {
        String perm = resolveCalendarPermissionStatus();
        JSObject res = new JSObject();
        res.put("permission", perm);
        res.put("granted", "granted".equals(perm));
        call.resolve(res);
    }

    @PluginMethod
    public void requestCalendarPermission(PluginCall call) {
        String current = resolveCalendarPermissionStatus();
        if ("granted".equals(current)) {
            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("permission", "granted");
            call.resolve(res);
            return;
        }
        requestPermissionForAlias("calendar", call, "calendarPermissionCallback");
    }

    @PermissionCallback
    private void calendarPermissionCallback(PluginCall call) {
        String perm = resolveCalendarPermissionStatus();
        JSObject res = new JSObject();
        res.put("ok", "granted".equals(perm));
        res.put("permission", perm);
        call.resolve(res);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("ok", false);
            call.resolve(res);
        }
    }

    private static String formatColorHex(int colorInt) {
        return String.format(Locale.US, "#%06X", (0xFFFFFF & colorInt));
    }

    @PluginMethod
    public void listDeviceCalendars(PluginCall call) {
        if (!"granted".equals(resolveCalendarPermissionStatus())) {
            JSObject res = new JSObject();
            res.put("permissionDenied", true);
            res.put("calendars", new JSArray());
            call.resolve(res);
            return;
        }

        networkExecutor.execute(() -> {
            JSArray calendars = new JSArray();
            String[] projection = new String[] {
                CalendarContract.Calendars._ID,
                CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
                CalendarContract.Calendars.ACCOUNT_NAME,
                CalendarContract.Calendars.CALENDAR_COLOR,
                CalendarContract.Calendars.VISIBLE,
                CalendarContract.Calendars.IS_PRIMARY
            };

            ContentResolver resolver = getContext().getContentResolver();
            try (Cursor cursor = resolver.query(
                CalendarContract.Calendars.CONTENT_URI,
                projection,
                CalendarContract.Calendars.DELETED + " = 0",
                null,
                CalendarContract.Calendars.IS_PRIMARY + " DESC, " + CalendarContract.Calendars.CALENDAR_DISPLAY_NAME + " ASC"
            )) {
                if (cursor != null) {
                    while (cursor.moveToNext()) {
                        long id = cursor.getLong(0);
                        String displayName = QuickAddStore.sanitizeSingleLine(cursor.getString(1));
                        String accountName = QuickAddStore.sanitizeSingleLine(cursor.getString(2));
                        int color = cursor.isNull(3) ? 0x38BDF8 : cursor.getInt(3);
                        boolean visible = cursor.getInt(4) == 1;
                        boolean isPrimary = cursor.getInt(5) == 1;
                        if (!visible) continue;

                        JSObject item = new JSObject();
                        item.put("id", String.valueOf(id));
                        item.put("name", displayName.isEmpty() ? "Calendar" : displayName);
                        item.put("accountName", accountName);
                        item.put("color", formatColorHex(color));
                        item.put("isPrimary", isPrimary);
                        calendars.put(item);
                    }
                }
                JSObject res = new JSObject();
                res.put("permissionDenied", false);
                res.put("calendars", calendars);
                call.resolve(res);
            } catch (SecurityException se) {
                JSObject res = new JSObject();
                res.put("permissionDenied", true);
                res.put("calendars", new JSArray());
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unable to read device calendars.");
            }
        });
    }

    private static Long resolveCallEpochMs(PluginCall call, String key) {
        if (call == null || call.getData() == null) {
            return null;
        }
        Object raw = call.getData().opt(key);
        if (raw == null || raw == JSONObject.NULL) {
            return null;
        }
        if (raw instanceof Number) {
            double val = ((Number) raw).doubleValue();
            if (!Double.isFinite(val)) {
                return null;
            }
            return ((Number) raw).longValue();
        }
        if (raw instanceof String) {
            String trimmed = ((String) raw).trim();
            if (trimmed.isEmpty()) {
                return null;
            }
            try {
                double parsed = Double.parseDouble(trimmed);
                if (!Double.isFinite(parsed)) {
                    return null;
                }
                return (long) parsed;
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    @PluginMethod
    public void getCalendarEventsForRange(PluginCall call) {
        if (!"granted".equals(resolveCalendarPermissionStatus())) {
            JSObject res = new JSObject();
            res.put("permissionDenied", true);
            res.put("events", new JSArray());
            call.resolve(res);
            return;
        }

        Long startObj = resolveCallEpochMs(call, "startMs");
        Long endObj = resolveCallEpochMs(call, "endMs");
        if (startObj == null || endObj == null) {
            call.reject("Missing startMs or endMs.");
            return;
        }
        long startMs = startObj;
        long endMs = endObj;
        String targetIsoDate = call.getString("targetIsoDate", "").trim();

        networkExecutor.execute(() -> {
            JSArray events = new JSArray();
            long padMs = 24L * 60L * 60L * 1000L;
            long queryStart = startMs - padMs;
            long queryEnd = endMs + padMs;

            Uri.Builder builder = CalendarContract.Instances.CONTENT_URI.buildUpon();
            ContentUris.appendId(builder, queryStart);
            ContentUris.appendId(builder, queryEnd);

            String[] projection = new String[] {
                CalendarContract.Instances.EVENT_ID,
                CalendarContract.Instances.TITLE,
                CalendarContract.Instances.BEGIN,
                CalendarContract.Instances.END,
                CalendarContract.Instances.ALL_DAY,
                CalendarContract.Instances.EVENT_LOCATION,
                CalendarContract.Instances.CALENDAR_ID,
                CalendarContract.Instances.CALENDAR_DISPLAY_NAME,
                CalendarContract.Instances.CALENDAR_COLOR,
                CalendarContract.Instances.DISPLAY_COLOR,
                CalendarContract.Instances.STATUS
            };

            SimpleDateFormat utcDateFormat = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            utcDateFormat.setTimeZone(TimeZone.getTimeZone("UTC"));

            ContentResolver resolver = getContext().getContentResolver();
            try (Cursor cursor = resolver.query(
                builder.build(),
                projection,
                CalendarContract.Instances.VISIBLE + " = 1",
                null,
                CalendarContract.Instances.ALL_DAY + " DESC, " + CalendarContract.Instances.BEGIN + " ASC"
            )) {
                if (cursor != null) {
                    while (cursor.moveToNext()) {
                        int status = cursor.isNull(10) ? CalendarContract.Events.STATUS_CONFIRMED : cursor.getInt(10);
                        if (status == CalendarContract.Events.STATUS_CANCELED) {
                            continue;
                        }

                        long eventId = cursor.getLong(0);
                        String rawTitle = QuickAddStore.sanitizeSingleLine(cursor.getString(1));
                        long beginMs = cursor.getLong(2);
                        long instanceEndMs = cursor.getLong(3);
                        boolean isAllDay = cursor.getInt(4) == 1;
                        String location = QuickAddStore.sanitizeSingleLine(cursor.getString(5));
                        long calendarId = cursor.getLong(6);
                        String calendarName = QuickAddStore.sanitizeSingleLine(cursor.getString(7));
                        int calColor = !cursor.isNull(9)
                            ? cursor.getInt(9)
                            : (!cursor.isNull(8) ? cursor.getInt(8) : 0x38BDF8);

                        if (isAllDay) {
                            if (!targetIsoDate.isEmpty()) {
                                String startUtc = utcDateFormat.format(new Date(beginMs));
                                long inclusiveEndMs = instanceEndMs > beginMs ? (instanceEndMs - 1L) : beginMs;
                                String inclusiveEndUtc = utcDateFormat.format(new Date(inclusiveEndMs));
                                boolean inSpan = startUtc.compareTo(targetIsoDate) <= 0
                                    && targetIsoDate.compareTo(inclusiveEndUtc) <= 0;
                                if (!inSpan) {
                                    continue;
                                }
                            } else if (!(beginMs < endMs && instanceEndMs > startMs)) {
                                continue;
                            }
                        } else {
                            boolean overlaps = (beginMs < endMs) && (instanceEndMs > startMs || beginMs >= startMs);
                            if (!overlaps) {
                                continue;
                            }
                        }

                        JSObject item = new JSObject();
                        item.put("id", eventId + "_" + beginMs);
                        item.put("eventId", String.valueOf(eventId));
                        item.put("calendarId", String.valueOf(calendarId));
                        item.put("calendarName", calendarName.isEmpty() ? "Calendar" : calendarName);
                        item.put("calendarColor", formatColorHex(calColor));
                        item.put("title", rawTitle.isEmpty() ? "(Untitled event)" : rawTitle);
                        item.put("startMs", beginMs);
                        item.put("endMs", instanceEndMs);
                        item.put("isAllDay", isAllDay);
                        item.put("location", location);
                        events.put(item);
                    }
                }
                JSObject res = new JSObject();
                res.put("permissionDenied", false);
                res.put("events", events);
                call.resolve(res);
            } catch (SecurityException se) {
                JSObject res = new JSObject();
                res.put("permissionDenied", true);
                res.put("events", new JSArray());
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unable to read calendar events.");
            }
        });
    }

    @PluginMethod
    public void insertCalendarEvent(PluginCall call) {
        String title = call.getString("title", "");
        String description = call.getString("description", "");
        String location = call.getString("location", "");
        Long startObj = resolveCallEpochMs(call, "startMs");
        Long endObj = resolveCallEpochMs(call, "endMs");
        long startMs = startObj != null ? startObj : System.currentTimeMillis();
        long endMs = endObj != null ? endObj : (startMs + 3600000L);
        boolean isAllDay = Boolean.TRUE.equals(call.getBoolean("isAllDay", false));

        if (endMs < startMs) {
            endMs = startMs + 3600000L;
        }

        Intent intent = new Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, title != null ? title : "")
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, startMs)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, endMs)
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, isAllDay);

        if (description != null && !description.trim().isEmpty()) {
            intent.putExtra(CalendarContract.Events.DESCRIPTION, description);
        }
        if (location != null && !location.trim().isEmpty()) {
            intent.putExtra(CalendarContract.Events.EVENT_LOCATION, location);
        }

        try {
            Activity activity = getActivity();
            if (activity != null) {
                activity.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (ActivityNotFoundException ane) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("noCalendarApp", true);
            res.put("error", "No calendar app is installed on this device.");
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Unable to open calendar app.");
            call.resolve(res);
        }
    }

    @PluginMethod
    public void openCalendarEvent(PluginCall call) {
        String rawEventId = call.getString("eventId", "").trim();
        Long startObj = resolveCallEpochMs(call, "startMs");
        Long endObj = resolveCallEpochMs(call, "endMs");
        long startMs = startObj != null ? startObj : System.currentTimeMillis();
        long endMs = endObj != null && endObj >= startMs ? endObj : startMs;

        Long parsedEventId = null;
        if (!rawEventId.isEmpty()) {
            try {
                long candidate = Long.parseLong(rawEventId);
                if (candidate > 0L) {
                    parsedEventId = candidate;
                }
            } catch (NumberFormatException ignored) {
                parsedEventId = null;
            }
        }

        Intent intent = null;
        if (parsedEventId != null) {
            Uri eventUri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, parsedEventId);
            intent = new Intent(Intent.ACTION_VIEW)
                .setData(eventUri)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, startMs)
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, endMs);
        } else {
            Uri.Builder timeBuilder = CalendarContract.CONTENT_URI.buildUpon().appendPath("time");
            ContentUris.appendId(timeBuilder, startMs);
            intent = new Intent(Intent.ACTION_VIEW).setData(timeBuilder.build());
        }

        try {
            Activity activity = getActivity();
            if (activity != null) {
                activity.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        } catch (ActivityNotFoundException ane) {
            if (parsedEventId != null) {
                // Retry once at the event's timestamp in case the device calendar cannot resolve the event URI directly
                try {
                    Uri.Builder fallbackBuilder = CalendarContract.CONTENT_URI.buildUpon().appendPath("time");
                    ContentUris.appendId(fallbackBuilder, startMs);
                    Intent fallbackIntent = new Intent(Intent.ACTION_VIEW).setData(fallbackBuilder.build());
                    Activity activity = getActivity();
                    if (activity != null) {
                        activity.startActivity(fallbackIntent);
                    } else {
                        fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(fallbackIntent);
                    }
                    JSObject res = new JSObject();
                    res.put("ok", true);
                    call.resolve(res);
                    return;
                } catch (Exception ignored) {
                    // Fall through to noCalendarApp error below
                }
            }
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("noCalendarApp", true);
            res.put("error", "No calendar app is installed on this device.");
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Unable to open calendar event.");
            call.resolve(res);
        }
    }

    private static final String[][] LAUNCHER_ALIASES = new String[][] {
        { "default", "app.yapto.notes.LauncherDefault" },
        { "line-auto", "app.yapto.notes.LauncherLineAuto" },
        { "line-light", "app.yapto.notes.LauncherLineLight" },
        { "line-dark", "app.yapto.notes.LauncherLineDark" },
    };

    private String resolveAliasClassForIconId(String iconId) {
        if (iconId == null) return null;
        String normalized = iconId.trim().toLowerCase(Locale.US);
        for (String[] pair : LAUNCHER_ALIASES) {
            if (pair[0].equals(normalized)) {
                return pair[1];
            }
        }
        return null;
    }

    @PluginMethod
    public void getLauncherIcon(PluginCall call) {
        try {
            Context context = getContext();
            PackageManager pm = context.getPackageManager();
            String pkg = context.getPackageName();

            String activeId = "default";
            for (String[] pair : LAUNCHER_ALIASES) {
                if ("default".equals(pair[0])) continue;
                int state = pm.getComponentEnabledSetting(new ComponentName(pkg, pair[1]));
                if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                    activeId = pair[0];
                    break;
                }
            }

            if ("default".equals(activeId)) {
                ComponentName defaultAlias = new ComponentName(pkg, LAUNCHER_ALIASES[0][1]);
                if (pm.getComponentEnabledSetting(defaultAlias) == PackageManager.COMPONENT_ENABLED_STATE_DISABLED) {
                    pm.setComponentEnabledSetting(
                        defaultAlias,
                        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                        PackageManager.DONT_KILL_APP
                    );
                }
            }

            JSObject res = new JSObject();
            res.put("supported", true);
            res.put("iconId", activeId);
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("supported", false);
            res.put("iconId", "default");
            call.resolve(res);
        }
    }

    @PluginMethod
    public void setLauncherIcon(PluginCall call) {
        String iconId = call.getString("iconId", "default");
        String targetAlias = resolveAliasClassForIconId(iconId);
        if (targetAlias == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Unsupported launcher icon preset.");
            call.resolve(res);
            return;
        }

        try {
            Context context = getContext();
            PackageManager pm = context.getPackageManager();
            String pkg = context.getPackageName();

            // Enable target alias first so the app always retains an active launcher entry
            pm.setComponentEnabledSetting(
                new ComponentName(pkg, targetAlias),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            );

            for (String[] pair : LAUNCHER_ALIASES) {
                if (!pair[1].equals(targetAlias)) {
                    pm.setComponentEnabledSetting(
                        new ComponentName(pkg, pair[1]),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                    );
                }
            }

            JSObject res = new JSObject();
            res.put("ok", true);
            res.put("iconId", iconId.trim().toLowerCase(Locale.US));
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Unable to update launcher icon.");
            call.resolve(res);
        }
    }

    @PluginMethod
    public void isPinShortcutSupported(PluginCall call) {
        try {
            boolean supported = ShortcutManagerCompat.isRequestPinShortcutSupported(getContext());
            JSObject res = new JSObject();
            res.put("supported", supported);
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("supported", false);
            call.resolve(res);
        }
    }

    @PluginMethod
    public void pinLauncherShortcut(PluginCall call) {
        String shortcutType = call.getString("shortcutType", "app");
        String safeType = shortcutType != null ? shortcutType.trim().toLowerCase(Locale.US) : "app";
        String rawIconId = call.getString("iconId", "default");
        String normalizedId = rawIconId != null ? rawIconId.trim().toLowerCase(Locale.US) : "default";
        if (resolveAliasClassForIconId(normalizedId) == null) {
            normalizedId = "default";
        }

        try {
            Context context = getContext();
            if (!ShortcutManagerCompat.isRequestPinShortcutSupported(context)) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", "Your home screen launcher does not support pinned shortcuts.");
                call.resolve(res);
                return;
            }

            String pkg = context.getPackageName();
            int resId = 0;
            if ("line-auto".equals(normalizedId)) {
                resId = context.getResources().getIdentifier("ic_launcher_line_auto", "drawable", pkg);
            } else if ("line-light".equals(normalizedId)) {
                resId = context.getResources().getIdentifier("ic_launcher_line_light", "drawable", pkg);
            } else if ("line-dark".equals(normalizedId)) {
                resId = context.getResources().getIdentifier("ic_launcher_line_dark", "drawable", pkg);
            } else {
                resId = context.getResources().getIdentifier("ic_launcher_color_badge", "drawable", pkg);
                if (resId == 0) {
                    resId = context.getResources().getIdentifier("ic_launcher", "mipmap", pkg);
                }
            }

            IconCompat shortcutIcon = null;
            if (resId != 0) {
                Drawable drawable = ContextCompat.getDrawable(context, resId);
                if (drawable != null) {
                    int size = 192;
                    Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                    Canvas canvas = new Canvas(bitmap);
                    drawable.setBounds(0, 0, size, size);
                    drawable.draw(canvas);
                    shortcutIcon = IconCompat.createWithBitmap(bitmap);
                }
            }
            if (shortcutIcon == null) {
                shortcutIcon = IconCompat.createWithResource(context, context.getApplicationInfo().icon);
            }

            Intent launchIntent = new Intent(context, MainActivity.class);
            String finalShortcutId;
            String finalShortLabel;
            String finalLongLabel;

            if ("daily-notes".equals(safeType) || "note".equals(safeType) || "saved_filter".equals(safeType)) {
                String requestedId = QuickAddStore.sanitizeSingleLine(call.getString("shortcutId", ""));
                String requestedShort = QuickAddStore.sanitizeSingleLine(call.getString("shortLabel", ""));
                String requestedLong = QuickAddStore.sanitizeSingleLine(call.getString("longLabel", ""));
                if (requestedId.isEmpty()) {
                    requestedId = "yapto_" + safeType + "_" + System.currentTimeMillis();
                }
                finalShortcutId = requestedId;

                if ("daily-notes".equals(safeType)) {
                    finalShortLabel = requestedShort.isEmpty() ? "Daily Notes" : requestedShort;
                    finalLongLabel = requestedLong.isEmpty() ? "Open Daily Notes" : requestedLong;
                    launchIntent.putExtra(EXTRA_SHORTCUT_ACTION, "daily-notes");
                } else if ("note".equals(safeType)) {
                    String relativePath = call.getString("relativePath", "");
                    if (relativePath == null || relativePath.trim().isEmpty()) {
                        JSObject res = new JSObject();
                        res.put("ok", false);
                        res.put("error", "Missing note path for shortcut.");
                        call.resolve(res);
                        return;
                    }
                    finalShortLabel = requestedShort.isEmpty() ? "Note" : requestedShort;
                    finalLongLabel = requestedLong.isEmpty() ? ("Open " + finalShortLabel) : requestedLong;
                    JSONObject payloadObj = new JSONObject();
                    payloadObj.put("relativePath", relativePath.trim());
                    launchIntent.putExtra(EXTRA_SHORTCUT_ACTION, "open-note");
                    launchIntent.putExtra(EXTRA_SHORTCUT_PAYLOAD, payloadObj.toString());
                } else {
                    String presetId = call.getString("presetId", "");
                    if (presetId == null || presetId.trim().isEmpty()) {
                        JSObject res = new JSObject();
                        res.put("ok", false);
                        res.put("error", "Missing saved filter preset ID.");
                        call.resolve(res);
                        return;
                    }
                    finalShortLabel = requestedShort.isEmpty() ? "Saved View" : requestedShort;
                    finalLongLabel = requestedLong.isEmpty() ? ("Open " + finalShortLabel) : requestedLong;
                    JSONObject payloadObj = new JSONObject();
                    payloadObj.put("presetId", presetId.trim());
                    launchIntent.putExtra(EXTRA_SHORTCUT_ACTION, "saved-filter");
                    launchIntent.putExtra(EXTRA_SHORTCUT_PAYLOAD, payloadObj.toString());
                }

                launchIntent.setAction(Intent.ACTION_VIEW);
                launchIntent.setData(Uri.parse("yapto-shortcut://" + Uri.encode(finalShortcutId)));
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            } else {
                finalShortcutId = "yapto_home_shortcut_" + normalizedId;
                finalShortLabel = "YAPTO";
                finalLongLabel = "Open YAPTO";
                launchIntent.setAction(Intent.ACTION_MAIN);
                launchIntent.addCategory(Intent.CATEGORY_DEFAULT);
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            }

            ShortcutInfoCompat shortcut = new ShortcutInfoCompat.Builder(context, finalShortcutId)
                .setShortLabel(finalShortLabel)
                .setLongLabel(finalLongLabel)
                .setIcon(shortcutIcon)
                .setIntent(launchIntent)
                .build();

            boolean requested = ShortcutManagerCompat.requestPinShortcut(context, shortcut, null);
            JSObject res = new JSObject();
            res.put("ok", requested);
            if (!requested) {
                res.put("error", "Launcher rejected the pinned shortcut request.");
            }
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Unable to pin home screen shortcut.");
            call.resolve(res);
        }
    }

    @PluginMethod
    public void syncTodayWidgetSnapshot(PluginCall call) {
        JSObject snapshotObj = call.getObject("snapshot");
        if (snapshotObj == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Missing widget snapshot.");
            call.resolve(res);
            return;
        }
        TodayWidgetStore.saveSnapshotJson(getContext(), snapshotObj.toString());
        TodayWidgetProvider.refreshAllWidgets(getContext());
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void drainPendingWidgetActions(PluginCall call) {
        JSONArray raw = TodayWidgetStore.drainPendingActions(getContext());
        JSArray arr = new JSArray();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject obj = raw.optJSONObject(i);
            if (obj != null) {
                try {
                    arr.put(JSObject.fromJSONObject(obj));
                } catch (JSONException ignored) {
                }
            }
        }
        JSObject res = new JSObject();
        res.put("actions", arr);
        call.resolve(res);
    }

    @PluginMethod
    public void isPinWidgetSupported(PluginCall call) {
        boolean supported = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
                supported = manager != null && manager.isRequestPinAppWidgetSupported();
            } catch (Exception ignored) {
                supported = false;
            }
        }
        JSObject res = new JSObject();
        res.put("supported", supported);
        call.resolve(res);
    }

    @PluginMethod
    public void requestPinTodayWidget(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Pinning widgets from inside an app requires Android 8.0 or newer.");
            call.resolve(res);
            return;
        }
        try {
            Context context = getContext();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager == null || !manager.isRequestPinAppWidgetSupported()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("error", "Your home screen launcher does not support pinned widgets.");
                call.resolve(res);
                return;
            }
            ComponentName provider = new ComponentName(context, TodayWidgetProvider.class);
            boolean requested = manager.requestPinAppWidget(provider, null, null);
            JSObject res = new JSObject();
            res.put("ok", requested);
            if (!requested) {
                res.put("error", "Launcher declined the widget pin request.");
            }
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Unable to pin home screen widget.");
            call.resolve(res);
        }
    }
}
