package com.maxconsole.pluiga;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends Activity {
    static final int REQ_FILE = 41;
    static final int REQ_AUDIO = 42;
    static final String HOST = "appassets.local";

    WebView web;
    ValueCallback<Uri[]> fileCb;
    SpeechRecognizer speech;
    String pendingLang;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setUserAgentString(settings.getUserAgentString() + " PLU-IGA/9.0");
        web.addJavascriptInterface(new Voice(this), "AndroidVoice");
        web.setWebViewClient(new AssetClient(this));
        web.setWebChromeClient(new Chooser(this));
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA}, REQ_AUDIO);
        }
        web.loadUrl("https://" + HOST + "/IGA_PLU.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
                "(function(){try{return window.handleAppBack&&window.handleAppBack()?'1':'';}catch(e){return '';}})()",
                new BackResult(this));
    }

    void goBackDefault() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (speech != null) {
            speech.destroy();
            speech = null;
        }
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE || fileCb == null) return;
        Uri[] uris = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                uris = new Uri[n];
                for (int i = 0; i < n; i++) uris[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                uris = new Uri[]{data.getData()};
            }
        }
        fileCb.onReceiveValue(uris);
        fileCb = null;
    }

    void voiceError(String code) {
        if (web == null) return;
        String safe = code == null ? "error" : code.replace("'", "");
        web.evaluateJavascript("window.__voiceError&&window.__voiceError('" + safe + "')", null);
    }

    void voiceResult(String text) {
        if (web == null) return;
        String quoted = JSONObject.quote(text == null ? "" : text);
        web.evaluateJavascript("window.__voiceResult&&window.__voiceResult(" + quoted + ")", null);
    }

    void ensureRecognizer() {
        if (speech != null) return;
        if (!SpeechRecognizer.isRecognitionAvailable(this)) return;
        speech = SpeechRecognizer.createSpeechRecognizer(this);
        speech.setRecognitionListener(new Listen(this));
    }

    void startListening(String lang) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingLang = lang;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
            voiceError("not-allowed");
            return;
        }
        ensureRecognizer();
        if (speech == null) {
            voiceError("not-supported");
            return;
        }
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Dites le produit");
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 8000L);
        try {
            speech.cancel();
        } catch (RuntimeException ignored) {
            /* déjà arrêté */
        }
        speech.startListening(intent);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REQ_AUDIO && pendingLang != null
                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            String lang = pendingLang;
            pendingLang = null;
            startListening(lang);
        }
    }

    static final class BackResult implements ValueCallback<String> {
        private final MainActivity host;

        BackResult(MainActivity host) {
            this.host = host;
        }

        @Override
        public void onReceiveValue(String value) {
            if (value != null && value.indexOf('1') >= 0) return;
            host.goBackDefault();
        }
    }

    static final class StartTask implements Runnable {
        private final MainActivity host;
        private final String lang;

        StartTask(MainActivity host, String lang) {
            this.host = host;
            this.lang = lang;
        }

        @Override
        public void run() {
            host.startListening(lang);
        }
    }

    static final class StopTask implements Runnable {
        private final MainActivity host;
        private final boolean cancel;

        StopTask(MainActivity host, boolean cancel) {
            this.host = host;
            this.cancel = cancel;
        }

        @Override
        public void run() {
            if (host.speech == null) return;
            try {
                if (cancel) host.speech.cancel();
                else host.speech.stopListening();
            } catch (RuntimeException ignored) {
                /* le moteur a déjà fini */
            }
        }
    }

    public static final class Voice {
        private final MainActivity host;

        Voice(MainActivity host) {
            this.host = host;
        }

        @JavascriptInterface
        public void start(String lang) {
            String use = (lang == null || lang.trim().length() == 0) ? "fr-CA" : lang;
            host.runOnUiThread(new StartTask(host, use));
        }

        @JavascriptInterface
        public void stop() {
            host.runOnUiThread(new StopTask(host, false));
        }

        @JavascriptInterface
        public void cancel() {
            host.runOnUiThread(new StopTask(host, true));
        }
    }

    static final class Listen implements RecognitionListener {
        private final MainActivity host;

        Listen(MainActivity host) {
            this.host = host;
        }

        @Override
        public void onReadyForSpeech(Bundle params) {
        }

        @Override
        public void onBeginningOfSpeech() {
        }

        @Override
        public void onRmsChanged(float rmsdB) {
        }

        @Override
        public void onBufferReceived(byte[] buffer) {
        }

        @Override
        public void onEndOfSpeech() {
        }

        @Override
        public void onPartialResults(Bundle partial) {
        }

        @Override
        public void onEvent(int eventType, Bundle params) {
        }

        @Override
        public void onResults(Bundle results) {
            ArrayList<String> list = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (list == null || list.isEmpty()) host.voiceError("no-match");
            else host.voiceResult(list.get(0));
        }

        @Override
        public void onError(int error) {
            String code = "error";
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS || error == SpeechRecognizer.ERROR_AUDIO) code = "not-allowed";
            else if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) code = "network";
            else if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) code = "no-match";
            else if (error == SpeechRecognizer.ERROR_CLIENT) code = "aborted";
            host.voiceError(code);
        }
    }

    static final class Chooser extends WebChromeClient {
        private final MainActivity host;

        Chooser(MainActivity host) {
            this.host = host;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (host.fileCb != null) host.fileCb.onReceiveValue(null);
            host.fileCb = callback;
            try {
                host.startActivityForResult(params.createIntent(), REQ_FILE);
            } catch (RuntimeException e) {
                host.fileCb = null;
                callback.onReceiveValue(null);
                return false;
            }
            return true;
        }
    }

    static final class AssetClient extends WebViewClient {
        private final MainActivity host;

        AssetClient(MainActivity host) {
            this.host = host;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || uri.getHost() == null || !HOST.equalsIgnoreCase(uri.getHost())) return null;
            String path = uri.getPath();
            if (path == null || path.length() == 0 || "/".equals(path)) path = "/IGA_PLU.html";
            if (path.charAt(0) == '/') path = path.substring(1);
            if (path.indexOf("..") >= 0 || path.indexOf('\\') >= 0) {
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
            try {
                InputStream in = host.getAssets().open(path);
                return new WebResourceResponse(mime(path), charset(path), in);
            } catch (IOException e) {
                return null;
            }
        }
    }

    static String charset(String path) {
        String m = mime(path);
        if (m.startsWith("image/") || "application/pdf".equals(m) || "application/wasm".equals(m)) return null;
        return "utf-8";
    }

    static String mime(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".pdf")) return "application/pdf";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }
}
