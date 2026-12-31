package mx.antojolisto.negocio;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static volatile boolean open;

    private final BackToFront backToFront = new BackToFront();

    /** La app se está viendo, así que ella misma avisa. Con la pantalla apagada o bloqueada no cuenta. */
    static boolean isVisible(Context context) {
        return open && !context.getSystemService(KeyguardManager.class).isKeyguardLocked();
    }

    /** Está al frente, aunque la tape el bloqueo de la tableta. */
    static boolean isOpen() {
        return open;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TelevisionPlugin.class);
        registerPlugin(OrderAlertsPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Mostrador, Cocina y Tele se miran sin tocarlos: la pantalla no se apaga mientras la app esté al frente.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Android dibuja la app detrás de la hora, de sus botones y del teclado. Aquí se le deja libre ese espacio.
        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets covered = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(covered.left, covered.top, covered.right, covered.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        // El reposo solo se avisa a quien ya está corriendo. El arranque completo está en AndroidManifest.xml.
        // Muchas teles se van a su inicio al apagarse, y a los pocos segundos Android congela lo que quedó atrás: por eso
        // la app regresa al frente desde que se apaga la pantalla, y no solo al encenderla.
        IntentFilter screen = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        screen.addAction(Intent.ACTION_SCREEN_ON);
        ContextCompat.registerReceiver(this, backToFront, screen, ContextCompat.RECEIVER_NOT_EXPORTED);

        if (bridge != null) {
            bridge.addWebViewListener(new ReopenWhenLost());
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        open = true;
        OrderAlerts.opened(this);
    }

    @Override
    public void onStop() {
        open = false;
        OrderAlerts.takeOver(this);
        super.onStop();
    }

    @Override
    public void onDestroy() {
        unregisterReceiver(backToFront);
        super.onDestroy();
    }

    /**
     * Si a Android le falta memoria puede cerrar la página y dejar la app viva, en blanco. Se vuelve a abrir sola: lo
     * vendido ya está guardado en el equipo.
     */
    private final class ReopenWhenLost extends WebViewListener {

        @Override
        public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }
}
