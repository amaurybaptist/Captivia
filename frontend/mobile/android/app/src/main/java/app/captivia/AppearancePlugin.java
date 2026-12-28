package app.captivia;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Reçoit le thème choisi dans l'app (src/lib/native-appearance.ts). */
@CapacitorPlugin(name = "Appearance")
public class AppearancePlugin extends Plugin {

    @PluginMethod
    public void apply(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        String theme = call.getString("theme", dark ? "dark" : "light");
        final String palette = "natural".equals(theme) ? "natural" : "dark".equals(theme) ? "dark" : "light";
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).applyAppearance(palette);
            call.resolve();
        });
    }
}
