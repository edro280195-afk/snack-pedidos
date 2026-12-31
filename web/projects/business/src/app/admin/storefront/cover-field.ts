import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  model,
} from '@angular/core';
import { Help } from 'shared';
import { AppProblem } from '../../api/problem';
import { PhotoButtons } from '../../photos/photo-buttons';
import { PhotoUploads } from '../../photos/photo-uploads';
import { PhotoProblem, prepareCover } from '../../photos/prepare-photo';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';

/** La foto grande que encabeza su página. Se sube al elegirla, pero solo queda puesta al guardar. */
@Component({
  selector: 'app-cover-field',
  imports: [Help, PhotoButtons, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 14px;
      margin-top: 14px;
    }

    .title {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    h2 {
      font-size: 26px;
    }

    .preview {
      display: grid;
      place-items: center;
      width: 100%;
      height: auto;
      padding: 0;
      border-radius: var(--radius-l);
      background: var(--agua-suave);
      color: var(--gris);
      text-align: center;
      aspect-ratio: 16 / 9;
      object-fit: cover;
    }

    span.preview {
      padding: 20px;
      aspect-ratio: auto;
    }

    .choices {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }
  `,
  template: `
    <div class="title">
      <h2>Foto de portada</h2>
      <al-help
        about="Foto de portada"
        text="Es lo primero que ve la gente. Sirve tu puesto, tu local o tu mejor antojo. Tómala con el celular acostado."
      />
    </div>
    @if (url(); as url) {
      <img
        class="preview"
        alt="Tu portada"
        width="640"
        height="360"
        [src]="url"
        (error)="missing.set(true)"
      />
    } @else {
      <span class="preview">Sin portada enseñamos tus productos.</span>
    }
    <div class="choices">
      <app-photo-buttons (picked)="use($event)" />
      @if (action.busy()) {
        <p role="status">Subiendo la foto…</p>
      } @else if (coverId()) {
        <button type="button" class="button" (click)="coverId.set(null)">Quitar portada</button>
      }
    </div>
    <app-problem-note [message]="action.problem()" />
  `,
})
export class CoverField {
  private readonly uploads = inject(PhotoUploads);
  readonly photosUrl = input.required<string>();
  readonly coverId = model.required<string | null>();
  protected readonly action = new Action();

  protected readonly missing = linkedSignal({
    source: () => this.coverId(),
    computation: () => false,
  });
  protected readonly url = computed(() => {
    const id = this.coverId();
    return id === null || this.missing() ? null : `${this.photosUrl()}/${id}-wide-640.webp`;
  });

  protected async use(files: readonly File[]): Promise<void> {
    const file = files.at(0);
    if (!file) {
      return;
    }

    await this.action.run(async () => {
      this.coverId.set((await this.uploads.send(await prepare(file))).id);
    });
  }
}

async function prepare(file: File): Promise<Blob> {
  try {
    return await prepareCover(file);
  } catch (error: unknown) {
    throw error instanceof PhotoProblem ? new AppProblem('photo', error.message) : error;
  }
}
