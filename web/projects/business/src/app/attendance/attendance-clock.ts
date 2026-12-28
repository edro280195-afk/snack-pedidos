import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { formatDuration, formatTime, Icon, Person, Sheet, workingSince } from 'shared';
import { AttendanceKind } from '../api/types';
import { Proof } from '../session/offline-access';
import { Session } from '../session/session';
import { openShop } from '../shop/open-shop';
import { ShopCover } from '../shop/shop-cover';
import { ShopStore } from '../shop/shop-store';
import { Action } from '../ui/action';
import { BackLink, PageHeader } from '../ui/page-header';
import { PasswordField } from '../ui/password-field';
import { PersonBadge } from '../ui/person-badge';
import { PinPad } from '../ui/pin-pad';
import { ProblemNote } from '../ui/problem-note';
import { WideScreen } from '../ui/wide-screen';
import { AttendanceMarks } from './attendance-marks';

/** La pantalla queda libre para el siguiente, aunque nadie toque "Listo". */
const RESULT_VISIBLE_MS = 10_000;

interface Selected {
  readonly person: Person;
  readonly kind: AttendanceKind;
}

interface Result {
  readonly title: string;
  readonly time: string;
  readonly worked: string | null;
  readonly offline: boolean;
}

/** Cada quien toca su nombre y pone su PIN al llegar y al irse. Quien está vendiendo no pierde la tableta. */
@Component({
  selector: 'app-attendance-clock',
  imports: [
    Icon,
    NgTemplateOutlet,
    PageHeader,
    PasswordField,
    PersonBadge,
    PinPad,
    ProblemNote,
    Sheet,
    ShopCover,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../access/who.css', './attendance-clock.css'],
  template: `
    @if (shop.state() === null) {
      <app-shop-cover class="wide" />
    } @else {
      <section class="people">
        <app-page-header heading="Entrada y salida" [back]="back" />
        <p class="soft">Toca tu nombre al llegar y al irte.</p>
        <ul>
          @for (row of people(); track row.person.id) {
            <li>
              <button
                type="button"
                class="person key"
                [attr.aria-pressed]="selected()?.person?.id === row.person.id"
                [disabled]="action.busy()"
                (click)="select(row.person, row.since === null ? 'in' : 'out')"
              >
                <app-person-badge [name]="row.person.name" [color]="row.person.color" />
                <span>
                  {{ row.person.name }}
                  @if (row.since) {
                    <small class="inside">Entró {{ row.since }}</small>
                  } @else {
                    <small>Sin entrada</small>
                  }
                </span>
              </button>
            </li>
          }
        </ul>
      </section>

      @if (screen.wide()) {
        <section class="pin">
          @if (selected() === null) {
            <h2>Toca tu nombre</h2>
            @if (hasPins) {
              <app-pin-pad [disabled]="true" />
            } @else {
              <al-icon name="clock" [size]="72" />
            }
          } @else {
            @if (result() === null) {
              <h2>{{ heading() }}</h2>
            }
            <ng-container [ngTemplateOutlet]="entry" />
          }
        </section>
      } @else if (selected()) {
        <al-sheet [heading]="heading()" (closed)="finish()">
          <div class="pin"><ng-container [ngTemplateOutlet]="entry" /></div>
        </al-sheet>
      }
    }

    <ng-template #entry>
      @if (result(); as done) {
        <div class="result" role="status">
          <al-icon name="check" [size]="56" />
          <h2>{{ done.title }}</h2>
          <p class="time">{{ done.time }}</p>
          @if (done.worked) {
            <p class="big">Trabajaste {{ done.worked }}</p>
          }
          @if (done.offline) {
            <p>Sin internet: se manda cuando vuelva.</p>
          }
        </div>
        <button type="button" class="button button-primary" (click)="finish()">Listo</button>
      } @else if (selected(); as chosen) {
        @if (usesPin()) {
          <p class="soft">Pon tu PIN</p>
          <app-pin-pad [disabled]="action.busy()" (completed)="mark(chosen, { pin: $event })" />
        } @else {
          <form (submit)="markWithPassword($event, chosen)">
            <app-password-field
              label="Tu contraseña"
              autocomplete="current-password"
              [(value)]="password"
            />
            <button
              type="submit"
              class="button button-primary"
              [disabled]="action.busy() || !password()"
            >
              Registrar {{ kindName(chosen.kind) }}
            </button>
          </form>
        }
        <app-problem-note [message]="action.problem()" />
      }
    </ng-template>
  `,
})
export class AttendanceClock {
  private readonly session = inject(Session);
  private readonly marks = inject(AttendanceMarks);
  private readonly timezone = this.session.business()?.timezone ?? 'UTC';
  private readonly pad = viewChild(PinPad);
  private timer: ReturnType<typeof setTimeout> | undefined;
  protected readonly hasPins = this.session.business()?.pinEnabled === true;
  protected readonly back: BackLink = { path: '/', name: 'Volver' };
  protected readonly screen = inject(WideScreen);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly selected = signal<Selected | null>(null);
  protected readonly result = signal<Result | null>(null);
  protected readonly password = signal('');
  protected readonly people = computed(() =>
    (this.shop.state()?.people ?? []).map((person) => {
      const since = workingSince(person.checkedInAt, this.shop.time());
      return { person, since: since && formatTime(since, this.timezone) };
    }),
  );
  protected readonly heading = computed(() => {
    const chosen = this.selected();
    return chosen === null
      ? ''
      : `${chosen.person.name}, registra tu ${this.kindName(chosen.kind)}`;
  });
  protected readonly usesPin = computed(
    () => (this.session.business()?.pinEnabled && this.selected()?.person.hasPin) ?? false,
  );

  constructor() {
    openShop();
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
    });
  }

  protected kindName(kind: AttendanceKind): string {
    return kind === 'in' ? 'entrada' : 'salida';
  }

  protected select(person: Person, kind: AttendanceKind): void {
    this.finish();
    this.selected.set({ person, kind });
  }

  /** Deja la pantalla lista para el siguiente. */
  protected finish(): void {
    clearTimeout(this.timer);
    this.clear();
    this.action.problem.set(null);
    this.result.set(null);
    this.selected.set(null);
  }

  protected async markWithPassword(event: Event, chosen: Selected): Promise<void> {
    event.preventDefault();
    await this.mark(chosen, { password: this.password() });
  }

  protected async mark({ person, kind }: Selected, proof: Proof): Promise<void> {
    await this.action.run(async () => {
      const marked = await this.marks.mark(person, kind, proof);
      this.result.set({
        title: `${kind === 'in' ? 'Hola' : 'Hasta luego'}, ${person.name}`,
        time: `${kind === 'in' ? 'Entrada' : 'Salida'}: ${formatTime(
          marked.checkOutAt ?? marked.checkInAt,
          this.timezone,
        )}`,
        worked: marked.minutes === null ? null : formatDuration(marked.minutes),
        offline: marked.offline,
      });
      this.timer = setTimeout(() => {
        this.finish();
      }, RESULT_VISIBLE_MS);
    });
    this.clear();
  }

  private clear(): void {
    this.pad()?.clear();
    this.password.set('');
  }
}
