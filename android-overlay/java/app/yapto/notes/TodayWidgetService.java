package app.yapto.notes;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

public class TodayWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new TodayRemoteViewsFactory(getApplicationContext());
    }

    private static final class WidgetItemData {
        final String id;
        final String source;
        final int lineNumber;
        final int lineIndex;
        final String rawLine;
        final String title;
        final String meta;
        final int priorityColor;
        final String reminderKey;
        final int snoozeMinutes;

        WidgetItemData(
            String id,
            String source,
            int lineNumber,
            int lineIndex,
            String rawLine,
            String title,
            String meta,
            int priorityColor,
            String reminderKey,
            int snoozeMinutes
        ) {
            this.id = id;
            this.source = source;
            this.lineNumber = lineNumber;
            this.lineIndex = lineIndex;
            this.rawLine = rawLine;
            this.title = title;
            this.meta = meta;
            this.priorityColor = priorityColor;
            this.reminderKey = reminderKey;
            this.snoozeMinutes = snoozeMinutes;
        }
    }

    private static final class TodayRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final List<WidgetItemData> items = new ArrayList<>();
        private int textPrimary = Color.parseColor("#cdd6f4");
        private int textSecondary = Color.parseColor("#a6adc8");
        private int accent = Color.parseColor("#cba6f7");
        private int subtleDivider = TodayWidgetStore.withAlpha(Color.parseColor("#4d5066"), 90);

        TodayRemoteViewsFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            reloadFromStore();
        }

        @Override
        public void onDataSetChanged() {
            reloadFromStore();
        }

        private void reloadFromStore() {
            items.clear();
            JSONObject snapshot = TodayWidgetStore.getSnapshot(context);
            JSONObject theme = snapshot.optJSONObject("theme");
            textPrimary = TodayWidgetStore.parseColorSafe(
                theme != null ? theme.optString("textPrimary", "") : "",
                Color.parseColor("#cdd6f4")
            );
            textSecondary = TodayWidgetStore.parseColorSafe(
                theme != null ? theme.optString("textSecondary", "") : "",
                Color.parseColor("#a6adc8")
            );
            accent = TodayWidgetStore.parseColorSafe(
                theme != null ? theme.optString("accent", "") : "",
                Color.parseColor("#cba6f7")
            );
            int borderColor = TodayWidgetStore.parseColorSafe(
                theme != null ? theme.optString("border", "") : "",
                Color.parseColor("#4d5066")
            );
            subtleDivider = TodayWidgetStore.withAlpha(borderColor, 85);

            JSONArray arr = snapshot.optJSONArray("items");
            if (arr == null) return;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String id = obj.optString("id", "item-" + i);
                String source = obj.optString("source", "todo");
                int lineNumber = obj.optInt("lineNumber", -1);
                int lineIndex = obj.optInt("lineIndex", -1);
                String rawLine = obj.optString("rawLine", "");
                String title = obj.optString("title", "");
                String meta = obj.optString("meta", "");
                int prioColor = TodayWidgetStore.parseColorSafe(
                    obj.optString("priorityColor", ""),
                    accent
                );
                String reminderKey = obj.optString("reminderKey", "");
                int snoozeMinutes = obj.optInt("snoozeMinutes", 15);
                items.add(
                    new WidgetItemData(
                        id,
                        source,
                        lineNumber,
                        lineIndex,
                        rawLine,
                        title,
                        meta,
                        prioColor,
                        reminderKey,
                        snoozeMinutes
                    )
                );
            }
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) {
                return null;
            }
            WidgetItemData item = items.get(position);
            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_today_item);

            row.setTextViewText(R.id.widget_item_title, item.title);
            row.setTextColor(R.id.widget_item_title, textPrimary);
            row.setTextViewText(R.id.widget_item_meta, item.meta);
            row.setTextColor(R.id.widget_item_meta, textSecondary);
            row.setInt(R.id.widget_item_checkbox_icon, "setColorFilter", item.priorityColor);
            row.setInt(R.id.widget_item_divider, "setBackgroundColor", subtleDivider);

            Intent toggleFillIn = new Intent();
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_WIDGET_OP, "toggle");
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_SOURCE, item.source);
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_LINE_NUMBER, item.lineNumber);
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_LINE_INDEX, item.lineIndex);
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_RAW_LINE, item.rawLine);
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_TITLE, item.title);
            toggleFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_REMINDER_KEY, item.reminderKey);
            row.setOnClickFillInIntent(R.id.widget_item_checkbox, toggleFillIn);

            if ("reminder".equals(item.source)) {
                row.setViewVisibility(R.id.widget_item_snooze, View.VISIBLE);
                row.setInt(R.id.widget_item_snooze_icon, "setColorFilter", textSecondary);
                Intent snoozeFillIn = new Intent();
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_WIDGET_OP, "snooze");
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_SOURCE, item.source);
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_LINE_NUMBER, item.lineNumber);
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_LINE_INDEX, item.lineIndex);
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_RAW_LINE, item.rawLine);
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_TITLE, item.title);
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_REMINDER_KEY, item.reminderKey);
                snoozeFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_SNOOZE_MINUTES, item.snoozeMinutes);
                row.setOnClickFillInIntent(R.id.widget_item_snooze, snoozeFillIn);
            } else {
                row.setViewVisibility(R.id.widget_item_snooze, View.GONE);
            }

            Intent openItemFillIn = new Intent();
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_WIDGET_OP, "open_item");
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_SOURCE, item.source);
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_LINE_NUMBER, item.lineNumber);
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_LINE_INDEX, item.lineIndex);
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_RAW_LINE, item.rawLine);
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_TITLE, item.title);
            openItemFillIn.putExtra(TodayWidgetProvider.EXTRA_ITEM_REMINDER_KEY, item.reminderKey);
            row.setOnClickFillInIntent(R.id.widget_item_body, openItemFillIn);

            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            if (position < 0 || position >= items.size()) return position;
            return items.get(position).id.hashCode();
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
