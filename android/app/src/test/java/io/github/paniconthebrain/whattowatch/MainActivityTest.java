package io.github.paniconthebrain.whattowatch;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Intent;
import android.net.Uri;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;

import java.util.Map;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {28, 34})
public class MainActivityTest {
    private final MainActivity app = Robolectric.buildActivity(MainActivity.class).setup().get();
    private final WebView web = (WebView) ((ViewGroup) app.findViewById(android.R.id.content)).getChildAt(0);

    @Test
    public void opensItsOwnPage() {
        assertEquals(MainActivity.START, Shadows.shadowOf(web).getLastLoadedUrl());
        assertNotNull(Shadows.shadowOf(web).getJavascriptInterface("Native"));
    }

    @Test
    public void everyFileThePageNeedsIsPacked() throws Exception {
        for (String file : new String[] {"index.html", "style.css", "app.js", "suggest.js", "picker.js", "fonts/figtree-latin-wght-normal.woff2"}) {
            WebResourceResponse r = web.getWebViewClient().shouldInterceptRequest(web, ask("https://" + MainActivity.HOST + "/" + file));
            assertEquals(file, MainActivity.typeOf(file), r.getMimeType());
            assertTrue(file, r.getData().read() >= 0);
        }
        assertEquals(404, web.getWebViewClient().shouldInterceptRequest(web, ask("https://" + MainActivity.HOST + "/nope.js")).getStatusCode());
        assertNull(web.getWebViewClient().shouldInterceptRequest(web, ask("https://graphql.anilist.co/")));
    }

    @Test
    public void otherSitesOpenInTheBrowser() {
        assertFalse(web.getWebViewClient().shouldOverrideUrlLoading(web, ask(MainActivity.START)));
        assertTrue(web.getWebViewClient().shouldOverrideUrlLoading(web, ask("https://example.com/")));
        Intent opened = Shadows.shadowOf(app).getNextStartedActivity();
        assertEquals("https://example.com/", opened.getDataString());
    }

    private static WebResourceRequest ask(String url) {
        return new WebResourceRequest() {
            @Override public Uri getUrl() { return Uri.parse(url); }
            @Override public boolean isForMainFrame() { return true; }
            @Override public boolean isRedirect() { return false; }
            @Override public boolean hasGesture() { return true; }
            @Override public String getMethod() { return "GET"; }
            @Override public Map<String, String> getRequestHeaders() { return Map.of(); }
        };
    }
}
