package app.yapto.notes;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class TodayWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_WIDGET_ITEM_CLICK = "app.yapto.notes.ACTION_WIDGET_ITEM_CLICK";
    public static final String ACTION_WIDGET_REFRESH = "app.yapto.notes.ACTION_WIDGET_REFRESH";
    public static final String EXTRA_WIDGET_OP = "yapto_widget_op";
    public static final String EXTRA_ITEM_SOURCE = "yapto_widget_source";
    public static final String EXTRA_ITEM_LINE_NUMBER = "yapto_widget_line_number";
    public static final String EXTRA_ITEM_LINE_INDEX = "yapto_widget_line_index";
    public static final String EXTRA_ITEM_RAW_LINE = "yapto_widget_raw_line";
    public static final String EXTRA_ITEM_TITLE = "yapto_widget_title";
    public static final String EXTRA_ITEM_REMINDER_KEY = "yapto_widget_reminder_key";
    public static final String EXTRA_ITEM_SNOOZE_MINUTES = "yapto_widget_snooze_minutes";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_WIDGET_ITEM_CLICK.equals(action)) {
                String op = intent.getStringExtra(EXTRA_WIDGET_OP);
                if ("toggle".equals(op)) {
                    String source = intent.getStringExtra(EXTRA_ITEM_SOURCE);
                    int lineNumber = intent.getIntExtra(EXTRA_ITEM_LINE_NUMBER, -1);
                    int lineIndex = intent.getIntExtra(EXTRA_ITEM_LINE_INDEX, -1);
                    String rawLine = intent.getStringExtra(EXTRA_ITEM_RAW_LINE);
                    String title = intent.getStringExtra(EXTRA_ITEM_TITLE);
                    String reminderKey = intent.getStringExtra(EXTRA_ITEM_REMINDER_KEY);

                    TodayWidgetStore.enqueueToggleAndRemoveFromSnapshot(
                        context,
                        source,
                        lineNumber,
                        lineIndex,
                        rawLine,
                        title,
                        reminderKey
                    );
                    refreshAllWidgets(context);

                    Intent syncBroadcast = new Intent(QuickAddNotificationHelper.BROADCAST_QUEUE_UPDATED);
                    syncBroadcast.setPackage(context.getPackageName());
                    context.sendBroadcast(syncBroadcast);
                    return;
                }

                if ("snooze".equals(op)) {
                    int lineNumber = intent.getIntExtra(EXTRA_ITEM_LINE_NUMBER, -1);
                    int lineIndex = intent.getIntExtra(EXTRA_ITEM_LINE_INDEX, -1);
                    String rawLine = intent.getStringExtra(EXTRA_ITEM_RAW_LINE);
                    String title = intent.getStringExtra(EXTRA_ITEM_TITLE);
                    String reminderKey = intent.getStringExtra(EXTRA_ITEM_REMINDER_KEY);
                    int snoozeMinutes = intent.getIntExtra(EXTRA_ITEM_SNOOZE_MINUTES, 15);

                    TodayWidgetStore.enqueueSnoozeAndRemoveFromSnapshot(
                        context,
                        lineNumber,
                        lineIndex,
                        rawLine,
                        title,
                        reminderKey,
                        snoozeMinutes
                    );
                    refreshAllWidgets(context);

                    Intent syncBroadcast = new Intent(QuickAddNotificationHelper.BROADCAST_QUEUE_UPDATED);
                    syncBroadcast.setPackage(context.getPackageName());
                    context.sendBroadcast(syncBroadcast);
                    return;
                }

                if ("open_item".equals(op)) {
                    String source = intent.getStringExtra(EXTRA_ITEM_SOURCE);
                    int lineNumber = intent.getIntExtra(EXTRA_ITEM_LINE_NUMBER, -1);
                    int lineIndex = intent.getIntExtra(EXTRA_ITEM_LINE_INDEX, -1);
                    String rawLine = intent.getStringExtra(EXTRA_ITEM_RAW_LINE);
                    String title = intent.getStringExtra(EXTRA_ITEM_TITLE);
                    String reminderKey = intent.getStringExtra(EXTRA_ITEM_REMINDER_KEY);
                    launchMainActivityItem(context, source, lineNumber, lineIndex, rawLine, title, reminderKey);
                    return;
                }

                launchMainActivityToday(context);
                return;
            }

            if (ACTION_WIDGET_REFRESH.equals(action)) {
                refreshAllWidgets(context);
                Intent syncBroadcast = new Intent(QuickAddNotificationHelper.BROADCAST_QUEUE_UPDATED);
                syncBroadcast.setPackage(context.getPackageName());
                context.sendBroadcast(syncBroadcast);
                return;
            }
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateAppWidgets(context, appWidgetManager, appWidgetIds);
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TodayWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list_view);
        updateAppWidgets(context, manager, ids);
    }

    public static void updateAppWidgets(
        Context context,
        AppWidgetManager appWidgetManager,
        int[] appWidgetIds
    ) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        JSONObject snapshot = TodayWidgetStore.getSnapshot(context);
        JSONObject theme = snapshot.optJSONObject("theme");

        int bgCanvas = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("bgCanvas", "") : "",
            Color.parseColor("#1e1e2e")
        );
        int bgSurface = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("bgSurface", "") : "",
            Color.parseColor("#13131e")
        );
        int textPrimary = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("textPrimary", "") : "",
            Color.parseColor("#cdd6f4")
        );
        int textSecondary = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("textSecondary", "") : "",
            Color.parseColor("#a6adc8")
        );
        int accent = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("accent", "") : "",
            Color.parseColor("#cba6f7")
        );
        int accentFg = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("accentForeground", "") : "",
            Color.parseColor("#11111b")
        );
        int borderColor = TodayWidgetStore.parseColorSafe(
            theme != null ? theme.optString("border", "") : "",
            Color.parseColor("#4d5066")
        );
        int subtleDivider = TodayWidgetStore.withAlpha(borderColor, 95);

        String headerTitle = snapshot.optString("headerTitle", "Today");
        String headerDate = snapshot.optString("headerSubtitle", "");
        int openCount = snapshot.optInt("openCount", 0);
        String subtitleText = headerDate.isEmpty()
            ? (openCount + " open")
            : (headerDate + " · " + openCount + " open");
        String emptyTitle = snapshot.optString("emptyTitle", "Clear for Today");
        String emptySubtitle = snapshot.optString(
            "emptySubtitle",
            "Open YAPTO or tap + to capture a task or note."
        );

        int immutableFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        int mutableFlags = PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);

        Intent openTodayIntent = new Intent(context, MainActivity.class);
        openTodayIntent.setAction("app.yapto.notes.ACTION_WIDGET_OPEN_TODAY");
        openTodayIntent.putExtra(YaptoNativePlugin.EXTRA_SHORTCUT_ACTION, "today");
        openTodayIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openTodayPendingIntent = PendingIntent.getActivity(
            context,
            6101,
            openTodayIntent,
            immutableFlags
        );

        Intent quickCaptureIntent = new Intent(context, MainActivity.class);
        quickCaptureIntent.setAction("app.yapto.notes.ACTION_WIDGET_QUICK_CAPTURE");
        quickCaptureIntent.putExtra(QuickAddNotificationHelper.EXTRA_OPEN_QUICK_CAPTURE, true);
        quickCaptureIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent quickCapturePendingIntent = PendingIntent.getActivity(
            context,
            6102,
            quickCaptureIntent,
            immutableFlags
        );

        Intent refreshIntent = new Intent(context, TodayWidgetProvider.class);
        refreshIntent.setAction(ACTION_WIDGET_REFRESH);
        PendingIntent refreshPendingIntent = PendingIntent.getBroadcast(
            context,
            6103,
            refreshIntent,
            immutableFlags
        );

        Intent itemClickTemplate = new Intent(context, TodayWidgetProvider.class);
        itemClickTemplate.setAction(ACTION_WIDGET_ITEM_CLICK);
        PendingIntent itemTemplatePendingIntent = PendingIntent.getBroadcast(
            context,
            6104,
            itemClickTemplate,
            mutableFlags
        );

        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_today);

            views.setInt(R.id.widget_bg_fill, "setColorFilter", bgCanvas);
            views.setInt(R.id.widget_header_bg, "setColorFilter", bgSurface);
            views.setInt(R.id.widget_header_logo, "setColorFilter", accent);
            views.setInt(R.id.widget_btn_refresh_icon, "setColorFilter", textSecondary);
            views.setInt(R.id.widget_btn_add_bg, "setColorFilter", accent);
            views.setInt(R.id.widget_btn_add_icon, "setColorFilter", accentFg);
            views.setInt(R.id.widget_header_divider, "setBackgroundColor", subtleDivider);

            views.setTextViewText(R.id.widget_header_title, headerTitle);
            views.setTextColor(R.id.widget_header_title, textPrimary);
            views.setTextViewText(R.id.widget_header_subtitle, subtitleText);
            views.setTextColor(R.id.widget_header_subtitle, textSecondary);

            views.setTextViewText(R.id.widget_empty_title, emptyTitle);
            views.setTextColor(R.id.widget_empty_title, textPrimary);
            views.setTextViewText(R.id.widget_empty_subtitle, emptySubtitle);
            views.setTextColor(R.id.widget_empty_subtitle, textSecondary);

            views.setOnClickPendingIntent(R.id.widget_header_open_today, openTodayPendingIntent);
            views.setOnClickPendingIntent(R.id.widget_empty_view, openTodayPendingIntent);
            views.setOnClickPendingIntent(R.id.widget_btn_add, quickCapturePendingIntent);
            views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPendingIntent);

            Intent serviceIntent = new Intent(context, TodayWidgetService.class);
            serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            serviceIntent.setData(Uri.parse(serviceIntent.toUri(Intent.URI_INTENT_SCHEME)));
            views.setRemoteAdapter(R.id.widget_list_view, serviceIntent);
            views.setEmptyView(R.id.widget_list_view, R.id.widget_empty_view);
            views.setPendingIntentTemplate(R.id.widget_list_view, itemTemplatePendingIntent);

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }

    private static void launchMainActivityItem(
        Context context,
        String source,
        int lineNumber,
        int lineIndex,
        String rawLine,
        String title,
        String reminderKey
    ) {
        JSONObject payload = new JSONObject();
        try {
            payload.put("source", source != null ? source : "todo");
            if (lineNumber > 0) payload.put("lineNumber", lineNumber);
            if (lineIndex >= 0) payload.put("lineIndex", lineIndex);
            if (rawLine != null && !rawLine.isEmpty()) payload.put("rawLine", rawLine);
            if (title != null && !title.isEmpty()) payload.put("title", title);
            if (reminderKey != null && !reminderKey.isEmpty()) payload.put("reminderKey", reminderKey);
        } catch (Exception ignored) {
        }
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("app.yapto.notes.ACTION_WIDGET_OPEN_ITEM");
        intent.putExtra(YaptoNativePlugin.EXTRA_WIDGET_OPEN_ITEM, payload.toString());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(intent);
    }

    private static void launchMainActivityToday(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("app.yapto.notes.ACTION_WIDGET_OPEN_TODAY");
        intent.putExtra(YaptoNativePlugin.EXTRA_SHORTCUT_ACTION, "today");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(intent);
    }
}
