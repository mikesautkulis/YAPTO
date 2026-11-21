package app.yapto.notes;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(YaptoNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
