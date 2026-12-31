import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { formatTime, Icon, Note, Order, orderNumber, Sheet } from 'shared';
import { OrderHistoryEntry } from '../../api/types';
import { ShopStore } from '../../shop/shop-store';
import { Speaker } from '../../ui/speaker';
import {
  cameraProblem,
  CameraSide,
  countCameras,
  lastSide,
  openCamera,
  rememberSide,
} from './camera';
import { openQrReader } from './qr-reader';
import { identify, Scanned } from './scanned';

/** Entre una mirada y otra. La tableta más lenta alcanza a leer y a pintar. */
const BETWEEN_MS = 120;

/** Si nadie enseña nada, la cámara se apaga: olvidada todo el turno, calienta la tableta y se acaba la pila. */
const PATIENCE_MS = 60_000;

/** El mismo código sigue frente a la cámara un rato: solo se contesta otra vez si se quitó. */
const FORGET_MS = 3_000;

/** El "bip" de una caja. */
const BEEP: readonly Note[] = [{ pitch: 1568, at: 0, length: 0.12 }];
const LOUDNESS = 0.5;

interface Answer {
  readonly title: string;
  readonly detail: string;
  /** El pedido que se puede ver aunque ya no haya nada que hacerle. */
  readonly order: Order | null;
}

/**
 * La cámara que lee el QR del cliente y abre su pedido. Si algo no cuadra lo dice y sigue mirando: para el siguiente no hay
 * que tocar nada. Nunca es obligatorio, el pedido también está en la lista.
 */
