package mx.antojolisto.negocio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.PowerManager;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * El aviso de que alguien ordenó desde la app, cuando esta no se está viendo: con la pantalla apagada, en otra aplicación o
 * cerrada. Con la app a la vista no hace nada, porque ella misma avisa.
 */
final class OrderAlerts {

    /** Qué pedido abrir al tocar el aviso. */
    static final String PICKUP = "pickup";

    private static final String CHANNEL = "pedidos-de-la-app";
    private static final String STORED_AS = "avisos";
    private static final String DEVICE = "device";
    private static final int WAITING = 1;
    private static final int MISSED = 2;
    private static final long SCREEN_ON_MS = 15_000;
    private static final long MISSED_MS = 12 * 60 * 60 * 1000L;

    /** Lo que nadie ha contestado y hasta cuándo se espera, para retomarlo si dejan de ver la app. */
    private static final Map<String, Long> pending = new ConcurrentHashMap<>();

    private OrderAlerts() {}

    static boolean areAllowed(Context context) {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            return false;
        }

        // Android también deja callar solo este tipo de aviso.
        NotificationChannel channel = context.getSystemService(NotificationManager.class).getNotificationChannel(CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /** El equipo de la tienda en la que está vinculada esta tableta, o nulo si ya no avisa. */
    static void follow(Context context, String device) {
        SharedPreferences.Editor saved = settings(context).edit();
        if (device == null) {
            saved.remove(DEVICE).apply();
            pending.clear();
            NotificationManagerCompat.from(context).cancelAll();
            return;
        }

        saved.putString(DEVICE, device).apply();
        createChannel(context);
    }

    static boolean isFollowing(Context context) {
        return settings(context).contains(DEVICE);
    }

    static void receive(Context context, Map<String, String> message) {
        // Si la tableta cambió de tienda, lo que le manden a la anterior no es suyo.
        String device = settings(context).getString(DEVICE, null);
        String pickup = message.get(PICKUP);
        if (device == null || !device.equals(message.get(DEVICE)) || pickup == null) {
            return;
        }

        String kind = message.get("kind");
        if ("waiting".equals(kind)) {
            long endsAt = System.currentTimeMillis() + readSeconds(message) * 1000;
            pending.put(pickup, endsAt);
            if (!MainActivity.isVisible() && ring(context, pickup, endsAt, true)) {
                turnScreenOn(context);
            }

            return;
        }

        pending.remove(pickup);
        NotificationManagerCompat.from(context).cancel(pickup, WAITING);
        if ("missed".equals(kind) && !MainActivity.isVisible() && tellMissed(context, pickup)) {
            turnScreenOn(context);
        }
    }

    /** La app ya lo enseña y suena ella. Hasta entonces sigue la tableta: al prenderse, la app tarda en ponerse al día. */
    static void hush(Context context) {
        cancel(context, WAITING);
    }

    /** Alguien abrió la app: ya se enteró de lo que se quedó sin contestar. */
    static void opened(Context context) {
        cancel(context, MISSED);
    }

    /** Dejaron de ver la app sin contestar. No prende la pantalla: la acaban de apagar. */
    static void takeOver(Context context) {
        long now = System.currentTimeMillis();
        pending.values().removeIf(endsAt -> endsAt <= now);
        pending.forEach((pickup, endsAt) -> ring(context, pickup, endsAt, false));
    }

    private static void cancel(Context context, int id) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            if (shown.getId() == id) {
                manager.cancel(shown.getTag(), id);
            }
        }
    }

    /**
     * No dice quién pidió ni su teléfono: se ve con la pantalla bloqueada, a la vista de cualquiera.
     *
     * @param takesScreen Como una llamada: con la pantalla apagada abre la app en ese pedido, y si están usando otra
     *     aplicación el letrero se queda arriba hasta que lo atiendan.
     */
    private static boolean ring(Context context, String pickup, long endsAt, boolean takesScreen) {
        NotificationCompat.Builder builder = write(context, pickup)
            .setContentTitle(context.getString(R.string.alert_waiting))
            .setContentText(context.getString(R.string.alert_waiting_detail))
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setTimeoutAfter(Math.max(1, endsAt - System.currentTimeMillis()))
            .setWhen(endsAt)
            .setUsesChronometer(true)
            .setChronometerCountDown(true);
        if (takesScreen) {
            builder.setFullScreenIntent(open(context, pickup), true);
        }

        Notification alert = builder.build();

        // Suena sin parar hasta que alguien lo atienda o se acabe el tiempo.
        alert.flags |= Notification.FLAG_INSISTENT;
        return show(context, pickup, WAITING, alert);
    }

    private static boolean tellMissed(Context context, String pickup) {
        Notification alert = write(context, pickup)
            .setContentTitle(context.getString(R.string.alert_missed))
            .setContentText(context.getString(R.string.alert_missed_detail))
            .setTimeoutAfter(MISSED_MS)
            .build();
        return show(context, pickup, MISSED, alert);
    }

    private static NotificationCompat.Builder write(Context context, String pickup) {
        return new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_alert)
            .setColor(context.getColor(R.color.alert))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(open(context, pickup));
    }

    private static PendingIntent open(Context context, String pickup) {
        Intent open = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(PICKUP, pickup);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(context, pickup.hashCode(), open, flags);
    }

    private static boolean show(Context context, String pickup, int id, Notification alert) {
        createChannel(context);
        try {
            NotificationManagerCompat.from(context).notify(pickup, id, alert);
            return areAllowed(context);
        } catch (SecurityException silenced) {
            // Le quitaron el permiso de avisar. La app lo revisa al abrirse y lo dice.
            return false;
        }
    }

    /** Una tableta no prende la pantalla con un aviso, y así nadie ve de dónde viene el sonido. */
    @SuppressWarnings("deprecation")
    private static void turnScreenOn(Context context) {
        PowerManager power = context.getSystemService(PowerManager.class);
        power
            .newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP, "antojolisto:pedido")
            .acquire(SCREEN_ON_MS);
    }

    private static void createChannel(Context context) {
        // Por nombre y no por número: el número cambia entre versiones, y Android guarda este tal como se creó.
        Uri sound = new Uri.Builder()
            .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
            .authority(context.getPackageName())
            .appendPath("raw")
            .appendPath("pedido")
            .build();
        NotificationChannel channel = new NotificationChannel(
            CHANNEL,
            context.getString(R.string.alert_channel),
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription(context.getString(R.string.alert_channel_detail));
        channel.setSound(
            sound,
            new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        );
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    private static long readSeconds(Map<String, String> message) {
        try {
            return Math.max(1, Long.parseLong(message.getOrDefault("seconds", "")));
        } catch (NumberFormatException unknown) {
            return 60;
        }
    }

    private static SharedPreferences settings(Context context) {
        return context.getSharedPreferences(STORED_AS, Context.MODE_PRIVATE);
    }
}
