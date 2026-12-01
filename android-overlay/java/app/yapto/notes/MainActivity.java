package app.yapto.notes;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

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
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(isLightTheme);
            controller.setAppearanceLightNavigationBars(isLightTheme);
        }
    }
}
