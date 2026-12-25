package io.github.paniconthebrain.whattowatch;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.AtomicFile;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Shows the app's own pages, which are packed inside it, in a full-screen web view. */
public class MainActivity extends Activity {
    // Google reserves this name for apps' own files: it never reaches the internet.
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/index.html";

    private WebView web;
    private long started;
    private String insets = "";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        started = SystemClock.elapsedRealtime();
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#fdf3ea"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new Pages());
        setContentView(web);
        drawBehindBars();
        web.loadUrl(START);
    }

    /** The colours run under the status and navigation bars; the page keeps its text clear of them. */
    @SuppressWarnings("deprecation")
    private void drawBehindBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        web.setOnApplyWindowInsetsListener((view, all) -> {
            int top, bottom;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = Math.max(bars.bottom, all.getInsets(WindowInsets.Type.ime()).bottom);
            } else {
                top = all.getSystemWindowInsetTop();
                bottom = all.getSystemWindowInsetBottom();
            }
            float density = getResources().getDisplayMetrics().density;
            insets = "document.documentElement.style.setProperty('--top','" + Math.round(top / density) + "px');"
                    + "document.documentElement.style.setProperty('--bottom','" + Math.round(bottom / density) + "px');";
            web.evaluateJavascript(insets, null);
            return all;
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack ? onBack() : false", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    /** What the page may ask of the phone. Only the app's own page can ever load here. */
    class Bridge {
        private final AtomicFile list = new AtomicFile(new File(getFilesDir(), "list.json"));

        /** The watchlist, or nothing on the first start. */
        @JavascriptInterface
        public String load() {
            try {
                return new String(list.readFully(), StandardCharsets.UTF_8);
            } catch (IOException none) {
                return null;
            }
        }

        /** Replaces the file in one go, so a crash halfway leaves the old list. */
        @JavascriptInterface
        public boolean save(String text) {
            FileOutputStream out = null;
            try {
                out = list.startWrite();
                out.write(text.getBytes(StandardCharsets.UTF_8));
                list.finishWrite(out);
                return true;
            } catch (IOException full) {
                if (out != null) list.failWrite(out);
                Log.e("WhatToWatch", "The list couldn't be saved", full);
                return false;
            }
        }

        /** Hands a copy of the list to an app the user picks. */
        @JavascriptInterface
        public void share(String text) {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_SUBJECT, "My watchlist").putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(send, null)));
        }

        /** Dark or light icons in the status bar. */
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void bars(boolean darkIcons) {
            runOnUiThread(() -> {
                View decor = getWindow().getDecorView();
                int icons = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                int now = decor.getSystemUiVisibility();
                decor.setSystemUiVisibility(darkIcons ? now | icons : now & ~icons);
            });
        }
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            String path = String.valueOf(url.getPath()).replaceFirst("^/", "");
            try {
                String type = typeOf(path);
                return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, getAssets().open(path));
            } catch (IOException missing) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            view.evaluateJavascript(insets, null);
        }

        /** Android may stop the page to free memory. Without this the whole app would close. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            boolean justStarted = SystemClock.elapsedRealtime() - started < 5000;
            if (justStarted) finish(); // starting again would only go round in circles
            else recreate();
            return true;
        }

        /** Anything that isn't the app itself opens in the browser. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (HOST.equals(url.getHost())) return false;
            if ("https".equals(url.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException noBrowser) {
                    // Nothing on this phone can open it.
                }
            }
            return true;
        }
    }

    static String typeOf(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "text/plain";
    }
}
