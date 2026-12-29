package com.inkread.novelreader;

import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReaderNativePlugin.class);
        super.onCreate(savedInstanceState);
        ReaderNativePlugin.handleIncomingIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        ReaderNativePlugin.handleIncomingIntent(this, intent);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (ReaderNativePlugin.isVolumeKeyPagingEnabled()) {
            if (keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
                ReaderNativePlugin.dispatchVolumeKey("up");
                return true;
            }
            if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
                ReaderNativePlugin.dispatchVolumeKey("down");
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }
}
