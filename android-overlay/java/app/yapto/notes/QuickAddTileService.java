package app.yapto.notes;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import androidx.annotation.RequiresApi;

@RequiresApi(api = Build.VERSION_CODES.N)
public class QuickAddTileService extends TileService {
    private static final int QUICK_CAPTURE_REQUEST_CODE = 4410;

    @Override
    public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile == null) {
            return;
        }
        tile.setState(Tile.STATE_INACTIVE);
        tile.setLabel(resolveTileLabel());
        tile.setIcon(Icon.createWithResource(this, resolveIconResId()));
        tile.updateTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        unlockAndRun(this::launchQuickCapture);
    }

    private void launchQuickCapture() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.putExtra(QuickAddNotificationHelper.EXTRA_OPEN_QUICK_CAPTURE, true);
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_SINGLE_TOP |
            Intent.FLAG_ACTIVITY_CLEAR_TOP
        );
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                QUICK_CAPTURE_REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            startActivityAndCollapse(pendingIntent);
        } else {
            launchLegacyActivityAndCollapse(intent);
        }
    }

    @SuppressWarnings("deprecation")
    private void launchLegacyActivityAndCollapse(Intent intent) {
        startActivityAndCollapse(intent);
    }

    private int resolveIconResId() {
        int resId = getResources().getIdentifier("ic_stat_yapto", "drawable", getPackageName());
        return resId != 0 ? resId : getApplicationInfo().icon;
    }

    private String resolveTileLabel() {
        int resId = getResources().getIdentifier("yapto_quick_tile_label", "string", getPackageName());
        return resId != 0 ? getString(resId) : "Quick Add";
    }
}
