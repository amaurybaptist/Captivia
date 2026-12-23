import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor 7 (D-11, W6-03). L'app embarque l'export statique `out/` produit par
 * `npm run build:mobile` : JAMAIS de `server.url` (contenu distant = rejet Apple 4.2).
 * Origines de la WebView à autoriser dans CORS_ORIGIN du backend :
 *   iOS     capacitor://localhost
 *   Android https://localhost
 * Voir docs/MOBILE.md.
 */
const config: CapacitorConfig = {
  appId: 'app.captivia',
  appName: 'Captivia',
  webDir: 'out',
  // Projets natifs rangés sous mobile/ (Android versionné ; iOS à créer sur un Mac, voir docs/MOBILE.md).
  // Fond avant le premier affichage : papier du thème clair. Android l'ajuste au dernier thème choisi
  // (MainActivity.java). Pas de `adjustMarginsForEdgeToEdge` : les feuilles de style réservent déjà
  // les barres du système avec env(safe-area-inset-*), la marge serait comptée deux fois.
  android: { path: 'mobile/android', backgroundColor: '#f6f3ec' },
  ios: { path: 'mobile/ios', backgroundColor: '#f6f3ec' },
  server: {
    // Valeurs par défaut de Capacitor 7, explicitées car elles fixent les origines CORS ci-dessus.
    androidScheme: 'https',
    iosScheme: 'capacitor',
    hostname: 'localhost',
  },
  plugins: {
    // Contenu sous la barre d'état ; couleur de ses icônes : src/lib/native-appearance.ts.
    StatusBar: { overlaysWebView: true },
    LocalNotifications: {
      smallIcon: 'ic_stat_captivia',
      iconColor: '#2F5D46',
    },
    // Push natif (W6-07, FCM / APNs) : notification affichée aussi quand l'app est au premier plan.
    // Icône et couleur Android : meta-data `com.google.firebase.messaging.default_notification_*`
    // (docs/MOBILE.md § 7.3) et options envoyées par l'API.
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
