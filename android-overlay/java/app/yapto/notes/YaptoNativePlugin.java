package app.yapto.notes;

import android.Manifest;
import android.app.Activity;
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
import android.os.Bundle;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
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
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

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
    private static final String DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private BroadcastReceiver queueReceiver;
    private ActivityResultLauncher<IntentSenderRequest> googleAuthLauncher;
    private String pendingGoogleAuthCallId;
    private final ExecutorService networkExecutor = Executors.newCachedThreadPool();
    private final Object loopbackLock = new Object();
    private ServerSocket activeLoopbackSocket;
    private int activeLoopbackPort = 0;
    private CompletableFuture<JSObject> pendingLoopbackFuture;

    @Override
    public void load() {
        super.load();
        registerQueueReceiver();
        AppCompatActivity activity = getActivity();
        if (activity != null) {
            googleAuthLauncher = activity.registerForActivityResult(
                new ActivityResultContracts.StartIntentSenderForResult(),
                this::handleGoogleAuthorizationResult
            );
            if (activity.getIntent() != null) {
                processIncomingIntent(activity.getIntent(), false);
            }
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
        stopActiveLoopbackLocked(true);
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

    @PluginMethod
    public void authorizeGoogleDrive(PluginCall call) {
        AppCompatActivity activity = getActivity();
        if (activity == null) {
            JSObject errRes = new JSObject();
            errRes.put("ok", false);
            errRes.put("errorCode", "NO_ACTIVITY");
            errRes.put("error", "Android activity is not available.");
            call.resolve(errRes);
            return;
        }

        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_FILE_SCOPE)))
            .build();

        Identity.getAuthorizationClient(activity)
            .authorize(request)
            .addOnSuccessListener(activity, authResult -> {
                if (authResult.hasResolution() && authResult.getPendingIntent() != null) {
                    if (googleAuthLauncher == null) {
                        JSObject errRes = new JSObject();
                        errRes.put("ok", false);
                        errRes.put("errorCode", "LAUNCHER_UNAVAILABLE");
                        errRes.put("error", "Google authorization launcher is not initialized.");
                        call.resolve(errRes);
                        return;
                    }
                    try {
                        pendingGoogleAuthCallId = call.getCallbackId();
                        getBridge().saveCall(call);
                        IntentSenderRequest senderRequest = new IntentSenderRequest.Builder(
                            authResult.getPendingIntent().getIntentSender()
                        ).build();
                        googleAuthLauncher.launch(senderRequest);
                    } catch (Exception e) {
                        if (pendingGoogleAuthCallId != null) {
                            PluginCall saved = getBridge().getSavedCall(pendingGoogleAuthCallId);
                            pendingGoogleAuthCallId = null;
                            if (saved != null) {
                                getBridge().releaseCall(saved);
                            }
                        }
                        JSObject errRes = buildGoogleAuthErrorObject(
                            "INTENT_LAUNCH_FAILED",
                            -1,
                            -1,
                            e.getMessage() != null ? e.getMessage() : "Unable to launch Google consent sheet.",
                            false
                        );
                        call.resolve(errRes);
                    }
                    return;
                }

                String token = authResult.getAccessToken();
                if (token != null && !token.isEmpty()) {
                    JSObject okRes = new JSObject();
                    okRes.put("ok", true);
                    okRes.put("accessToken", token);
                    call.resolve(okRes);
                } else {
                    JSObject errRes = buildGoogleAuthErrorObject(
                        "MISSING_TOKEN",
                        -1,
                        -1,
                        "Google authorization completed without an access token.",
                        false
                    );
                    call.resolve(errRes);
                }
            })
            .addOnFailureListener(activity, e -> {
                resolveGoogleAuthException(call, e, -1);
            });
    }

    private void handleGoogleAuthorizationResult(ActivityResult result) {
        String callId = pendingGoogleAuthCallId;
        pendingGoogleAuthCallId = null;
        if (callId == null) return;

        PluginCall savedCall = getBridge().getSavedCall(callId);
        if (savedCall == null) return;
        getBridge().releaseCall(savedCall);

        int resultCode = result.getResultCode();
        Intent data = result.getData();

        AppCompatActivity activity = getActivity();
        if (activity == null) {
            savedCall.resolve(buildGoogleAuthErrorObject(
                "NO_ACTIVITY",
                -1,
                resultCode,
                "Android activity is unavailable.",
                false
            ));
            return;
        }

        // Always inspect returned Intent payload even when resultCode != RESULT_OK,
        // because Play Services often embeds ApiException / status errors inside data.
        if (data != null) {
            try {
                AuthorizationResult authResult = Identity.getAuthorizationClient(activity)
                    .getAuthorizationResultFromIntent(data);
                String token = authResult != null ? authResult.getAccessToken() : null;
                if (token != null && !token.isEmpty()) {
                    JSObject okRes = new JSObject();
                    okRes.put("ok", true);
                    okRes.put("accessToken", token);
                    savedCall.resolve(okRes);
                    return;
                }
            } catch (Exception e) {
                resolveGoogleAuthException(savedCall, e, resultCode);
                return;
            }
        }

        if (resultCode != Activity.RESULT_OK) {
            String message = resultCode == Activity.RESULT_CANCELED
                ? "Google Play Services closed after account selection without granting a token. In debug APKs, this happens when no Android OAuth Client ID matches package "
                    + getContext().getPackageName()
                    + " and this APK's SHA-1 in Google Cloud Console. Use Sign in via Browser below or register the SHA-1 once."
                : "Google authorization did not complete (Android resultCode=" + resultCode + ").";

            savedCall.resolve(buildGoogleAuthErrorObject(
                "CANCELLED",
                CommonStatusCodes.CANCELED,
                resultCode,
                message,
                resultCode == Activity.RESULT_CANCELED
            ));
            return;
        }

        savedCall.resolve(buildGoogleAuthErrorObject(
            "MISSING_TOKEN",
            -1,
            resultCode,
            "Google authorization returned no access token.",
            false
        ));
    }

    private void resolveGoogleAuthException(PluginCall call, Exception e, int resultCode) {
        int statusCode = -1;
        String errorCode = "NATIVE_AUTH_FAILED";
        String message = e.getMessage() != null ? e.getMessage() : "Native Google authorization failed.";
        boolean cancelled = false;

        if (e instanceof ApiException) {
            statusCode = ((ApiException) e).getStatusCode();
            if (statusCode == CommonStatusCodes.DEVELOPER_ERROR) {
                errorCode = "DEVELOPER_ERROR";
                message = "Android OAuth Client is not configured in Google Cloud Console for package "
                    + getContext().getPackageName()
                    + " and this APK signing SHA-1.";
            } else if (statusCode == CommonStatusCodes.CANCELED || statusCode == 12501) {
                errorCode = "CANCELLED";
                cancelled = true;
                message = "Google Play Services closed after account selection without granting a token. If this happened right after choosing your Google account, register an Android OAuth Client ID for package "
                    + getContext().getPackageName()
                    + " and this APK's SHA-1, or use Sign in via Browser below.";
            } else if (statusCode == CommonStatusCodes.NETWORK_ERROR) {
                errorCode = "NETWORK_ERROR";
                message = "Network error while contacting Google Play Services.";
            } else if (statusCode == CommonStatusCodes.SIGN_IN_REQUIRED) {
                errorCode = "SIGN_IN_REQUIRED";
                message = "No active Google account found on device. Add a Google account in Android Settings.";
            } else if (statusCode == 12500) {
                errorCode = "DEVELOPER_ERROR";
                message = "Google Play Services sign-in configuration error (status 12500). Verify Google Cloud OAuth Consent Screen & Android SHA-1.";
            }
        }

        call.resolve(buildGoogleAuthErrorObject(errorCode, statusCode, resultCode, message, cancelled));
    }

    private JSObject buildGoogleAuthErrorObject(
        String errorCode,
        int statusCode,
        int resultCode,
        String message,
        boolean cancelled
    ) {
        JSObject errRes = new JSObject();
        errRes.put("ok", false);
        errRes.put("cancelled", cancelled);
        errRes.put("errorCode", errorCode);
        errRes.put("statusCode", statusCode);
        errRes.put("resultCode", resultCode);
        errRes.put("packageName", getContext().getPackageName());
        errRes.put("sha1", readAppSigningSha1());
        errRes.put("error", message);
        return errRes;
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

    @PluginMethod
    public void startLoopbackOAuthServer(PluginCall call) {
        synchronized (loopbackLock) {
            stopActiveLoopbackLocked(true);
            try {
                InetAddress loopback = InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 });
                ServerSocket server = new ServerSocket(0, 8, loopback);
                server.setSoTimeout(180_000);
                int port = server.getLocalPort();
                String redirectUri = "http://127.0.0.1:" + port;
                CompletableFuture<JSObject> future = new CompletableFuture<>();

                activeLoopbackSocket = server;
                activeLoopbackPort = port;
                pendingLoopbackFuture = future;

                networkExecutor.execute(() -> runLoopbackAcceptLoop(server, redirectUri, future));

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("port", port);
                res.put("redirectUri", redirectUri);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unable to start local OAuth listener.");
            }
        }
    }

    @PluginMethod
    public void waitForLoopbackOAuthCallback(PluginCall call) {
        CompletableFuture<JSObject> future;
        synchronized (loopbackLock) {
            future = pendingLoopbackFuture;
        }
        if (future == null) {
            JSObject errRes = new JSObject();
            errRes.put("ok", false);
            errRes.put("cancelled", true);
            errRes.put("error", "No active browser sign-in session.");
            call.resolve(errRes);
            return;
        }

        networkExecutor.execute(() -> {
            try {
                JSObject result = future.get(185, TimeUnit.SECONDS);
                call.resolve(result);
            } catch (Exception e) {
                synchronized (loopbackLock) {
                    stopActiveLoopbackLocked(false);
                }
                JSObject timeoutRes = new JSObject();
                timeoutRes.put("ok", false);
                timeoutRes.put("cancelled", false);
                timeoutRes.put("error", "Timed out waiting for Chrome sign-in redirect.");
                call.resolve(timeoutRes);
            }
        });
    }

    @PluginMethod
    public void stopLoopbackOAuthServer(PluginCall call) {
        synchronized (loopbackLock) {
            stopActiveLoopbackLocked(true);
        }
        call.resolve();
    }

    @PluginMethod
    public void exchangeGoogleOAuthCode(PluginCall call) {
        String code = call.getString("code", "").trim();
        String codeVerifier = call.getString("codeVerifier", "").trim();
        String redirectUri = call.getString("redirectUri", "").trim();
        String clientId = call.getString("clientId", "").trim();
        String clientSecret = call.getString("clientSecret", "").trim();

        if (code.isEmpty() || codeVerifier.isEmpty() || redirectUri.isEmpty() || clientId.isEmpty()) {
            call.reject("Missing required Google OAuth token exchange parameters.");
            return;
        }

        networkExecutor.execute(() -> {
            try {
                StringBuilder body = new StringBuilder();
                body.append("client_id=").append(URLEncoder.encode(clientId, "UTF-8"));
                if (!clientSecret.isEmpty()) {
                    body.append("&client_secret=").append(URLEncoder.encode(clientSecret, "UTF-8"));
                }
                body.append("&code=").append(URLEncoder.encode(code, "UTF-8"));
                body.append("&code_verifier=").append(URLEncoder.encode(codeVerifier, "UTF-8"));
                body.append("&redirect_uri=").append(URLEncoder.encode(redirectUri, "UTF-8"));
                body.append("&grant_type=").append(URLEncoder.encode("authorization_code", "UTF-8"));

                JSONObject json = postFormJson("https://oauth2.googleapis.com/token", body.toString());
                JSObject res = JSObject.fromJSONObject(json);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Unable to exchange Google authorization code.");
            }
        });
    }

    private void stopActiveLoopbackLocked(boolean resolveCancelled) {
        if (resolveCancelled && pendingLoopbackFuture != null && !pendingLoopbackFuture.isDone()) {
            JSObject cancelled = new JSObject();
            cancelled.put("ok", false);
            cancelled.put("cancelled", true);
            cancelled.put("error", "Browser sign-in was cancelled.");
            pendingLoopbackFuture.complete(cancelled);
        }
        if (activeLoopbackSocket != null) {
            try {
                activeLoopbackSocket.close();
            } catch (Exception ignored) {
            }
            activeLoopbackSocket = null;
        }
        activeLoopbackPort = 0;
        if (resolveCancelled) {
            pendingLoopbackFuture = null;
        }
    }

    private void runLoopbackAcceptLoop(
        ServerSocket server,
        String redirectUri,
        CompletableFuture<JSObject> future
    ) {
        try {
            for (int attempt = 0; attempt < 6 && !future.isDone() && !server.isClosed(); attempt++) {
                try (Socket client = server.accept()) {
                    client.setSoTimeout(5000);
                    BufferedReader reader = new BufferedReader(
                        new InputStreamReader(client.getInputStream(), StandardCharsets.UTF_8)
                    );
                    String requestLine = reader.readLine();
                    if (requestLine == null || requestLine.isEmpty()) {
                        continue;
                    }
                    // Consume HTTP headers until blank line
                    String headerLine;
                    while ((headerLine = reader.readLine()) != null && !headerLine.isEmpty()) {
                        // Drain headers
                    }

                    String[] parts = requestLine.split(" ");
                    String requestTarget = parts.length >= 2 ? parts[1] : "/";

                    if (requestTarget.startsWith("/favicon.ico")) {
                        String emptyResp = "HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n";
                        client.getOutputStream().write(emptyResp.getBytes(StandardCharsets.US_ASCII));
                        client.getOutputStream().flush();
                        continue;
                    }

                    Map<String, String> params = parseQueryParams(requestTarget);
                    String error = params.get("error");
                    String errorDescription = params.get("error_description");
                    String code = params.get("code");
                    String state = params.get("state");

                    boolean hasAuthResult = (code != null && !code.isEmpty()) || (error != null && !error.isEmpty());
                    String htmlBody = hasAuthResult && (error == null || error.isEmpty())
                        ? buildLoopbackHtmlPage(
                            "Google Sign-In Complete",
                            "Authorization received. Return to YAPTO to continue syncing your notes."
                        )
                        : buildLoopbackHtmlPage(
                            "Google Sign-In Not Completed",
                            errorDescription != null && !errorDescription.isEmpty()
                                ? errorDescription
                                : (error != null && !error.isEmpty() ? error : "Return to YAPTO and try again.")
                        );

                    byte[] htmlBytes = htmlBody.getBytes(StandardCharsets.UTF_8);
                    String httpResponse = "HTTP/1.1 200 OK\r\n"
                        + "Content-Type: text/html; charset=UTF-8\r\n"
                        + "Content-Length: " + htmlBytes.length + "\r\n"
                        + "Cache-Control: no-store\r\n"
                        + "Connection: close\r\n\r\n";
                    OutputStream out = client.getOutputStream();
                    out.write(httpResponse.getBytes(StandardCharsets.US_ASCII));
                    out.write(htmlBytes);
                    out.flush();

                    JSObject payload = new JSObject();
                    payload.put("ok", code != null && !code.isEmpty() && (error == null || error.isEmpty()));
                    payload.put("redirectUri", redirectUri);
                    if (code != null) payload.put("code", code);
                    if (state != null) payload.put("state", state);
                    if (error != null) payload.put("error", error);
                    if (errorDescription != null) payload.put("errorDescription", errorDescription);
                    future.complete(payload);
                    break;
                }
            }
        } catch (SocketTimeoutException timeout) {
            if (!future.isDone()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("cancelled", false);
                res.put("error", "Timed out waiting for Google sign-in redirect.");
                future.complete(res);
            }
        } catch (Exception e) {
            if (!future.isDone()) {
                JSObject res = new JSObject();
                res.put("ok", false);
                res.put("cancelled", true);
                res.put("error", e.getMessage() != null ? e.getMessage() : "Browser sign-in listener stopped.");
                future.complete(res);
            }
        } finally {
            synchronized (loopbackLock) {
                if (activeLoopbackSocket == server) {
                    stopActiveLoopbackLocked(false);
                } else {
                    try {
                        server.close();
                    } catch (Exception ignored) {
                    }
                }
            }
        }
    }

    private static Map<String, String> parseQueryParams(String target) {
        Map<String, String> map = new HashMap<>();
        if (target == null) return map;
        int qIdx = target.indexOf('?');
        if (qIdx < 0 || qIdx + 1 >= target.length()) return map;
        String query = target.substring(qIdx + 1);
        for (String pair : query.split("&")) {
            if (pair.isEmpty()) continue;
            int eq = pair.indexOf('=');
            try {
                String key = URLDecoder.decode(eq >= 0 ? pair.substring(0, eq) : pair, "UTF-8");
                String val = eq >= 0 && eq + 1 < pair.length()
                    ? URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
                    : "";
                map.put(key, val);
            } catch (Exception ignored) {
            }
        }
        return map;
    }

    private static String buildLoopbackHtmlPage(String title, String message) {
        String safeTitle = escapeHtml(title);
        String safeMessage = escapeHtml(message);
        return "<!DOCTYPE html><html><head><meta charset=\"utf-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<title>" + safeTitle + "</title>"
            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
            + "background:#0d1117;color:#e6edf3;font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:24px;}"
            + ".card{max-width:420px;width:100%;background:#161b22;border:1px solid #30363d;border-radius:20px;padding:24px;}"
            + "h1{margin:0 0 8px;font-size:18px;}p{margin:0 0 18px;font-size:14px;line-height:1.5;color:#8b949e;}"
            + "a{display:inline-block;padding:12px 18px;border-radius:12px;background:#38bdf8;color:#0b1120;"
            + "font-weight:600;font-size:14px;text-decoration:none;}</style></head><body>"
            + "<div class=\"card\"><h1>" + safeTitle + "</h1><p>" + safeMessage + "</p>"
            + "<a href=\"app.yapto.notes://auth/google-close\">Return to YAPTO</a></div>"
            + "<script>setTimeout(function(){try{window.location.href='app.yapto.notes://auth/google-close';}catch(e){}},250);</script>"
            + "</body></html>";
    }

    private static String escapeHtml(String value) {
        if (value == null) return "";
        return value
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&#39;");
    }
}
