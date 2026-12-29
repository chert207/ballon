package com.ballon.app;

import android.app.Activity;
import android.content.ContentValues;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.OutputStream;
import java.util.Locale;

/**
 * Единственный экран приложения: WebView с офлайн-редактором из папки assets.
 * Наружу (в JS) отдаётся только один мост — AndroidBridge.saveImage(),
 * который кладёт готовый PNG в Галерею (Pictures/Ballon).
 */
public class MainActivity extends Activity {

    private static final String START_URL = "file:///android_asset/index.html";
    private static final String FALLBACK_URL = "about:blank";
    private static final int BG_COLOR = Color.parseColor("#0F1014");

    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(BG_COLOR);
        window.setNavigationBarColor(BG_COLOR);

        webView = new WebView(this);
        webView.setBackgroundColor(BG_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setLongClickable(false);
        webView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true;
            }
        });

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        s.setDefaultTextEncodingName("utf-8");
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Никаких внешних переходов: приложение работает только со своими файлами.
                Uri uri = request.getUrl();
                String scheme = uri == null ? "" : uri.getScheme();
                return !"file".equals(scheme);
            }
        });

        setContentView(webView);
        // Всегда загружаем редактор с чистого листа: рисование не хранится
        // между запусками, а пересоздание Activity из-за смены темы/шрифта
        // не должно показывать пустой или устаревший экран.
        webView.loadUrl(START_URL);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.loadUrl(FALLBACK_URL);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /**
     * Сначала спрашиваем веб-часть, открыто ли какое-то окно (цвет, стена, текст,
     * подтверждение). Если да — JS сам его закроет и вернёт true, и мы остаёмся
     * в приложении. Если нет — выходим.
     */
    @Override
    public void onBackPressed() {
        final WebView view = webView;
        if (view == null) {
            super.onBackPressed();
            return;
        }
        view.evaluateJavascript(
            "(function(){try{return !!(window.onAndroidBack && window.onAndroidBack());}catch(e){return false;}})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (!"true".equals(value)) {
                        finish();
                    }
                }
            }
        );
    }

    /**
     * Мост для сохранения рисунка. Вызывается из JS в фоновом потоке WebView,
     * поэтому запись файла не блокирует интерфейс.
     */
    private class Bridge {

        @JavascriptInterface
        public String saveImage(String base64, String filename) {
            if (base64 == null || base64.isEmpty()) {
                return "ERR:empty image";
            }
            try {
                String name = sanitizeName(filename);
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                if (bytes.length == 0) {
                    return "ERR:empty image";
                }

                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(
                    MediaStore.Images.Media.RELATIVE_PATH,
                    Environment.DIRECTORY_PICTURES + "/Ballon"
                );
                values.put(MediaStore.Images.Media.IS_PENDING, 1);

                Uri collection = MediaStore.Images.Media.getContentUri(
                    MediaStore.VOLUME_EXTERNAL_PRIMARY
                );
                Uri uri = getContentResolver().insert(collection, values);
                if (uri == null) {
                    return "ERR:cannot create file";
                }

                try (OutputStream out = getContentResolver().openOutputStream(uri, "w")) {
                    if (out == null) {
                        throw new IllegalStateException("output stream unavailable");
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception writeError) {
                    try {
                        getContentResolver().delete(uri, null, null);
                    } catch (Exception ignored) {
                        // ничего не остаётся, кроме как вернуть ошибку
                    }
                    return "ERR:" + describe(writeError);
                }

                ContentValues done = new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING, 0);
                getContentResolver().update(uri, done, null, null);
                return "OK:" + uri;
            } catch (Exception e) {
                return "ERR:" + describe(e);
            }
        }
    }

    private static String sanitizeName(String raw) {
        String name = raw == null ? "" : raw.replaceAll("[^A-Za-z0-9._-]", "_");
        if (name.isEmpty()) {
            name = "ballon.png";
        }
        if (!name.toLowerCase(Locale.ROOT).endsWith(".png")) {
            name = name + ".png";
        }
        return name;
    }

    private static String describe(Exception e) {
        String msg = e.getMessage();
        if (msg == null || msg.trim().isEmpty()) {
            msg = e.getClass().getSimpleName();
        }
        return msg;
    }
}
