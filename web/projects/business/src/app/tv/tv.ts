import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { keepAwake } from 'shared';
import { Session } from '../session/session';
import { TvBoard } from './tv-board';
import { TvPairing } from './tv-pairing';

/** Una vez vinculada, la tele trabaja sola: nadie tiene que volver a tomar el control. */
@Component({
  selector: 'app-tv',
  imports: [TvBoard, TvPairing],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.device()) {
      <app-tv-board />
    } @else {
      <app-tv-pairing />
    }
  `,
})
export class Tv {
  protected readonly session = inject(Session);

  constructor() {
    inject(DestroyRef).onDestroy(keepAwake());
  }
}
