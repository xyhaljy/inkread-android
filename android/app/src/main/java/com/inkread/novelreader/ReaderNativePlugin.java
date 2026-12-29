package com.inkread.novelreader;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(name = "ReaderNative")
public class ReaderNativePlugin extends Plugin {
    private static volatile boolean volumeKeyPagingEnabled = false;
    private static ReaderNativePlugin activeInstance = null;

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private JSObject pendingFilePayload = null;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        initTts();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        if (activeInstance == this) {
            activeInstance = null;
        }
    }

    public static boolean isVolumeKeyPagingEnabled() {
        return volumeKeyPagingEnabled;
    }

    public static void dispatchVolumeKey(String direction) {
        ReaderNativePlugin instance = activeInstance;
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("direction", direction);
            instance.notifyListeners("volumeKey", data);
        }
    }

    public static void handleIncomingIntent(Activity activity, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;

        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }

        if (uri == null) return;
        final Uri targetUri = uri;

        new Thread(() -> {
            JSObject payload = readUriToPayload(activity, targetUri);
            if (payload != null) {
                ReaderNativePlugin instance = activeInstance;
                if (instance != null) {
                    instance.pendingFilePayload = payload;
                    instance.notifyListeners("fileOpened", payload, true);
                }
            }
        }).start();
    }

    private static JSObject readUriToPayload(Activity activity, Uri uri) {
        try {
            ContentResolver resolver = activity.getContentResolver();
            String fileName = "imported_book.txt";
            Cursor cursor = resolver.query(uri, null, null, null, null);
            if (cursor != null) {
                try {
                    int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (nameIdx >= 0 && cursor.moveToFirst()) {
                        String queried = cursor.getString(nameIdx);
                        if (queried != null && !queried.trim().isEmpty()) {
                            fileName = queried.trim();
                        }
                    }
                } finally {
                    cursor.close();
                }
            } else if (uri.getLastPathSegment() != null) {
                fileName = uri.getLastPathSegment();
            }

            InputStream is = resolver.openInputStream(uri);
            if (is == null) return null;

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int read;
            int total = 0;
            final int maxBytes = 48 * 1024 * 1024; // 48MB safety cap
            try {
                while ((read = is.read(buf)) != -1) {
                    total += read;
                    if (total > maxBytes) {
                        return null;
                    }
                    baos.write(buf, 0, read);
                }
            } finally {
                is.close();
            }

            String base64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            String mime = resolver.getType(uri);

            JSObject obj = new JSObject();
            obj.put("name", fileName);
            obj.put("mimeType", mime != null ? mime : "application/octet-stream");
            obj.put("base64", base64);
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private void initTts() {
        tts = new TextToSpeech(getContext(), status -> {
            if (status == TextToSpeech.SUCCESS) {
                int res = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                    tts.setLanguage(Locale.getDefault());
                }
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {}

                    @Override
                    public void onDone(String utteranceId) {
                        notifyListeners("ttsDone", new JSObject());
                    }

                    @Override
                    public void onError(String utteranceId) {
                        JSObject err = new JSObject();
                        err.put("message", "Android TTS playback error");
                        notifyListeners("ttsError", err);
                    }
                });
                ttsReady = true;
            }
        });
    }

    @PluginMethod
    public void getPendingFile(PluginCall call) {
        JSObject ret = new JSObject();
        if (pendingFilePayload != null) {
            ret.put("file", pendingFilePayload);
            pendingFilePayload = null;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void setBrightness(PluginCall call) {
        float brightness = call.getFloat("brightness", 1.0f);
        float clamped = Math.max(0.02f, Math.min(1.0f, brightness));
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                Window window = activity.getWindow();
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.screenBrightness = clamped;
                window.setAttributes(lp);
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void resetBrightness(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                Window window = activity.getWindow();
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE;
                window.setAttributes(lp);
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void setImmersive(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                Window window = activity.getWindow();
                WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, window.getDecorView());
                if (controller != null) {
                    controller.setSystemBarsBehavior(
                            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    if (enabled) {
                        controller.hide(WindowInsetsCompat.Type.systemBars());
                    } else {
                        controller.show(WindowInsetsCompat.Type.systemBars());
                    }
                }
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void setKeepAwake(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                Window window = activity.getWindow();
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void setVolumeKeyPaging(PluginCall call) {
        volumeKeyPagingEnabled = call.getBoolean("enabled", false);
        call.resolve();
    }

    @PluginMethod
    public void ttsSpeak(PluginCall call) {
        String text = call.getString("text", "");
        float rate = call.getFloat("rate", 1.0f);
        float pitch = call.getFloat("pitch", 1.0f);
        String voiceId = call.getString("voiceId", "");

        if (!ttsReady || tts == null) {
            call.reject("Android offline TTS engine not ready");
            return;
        }

        tts.setSpeechRate(Math.max(0.5f, Math.min(3.0f, rate)));
        tts.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));

        if (voiceId != null && !voiceId.isEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            Set<Voice> voices = tts.getVoices();
            if (voices != null) {
                for (Voice v : voices) {
                    if (v.getName().equals(voiceId)) {
                        tts.setVoice(v);
                        break;
                    }
                }
            }
        }

        Bundle params = new Bundle();
        String utteranceId = UUID.randomUUID().toString();
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
        call.resolve();
    }

    @PluginMethod
    public void ttsStop(PluginCall call) {
        if (tts != null) {
            tts.stop();
        }
        call.resolve();
    }

    @PluginMethod
    public void ttsGetVoices(PluginCall call) {
        JSArray arr = new JSArray();
        if (ttsReady && tts != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            Set<Voice> voices = tts.getVoices();
            if (voices != null) {
                for (Voice v : voices) {
                    String lang = v.getLocale() != null ? v.getLocale().toLanguageTag() : "";
                    if (lang.toLowerCase().startsWith("zh") || lang.toLowerCase().startsWith("en")) {
                        JSObject item = new JSObject();
                        item.put("id", v.getName());
                        item.put("name", (v.isNetworkConnectionRequired() ? "[在线] " : "[离线] ") + v.getName());
                        item.put("lang", lang);
                        arr.put(item);
                    }
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("voices", arr);
        call.resolve(ret);
    }
}
