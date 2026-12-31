package mx.antojolisto.negocio;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import java.lang.ref.WeakReference;

/** Enciende y apaga los avisos con la app sin ver, y le dice a la página qué pedido tocaron. */
@CapacitorPlugin(
    name = "OrderAlerts",
    permissions = @Permission(alias = OrderAlertsPlugin.ALERTS, strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class OrderAlertsPlugin extends Plugin {

    static final String ALERTS = "alerts";

    private static WeakReference<OrderAlertsPlugin> current = new WeakReference<>(null);

    /** Google cambió la dirección de esta tableta. Con la app cerrada no importa: al abrirla se registra otra vez. */
    static void renew() {
        OrderAlertsPlugin plugin = current.get();
        if (plugin != null) {
            plugin.notifyListeners("renewed", new JSObject());
        }
    }

    @Override
    public void load() {
        current = new WeakReference<>(this);
        tellOpened(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        tellOpened(intent);
    }

    /** Sin los servicios de Google, o en una versión armada sin Firebase, la app solo avisa mientras se ve. */
    @PluginMethod
    public void describe(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("supported", !FirebaseApp.getApps(getContext()).isEmpty());
        answer.put("allowed", OrderAlerts.areAllowed(getContext()));
        call.resolve(answer);
    }

    @PluginMethod
    public void allow(PluginCall call) {
        PermissionState state = getPermissionState(ALERTS);
        boolean canAsk = state == PermissionState.PROMPT || state == PermissionState.PROMPT_WITH_RATIONALE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && canAsk) {
            requestPermissionForAlias(ALERTS, call, "answered");
            return;
        }

        // Ya dijeron que no, o los apagaron: Android solo deja encenderlos en sus ajustes.
        getActivity()
            .startActivity(
                new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            );
        call.resolve();
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void follow(PluginCall call) {
        String device = call.getString("device");
        if (device == null) {
            call.reject("Falta el equipo");
            return;
        }

        FirebaseMessaging.getInstance()
            .getToken()
            .addOnCompleteListener(task -> {
                if (!task.isSuccessful()) {
                    call.reject("Google no dio la dirección de esta tableta");
                    return;
                }

                OrderAlerts.follow(getContext(), device);
                JSObject answer = new JSObject();
                answer.put("token", task.getResult());
                call.resolve(answer);
            });
    }

    @PluginMethod
    public void hush(PluginCall call) {
        OrderAlerts.hush(getContext());
        call.resolve();
    }

    /** La tableta dejó de ser un mostrador. Su dirección se borra también en Google: la tienda anterior ya no la alcanza. */
    @PluginMethod
    public void forget(PluginCall call) {
        if (OrderAlerts.isFollowing(getContext())) {
            OrderAlerts.follow(getContext(), null);
            if (!FirebaseApp.getApps(getContext()).isEmpty()) {
                FirebaseMessaging.getInstance().deleteToken();
            }
        }

        call.resolve();
    }

    private void tellOpened(Intent intent) {
        String pickup = intent == null ? null : intent.getStringExtra(OrderAlerts.PICKUP);
        if (pickup != null) {
            // Si Android vuelve a armar la pantalla, el mismo aviso no se abre dos veces.
            intent.removeExtra(OrderAlerts.PICKUP);
            JSObject opened = new JSObject();
            opened.put("pickup", pickup);
            notifyListeners("opened", opened, true);
        }
    }
}
