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
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).applyAppearance(dark);
            call.resolve();
        });
    }
}
