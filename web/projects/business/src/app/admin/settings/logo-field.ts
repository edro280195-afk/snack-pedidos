import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  model,
} from '@angular/core';
import { AppProblem } from '../../api/problem';
import { PhotoButtons } from '../../photos/photo-buttons';
import { PhotoUploads } from '../../photos/photo-uploads';
import { PhotoProblem, prepareLogo } from '../../photos/prepare-photo';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';

/** El logo del negocio. Se sube al elegirlo, pero solo queda puesto al guardar los ajustes. */
@Component({
  selector: 'app-logo-field',
  imports: [PhotoButtons, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    fieldset {
      display: flex;
      flex-wrap: wrap;
      gap: 18px;
      align-items: center;
      margin: 0;
      padding: 0;
      border: 0;
    }

    legend {
      margin-bottom: 8px;
      padding: 0;
      font-weight: 700;
    }

    .preview {
      display: grid;
      flex: none;
      place-items: center;
      width: 120px;
      height: 120px;
      border: 2px solid var(--linea);
      border-radius: var(--radius-m);
      background: var(--blanco);
      color: var(--gris);
      object-fit: contain;
    }

    .choices {
      display: grid;
      flex: 1;
      gap: 10px;
      justify-items: start;
      min-width: 220px;
    }
  `,
  template: `
    <fieldset>
      <legend>Logo</legend>
      @if (url(); as url) {
        <img class="preview" [src]="url" alt="Tu logo" (error)="missing.set(true)" />
      } @else {
        <span class="preview">Sin logo</span>
      }
      <div class="choices">
        <app-photo-buttons (picked)="use($event)" />
        @if (action.busy()) {
          <p role="status">Subiendo el logo…</p>
        } @else if (logoId()) {
          <button type="button" class="button" (click)="logoId.set(null)">Quitar logo</button>
        }
        <app-problem-note [message]="action.problem()" />
      </div>
    </fieldset>
  `,
})
export class LogoField {
  private readonly uploads = inject(PhotoUploads);
  readonly photosUrl = input.required<string>();
  readonly logoId = model.required<string | null>();
  readonly action = new Action();

  protected readonly missing = linkedSignal({
    source: () => this.logoId(),
    computation: () => false,
  });
  protected readonly url = computed(() => {
    const id = this.logoId();
    return id === null || this.missing() ? null : `${this.photosUrl()}/${id}-320.webp`;
  });

  protected async use(files: readonly File[]): Promise<void> {
    const file = files.at(0);
    if (!file) {
      return;
    }

    await this.action.run(async () => {
      this.logoId.set((await this.uploads.send(await prepare(file))).id);
    });
  }
}

async function prepare(file: File): Promise<Blob> {
  try {
    return await prepareLogo(file);
  } catch (error: unknown) {
    throw error instanceof PhotoProblem ? new AppProblem('photo', error.message) : error;
  }
}
