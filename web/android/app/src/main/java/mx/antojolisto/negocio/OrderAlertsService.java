package mx.antojolisto.negocio;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Por aquí llama el servidor. Android despierta a la app solo para esto, aunque esté cerrada. */
public class OrderAlertsService extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(RemoteMessage message) {
        OrderAlerts.receive(this, message.getData());
    }

    @Override
    public void onNewToken(String token) {
        OrderAlertsPlugin.renew();
    }
}
