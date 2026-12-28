package mx.antojolisto.negocio;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** La tele arrancó, o entró o salió del reposo: la app vuelve al frente sin que nadie tome el control. */
public class BackToFront extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (TelevisionPlugin.opensAlone(context)) {
            context.startActivity(
                new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            );
        }
    }
}
