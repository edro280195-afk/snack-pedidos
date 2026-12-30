import { ChangeDetectionStrategy, Component, input, model, OnInit, signal } from '@angular/core';

/** Un motivo de un toque. "Otro" siempre está y deja escribirlo. */
@Component({
  selector: 'app-reason-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    fieldset {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      border: 0;
    }

    legend {
      margin-bottom: 10px;
      padding: 0;
      font-weight: 700;
    }

    .options {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 10px;
    }

    .options button {
      min-height: 56px;
      padding: 0 18px;
      border-radius: var(--radius-m);
      font-weight: 700;
    }

    /* Con lugar, todos del mismo ancho: se alinean y son más fáciles de atinar. */
    @media (min-width: 600px) {
      .options {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
      }

      .options button {
        min-height: 64px;
        padding: 0 10px;
      }
    }
  `,
  template: `
    <fieldset>
      <legend>{{ question() }}</legend>
      <div class="options">
        @for (option of reasons(); track option) {
          <button
            type="button"
            class="key"
            [attr.aria-pressed]="!other() && reason() === option"
            (click)="choose(option)"
          >
            {{ option }}
          </button>
        }
        <button type="button" class="key" [attr.aria-pressed]="other()" (click)="write()">
          Otro
        </button>
      </div>
      @if (other()) {
        <label class="field">
          Escribe el motivo
          <input
            #text
            class="input"
            autocomplete="off"
            maxlength="200"
            [value]="reason()"
            (input)="reason.set(text.value)"
          />
        </label>
      }
    </fieldset>
  `,
})
export class ReasonPicker implements OnInit {
  readonly question = input.required<string>();
  readonly reasons = input.required<readonly string[]>();

  /** Vacío mientras no se elija o se escriba. */
  readonly reason = model.required<string>();

  protected readonly other = signal(false);

  /** Al regresar a esta pantalla, lo que se había escrito sigue ahí. */
  ngOnInit(): void {
    this.other.set(this.reason() !== '' && !this.reasons().includes(this.reason()));
  }

  protected choose(option: string): void {
    this.other.set(false);
    this.reason.set(option);
  }

  protected write(): void {
    if (!this.other()) {
      this.other.set(true);
      this.reason.set('');
    }
  }
}
