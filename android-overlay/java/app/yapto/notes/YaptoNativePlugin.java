package app.yapto.notes;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.result.ActivityResult;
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
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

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
    private static final String EXTRA_INTENT_CONSUMED = "yapto_intent_consumed";
    private static final int MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
    private BroadcastReceiver queueReceiver;

    @Override
    public void load() {
        super.load();
        registerQueueReceiver();
        Activity activity = getActivity();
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
        JSObject res = new JSObject();
        res.put("shareText", shareText);
        res.put("openQuickCapture", openQuickCapture);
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
            res.put("error", "SAF folder unavailable.");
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
        return lower.endsWith(".md") || lower.endsWith(".txt") || lower.endsWith(".markdown");
    }

    private String readDocumentText(Uri uri) {
        ContentResolver resolver = getContext().getContentResolver();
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

    private boolean writeNoteDocument(DocumentFile root, String rawPath, String rawName, String content) {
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

        ContentResolver resolver = getContext().getContentResolver();
        try (OutputStream os = resolver.openOutputStream(targetFile.getUri(), "wt")) {
            if (os == null) return false;
            os.write((content != null ? content : "").getBytes(StandardCharsets.UTF_8));
            os.flush();
            return true;
        } catch (Exception e) {
            return false;
        }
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
}