@Component({
  selector: 'app-scanner-sheet',
  imports: [Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './scanner-sheet.css',
  template: `
    <al-sheet heading="Escanea su QR" (closed)="closed.emit()">
      <div class="view" [class.mirrored]="side() === 'user'">
        <video #video muted playsinline aria-hidden="true"></video>
        <svg class="corners" viewBox="0 0 100 100" aria-hidden="true">
          <path
            d="M2 17V9a7 7 0 0 1 7-7h8M83 2h8a7 7 0 0 1 7 7v8M98 83v8a7 7 0 0 1-7 7h-8M17 98H9a7 7 0 0 1-7-7v-8"
          />
        </svg>
        @switch (state()) {
          @case ('opening') {
            <p class="wait" role="status">Abriendo la cámara…</p>
          }
          @case ('resting') {
            <div class="wait">
              <p>La cámara se apagó para ahorrar pila</p>
              <button type="button" class="button" (click)="start()">Seguir escaneando</button>
            </div>
          }
          @case ('failed') {
            <div class="wait">
              <al-icon name="camera" [size]="40" />
              <button type="button" class="button" (click)="start()">Intentar de nuevo</button>
            </div>
          }
        }
      </div>
      <div class="answer" aria-live="polite" [class.attention]="answer() !== null || problem()">
        @if (problem(); as text) {
          <al-icon name="warning" [size]="28" />
          <p>
            <strong>{{ text }}</strong> Mientras, búscalo por su número en la lista.
          </p>
        } @else if (answer(); as said) {
          <al-icon name="warning" [size]="28" />
          <p>
            <strong>{{ said.title }}</strong> {{ said.detail }}
          </p>
        } @else {
          <al-icon name="qr" [size]="28" />
          <p>Acerca el celular del cliente a la cámara. Su pedido se abre solo.</p>
        }
      </div>
      <div class="tools">
        @if (answer()?.order; as order) {
          <button type="button" class="button" (click)="found.emit(order)">Ver pedido</button>
        }
        @if (cameras() > 1) {
          <button type="button" class="button" (click)="turn()">
            <al-icon name="camera" [size]="22" /> Cambiar cámara
          </button>
        }
      </div>
    </al-sheet>
  `,
})
export class ScannerSheet {
  /** El pedido que se escaneó y hay que abrir. */
  readonly found = output<Order>();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  private readonly speaker = inject(Speaker);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  protected readonly side = signal<CameraSide>(lastSide());
  protected readonly cameras = signal(0);
  protected readonly state = signal<'opening' | 'looking' | 'resting' | 'failed'>('opening');
  protected readonly problem = signal<string | null>(null);
  private readonly scanned = signal<Scanned | null>(null);
  private readonly delivered = computed(() => {
    const scanned = this.scanned();
    return scanned?.kind === 'finished' && scanned.order.deliveredAt !== null
      ? scanned.order
      : null;
  });

  /** Quién lo entregó solo lo sabe el servidor. Sin internet se dice nada más la hora. */
  private readonly history = httpResource<readonly OrderHistoryEntry[]>(() => {
    const order = this.delivered();
    return order && this.shop.online() ? `/api/device/orders/${order.id}/history` : undefined;
  });
  protected readonly answer = computed(() => {
    const scanned = this.scanned();
    return scanned === null ? null : this.explain(scanned);
  });

  private readonly attempt = signal(0);
  private seen: { readonly text: string; readonly at: number } | null = null;

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const side = this.side();
      const watching = new AbortController();
      onCleanup(() => {
        watching.abort();
      });
      untracked(() => void this.watch(side, watching.signal));
    });

    // Al salir de la app la cámara no se queda prendida.
    const onHide = (): void => {
      if (document.visibilityState === 'hidden' && this.state() === 'looking') {
        this.closed.emit();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', onHide);
    });
  }

  protected start(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  protected turn(): void {
    const side = this.side() === 'user' ? 'environment' : 'user';
    rememberSide(side);
    this.side.set(side);
  }

  private async watch(side: CameraSide, signal: AbortSignal): Promise<void> {
    this.state.set('opening');
    this.problem.set(null);
    const isOver = (): boolean => signal.aborted;
    let stream: MediaStream | null = null;
    const turnOff = (): void => {
      stream?.getTracks().forEach((track) => {
        track.stop();
      });
    };
    signal.addEventListener('abort', turnOff);
    try {
      stream = await openCamera(side);
      const read = await openQrReader();
      if (isOver()) {
        return;
      }

      const video = this.video().nativeElement;
      video.srcObject = stream;
      await video.play();
      this.cameras.set(await countCameras());
      this.state.set('looking');
      const limit = performance.now() + PATIENCE_MS;
      while (!isOver() && performance.now() < limit) {
        const text = await read(video);
        if (text !== null && !isOver()) {
          this.look(text);
        }

        await new Promise((resolve) => setTimeout(resolve, BETWEEN_MS));
      }

      if (!isOver()) {
        this.state.set('resting');
      }
    } catch (error) {
      if (!isOver()) {
        this.state.set('failed');
        this.problem.set(cameraProblem(error));
      }
    } finally {
      turnOff();
    }
  }

  private look(text: string): void {
    const now = performance.now();
    const isSame = this.seen?.text === text && now - this.seen.at < FORGET_MS;
    this.seen = { text, at: now };
    const state = this.shop.state();
    if (isSame || state === null) {
      return;
    }

    const scanned = identify(text, state);
    if ('vibrate' in navigator) {
      navigator.vibrate(60);
    }

    if (scanned.kind === 'waiting') {
      this.speaker.play(BEEP, LOUDNESS);
      this.found.emit(scanned.order);
    } else {
      this.scanned.set(scanned);
    }
  }

  private explain(scanned: Scanned): Answer {
    switch (scanned.kind) {
      case 'waiting':
      case 'finished': {
        const { order } = scanned;
        const title = `Pedido ${orderNumber(order)}${order.customerName ? ` de ${order.customerName}` : ''}`;
        return order.deliveredAt === null
          ? { title, detail: `Está cancelado: ${order.cancelReason ?? 'sin motivo'}.`, order }
          : { title, detail: this.explainDelivery(order.deliveredAt), order };
      }
      case 'unanswered':
        return {
          title: `${scanned.pickup.customerName ?? 'Este cliente'} todavía espera respuesta`,
          detail: 'Contéstalo en la barra azul de abajo para que llegue a Cocina.',
          order: null,
        };
      case 'missing':
        return {
          title: 'No está entre los pedidos de hoy',
          detail: 'Puede ser de otro día. Si no, búscalo por su número en la lista.',
          order: null,
        };
      case 'elsewhere':
        return {
          title: 'Ese pedido no es de esta tienda',
          detail: 'Pídele que abra el que hizo aquí.',
          order: null,
        };
      case 'unknown':
        return {
          title: 'Ese QR no es de un pedido',
          detail: 'Pídele que abra su pedido en Antojo Listo.',
          order: null,
        };
    }
  }

  private explainDelivery(deliveredAt: string): string {
    const entries = this.history.hasValue() ? this.history.value() : [];
    const who = entries
      .filter(({ at }) => Date.parse(at) === Date.parse(deliveredAt))
      .at(-1)?.person;
    const time = formatTime(deliveredAt, this.shop.state()?.business.timezone ?? 'UTC');
    const at = `${time.startsWith('1:') ? 'la' : 'las'} ${time}`;
    // La hora ya termina en punto: "7:40 p.m."
    return `Ya se entregó a ${at}${who ? ` Lo entregó ${who}.` : ''}`;
  }
}
