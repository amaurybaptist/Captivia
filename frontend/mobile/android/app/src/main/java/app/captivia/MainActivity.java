package app.captivia;

import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

/**
 * Écran unique de l'app, bord à bord sur toutes les versions d'Android (imposé depuis Android 15).
 * Les marges des barres système restent gérées par les feuilles de style (env(safe-area-inset-*)).
 */
public class MainActivity extends BridgeActivity {

    /** Avant cette version, la WebView ne transmet pas les barres système à env(safe-area-inset-*). */
    private static final int WEBVIEW_WITH_SAFE_AREAS = 140;

    /** L'écran de lancement s'efface au premier affichage de l'app, au plus tard après ce délai. */
    private static final long SPLASH_MAX_MS = 3_000;

    private static final int PAPER_LIGHT = Color.parseColor("#FFFFFF");
    private static final int PAPER_NATURAL = Color.parseColor("#F6F3EC");
    private static final int PAPER_DARK = Color.parseColor("#121714");
    private static final String PREFERENCES = "appearance";
    private static final String DARK = "dark";
    private static final String THEME = "theme";

    private boolean ready = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        long startedAt = SystemClock.uptimeMillis();
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !ready && SystemClock.uptimeMillis() - startedAt < SPLASH_MAX_MS);
        registerPlugin(AppearancePlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() == null) return;
        paint(lastKnownTheme());
        ViewCompat.setOnApplyWindowInsetsListener(container(), MainActivity::fitToBarsAndKeyboard);
    }

    /** Thème choisi dans l'app : fond, barres du système, et premier fond du prochain lancement. */
    void applyAppearance(String theme) {
        ready = true;
        preferences().edit().putBoolean(DARK, "dark".equals(theme)).putString(THEME, theme).apply();
        paint(theme);
    }

    private void paint(String theme) {
        boolean dark = "dark".equals(theme);
        SystemBarStyle status = dark
            ? SystemBarStyle.dark(Color.TRANSPARENT)
            : SystemBarStyle.light(Color.TRANSPARENT, PAPER_DARK);
        SystemBarStyle navigation = dark
            ? SystemBarStyle.dark(Color.TRANSPARENT)
            : SystemBarStyle.light(Color.TRANSPARENT, PAPER_DARK);
        EdgeToEdge.enable(this, status, navigation);
        int paper = dark ? PAPER_DARK : "natural".equals(theme) ? PAPER_NATURAL : PAPER_LIGHT;
        container().setBackgroundColor(paper);
        getBridge().getWebView().setBackgroundColor(paper);
    }

    private View container() {
        return (View) getBridge().getWebView().getParent();
    }

    private SharedPreferences preferences() {
        return getSharedPreferences(PREFERENCES, MODE_PRIVATE);
    }

    private String lastKnownTheme() {
        String saved = preferences().getString(THEME, null);
        if ("light".equals(saved) || "natural".equals(saved) || "dark".equals(saved)) return saved;
        int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return preferences().getBoolean(DARK, night == Configuration.UI_MODE_NIGHT_YES) ? "dark" : "light";
    }

    /**
     * Clavier : la WebView se termine au-dessus de lui (Android ne redimensionne plus une app bord à
     * bord). Barres : laissées aux feuilles de style si la WebView sait les transmettre, sinon
     * réservées ici, sans les transmettre une seconde fois.
     */
    private static WindowInsetsCompat fitToBarsAndKeyboard(View container, WindowInsetsCompat insets) {
        int bars = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
        Insets edges = insets.getInsets(bars);
        int keyboard = insets.isVisible(WindowInsetsCompat.Type.ime())
            ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            : 0;
        Insets forStyles;
        if (webViewMajorVersion() >= WEBVIEW_WITH_SAFE_AREAS) {
            container.setPadding(0, 0, 0, keyboard);
            forStyles = keyboard > 0 ? Insets.of(edges.left, edges.top, edges.right, 0) : edges;
        } else {
            container.setPadding(edges.left, edges.top, edges.right, Math.max(edges.bottom, keyboard));
            forStyles = Insets.NONE;
        }
        return new WindowInsetsCompat.Builder(insets)
            .setInsets(WindowInsetsCompat.Type.systemBars(), forStyles)
            .setInsets(WindowInsetsCompat.Type.displayCutout(), forStyles)
            .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
            .build();
    }

    private static int webViewMajorVersion() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return 0;
        PackageInfo webView = WebView.getCurrentWebViewPackage();
        if (webView == null || webView.versionName == null) return 0;
        try {
            return Integer.parseInt(webView.versionName.split("\\.")[0]);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
