package app.yapto.notes;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "YaptoNative",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        )
    }
)
public class YaptoNativePlugin extends Plugin {
    public static final String EXTRA_SHORTCUT_ACTION = "yapto_shortcut_action";
    private static final String EXTRA_INTENT_CONSUMED = "yapto_intent_consumed";
    private static final int MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
    private BroadcastReceiver queueReceiver;
    private final ExecutorService networkExecutor = Executors.newCachedThreadPool();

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
            String rawText = intent.getStringExtra(Intent.EXTRA_TEXT);
            String rawSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            String combined = buildShareCaptureText(rawSubject, rawText);
            if (!combined.isEmpty()) {
                intent.putExtra(EXTRA_INTENT_CONSUMED, true);
                QuickAddStore.setPendingShareText(getContext(), combined);
                if (emitEvents) {
                    JSObject payload = new JSObject();
                    payload.put("text", combined);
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

        if (intent.hasExtra(EXTRA_SHORTCUT_ACTION)) {
            String shortcutAction = QuickAddStore.sanitizeSingleLine(intent.getStringExtra(EXTRA_SHORTCUT_ACTION));
            if (!shortcutAction.isEmpty()) {
                intent.putExtra(EXTRA_INTENT_CONSUMED, true);
                QuickAddStore.setPendingShortcutAction(getContext(), shortcutAction);
                if (emitEvents) {
                    JSObject payload = new JSObject();
                    payload.put("action", shortcutAction);
                    notifyListeners("shortcutActionRequested", payload, true);
                }
            }
        }
    }

    private static String buildShareCaptureText(String subject, String text) {
        String cleanBody = QuickAddStore.sanitizeSingleLine(text);
        String cleanSubj = QuickAddStore.sanitizeSingleLine(subject);
        if (cleanBody.isEmpty()) return cleanSubj;
        if (cleanSubj.isEmpty()) return cleanBody;
        if (cleanBody.toLowerCase().contains(cleanSubj.toLowerCase())) {
            return cleanBody;
        }
        return cleanSubj + " — " + cleanBody;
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
        String shareText = QuickAddStore.consumePendingShareText(getContext());
        boolean openQuickCapture = QuickAddStore.consumePendingOpenQuickCapture(getContext());
        int openDailyLine = ReminderStore.consumePendingOpenDailyLine(getContext());
        String openDailyReminderId = ReminderStore.consumePendingOpenDailyReminderId(getContext());
        String shortcutAction = QuickAddStore.consumePendingShortcutAction(getContext());
        JSObject res = new JSObject();
        res.put("shareText", shareText);
        res.put("openQuickCapture", openQuickCapture);
        if (openDailyLine >= 0) {
            res.put("openDailyLine", openDailyLine);
            res.put("openDailyReminderId", openDailyReminderId);
        }
        if (!shortcutAction.isEmpty()) {
            res.put("shortcutAction", shortcutAction);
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

    @PluginMethod
    public void getStorageFolderInfo(PluginCall call) {
        String uriStr = QuickAddStore.getSafTreeUri(getContext());
        String storedLabel = QuickAddStore.getSafTreeLabel(getContext());
        JSObject res = new JSObject();
        if (uriStr == null || uriStr.isEmpty()) {
            res.put("configured", false);
            res.put("accessible", false);
            call.resolve(res);
            return;
        }

        DocumentFile root = DocumentFile.fromTreeUri(getContext(), Uri.parse(uriStr));
        boolean accessible = root != null && root.exists() && root.isDirectory() && root.canWrite();
        res.put("configured", true);
        res.put("accessible", accessible);
        res.put("treeUri", uriStr);
        res.put("folderLabel", (root != null && root.getName() != null) ? root.getName() : storedLabel);
        call.resolve(res);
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
        DocumentFile root = resolveConfiguredRoot();
        if (root == null) {
            call.reject("No accessible Android folder is selected. Choose a folder first.");
            return;
        }

        JSArray files = new JSArray();
        List<String> pathSegments = new ArrayList<>();
        collectTextFiles(root, pathSegments, files);

        JSObject res = new JSObject();
        res.put("files", files);
        res.put("count", files.length());
        res.put("folderLabel", root.getName() != null ? root.getName() : QuickAddStore.getSafTreeLabel(getContext()));
        call.resolve(res);
    }

    @PluginMethod
    public void pushNotesToFolder(PluginCall call) {
        DocumentFile root = resolveConfiguredRoot();
        if (root == null) {
            call.reject("No accessible Android folder is selected. Choose a folder first.");
            return;
        }

        JSArray inputFiles = call.getArray("files");
        if (inputFiles == null) {
            call.reject("Missing files array.");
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
    }

    @PluginMethod
    public void writeSingleNoteToFolder(PluginCall call) {
        DocumentFile root = resolveConfiguredRoot();
        if (root == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Selected Android folder is unavailable.");
            call.resolve(res);
            return;
        }

        String rawName = call.getString("name", "");
        String rawPath = call.getString("path", "/");
        String content = call.getString("content", "");
        boolean written = writeNoteDocument(root, rawPath, rawName, content);
        JSObject res = new JSObject();
        res.put("ok", written);
        call.resolve(res);
    }

    @PluginMethod
    public void deleteNoteFromFolder(PluginCall call) {
        DocumentFile root = resolveConfiguredRoot();
        if (root == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Selected Android folder is unavailable.");
            call.resolve(res);
            return;
        }

        String rawName = call.getString("name", "");
        String rawPath = call.getString("path", "/");
        boolean deleted = deleteNoteDocument(root, rawPath, rawName);
        JSObject res = new JSObject();
        res.put("ok", deleted);
        call.resolve(res);
    }

    @PluginMethod
    public void moveOrRenameNoteInFolder(PluginCall call) {
        DocumentFile root = resolveConfiguredRoot();
        if (root == null) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("error", "Selected Android folder is unavailable.");
            call.resolve(res);
            return;
        }

        String oldName = call.getString("oldName", "");
        String oldPath = call.getString("oldPath", "/");
        String newName = call.getString("newName", "");
        String newPath = call.getString("newPath", "/");
        String content = call.getString("content", "");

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

    private void collectTextFiles(DocumentFile dir, List<String> segments, JSArray out) {
        DocumentFile[] children = dir.listFiles();
        for (DocumentFile child : children) {
            String name = child.getName();
            if (name == null || name.isEmpty() || name.startsWith(".")) continue;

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

    @SuppressWarnings("deprecation")
    @PluginMethod
    public void getAppSigningSha1(PluginCall call) {
        JSObject res = new JSObject();
        String pkgName = getContext().getPackageName();
        res.put("packageName", pkgName);
        res.put("sha1", readAppSigningSha1());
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
    private String readAppSigningSha1() {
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
            MessageDigest md = MessageDigest.getInstance("SHA1");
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
}
