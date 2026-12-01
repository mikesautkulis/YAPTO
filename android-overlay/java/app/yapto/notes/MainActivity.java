package app.yapto.notes;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.Insets;
import androidx.core.graphics.drawable.IconCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Arrays;

public class MainActivity extends BridgeActivity {
    private OnBackPressedCallback yaptoBackCallback;
    private YaptoNativePlugin nativePluginRef;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(YaptoNativePlugin.class);
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        applySystemBarAppearance("#21252b", false);

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(bars.bottom, ime.bottom);
                view.setPadding(bars.left, bars.top, bars.right, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        yaptoBackCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                if (nativePluginRef != null) {
                    nativePluginRef.dispatchNativeBackPressed();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        };
        getOnBackPressedDispatcher().addCallback(this, yaptoBackCallback);
        registerDynamicShortcuts();
    }

    private ShortcutInfoCompat buildLaunchShortcut(String id, String shortLabel, String longLabel) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.putExtra(YaptoNativePlugin.EXTRA_SHORTCUT_ACTION, id);
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return new ShortcutInfoCompat.Builder(this, "yapto_shortcut_" + id)
            .setShortLabel(shortLabel)
            .setLongLabel(longLabel)
            .setIcon(IconCompat.createWithResource(this, getApplicationInfo().icon))
            .setIntent(intent)
            .build();
    }

    private void registerDynamicShortcuts() {
        try {
            ShortcutManagerCompat.setDynamicShortcuts(
                this,
                Arrays.asList(
                    buildLaunchShortcut("quick-capture", "Quick Add", "Quick Add Entry"),
                    buildLaunchShortcut("daily-notes", "Daily Notes", "Open Daily Notes"),
                    buildLaunchShortcut("todo", "Tasks", "Open todo.txt Tasks"),
                    buildLaunchShortcut("search", "Search", "Search Workspace Notes")
                )
            );
        } catch (Exception ignored) {
        }
    }

    public void attachNativePlugin(YaptoNativePlugin plugin) {
        this.nativePluginRef = plugin;
    }

    public void setPredictiveBackEnabled(boolean canHandleInWeb) {
        if (yaptoBackCallback != null) {
            yaptoBackCallback.setEnabled(canHandleInWeb);
        }
    }

    @SuppressWarnings("deprecation")
    public void applySystemBarAppearance(String backgroundHex, boolean isLightTheme) {
        Window window = getWindow();
        if (window == null) return;

        int parsedColor = Color.parseColor("#21252b");
        if (backgroundHex != null && !backgroundHex.trim().isEmpty()) {
            try {
                parsedColor = Color.parseColor(backgroundHex.trim());
            } catch (IllegalArgumentException ignored) {
            }
        }

        window.setStatusBarColor(parsedColor);
        window.setNavigationBarColor(parsedColor);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }

        View decor = window.getDecorView();
        decor.setBackgroundColor(parsedColor);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(isLightTheme);
            controller.setAppearanceLightNavigationBars(isLightTheme);
        }
    }
}
