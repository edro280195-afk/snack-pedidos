package mx.antojolisto.negocio;

import android.app.UiModeManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Le dice a la app si está en una tele y si puede abrirse sola al encenderla. */
@CapacitorPlugin(name = "Television")
public class TelevisionPlugin extends Plugin {

    static boolean isTelevision(Context context) {
        UiModeManager screen = (UiModeManager) context.getSystemService(Context.UI_MODE_SERVICE);
        return screen.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
    }

    /**
     * Android no deja que una app se abra sola, salvo que la persona le permita mostrarse sobre las demás. Quien no lo
     * permitió no quiere que se abra: por eso se pide también en las versiones que no lo exigen.
     */
    static boolean opensAlone(Context context) {
        return isTelevision(context) && Settings.canDrawOverlays(context);
    }

    @PluginMethod
    public void describe(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("isTelevision", isTelevision(getContext()));
        answer.put("opensAlone", opensAlone(getContext()));
        call.resolve(answer);
    }

    @PluginMethod
    public void askToOpenAlone(PluginCall call) {
        Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app));
        } catch (ActivityNotFoundException missing) {
            // Hay teles sin esa pantalla. En los datos de la app también se llega a sus permisos.
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        }

        call.resolve();
    }
}
