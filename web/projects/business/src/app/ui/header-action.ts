import {
  Directive,
  inject,
  Injectable,
  OnDestroy,
  OnInit,
  signal,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';

/** La acción de la página abierta. La pone el marco que tiene encabezado: Administración o Plataforma. */
@Injectable()
export class HeaderActions {
  readonly current = signal<TemplateRef<void> | null>(null);
}

/**
 * Lleva la acción principal de una página al encabezado, donde siempre se ve sin tapar la lista.
 * En el arranque guiado no hay encabezado que la reciba y se queda en su lugar.
 */
@Directive({ selector: '[appHeaderAction]' })
export class HeaderAction implements OnInit, OnDestroy {
  private readonly action = inject<TemplateRef<void>>(TemplateRef);
  private readonly place = inject(ViewContainerRef);
  private readonly header = inject(HeaderActions, { optional: true });

  ngOnInit(): void {
    if (this.header) {
      this.header.current.set(this.action);
    } else {
      this.place.createEmbeddedView(this.action);
    }
  }

  ngOnDestroy(): void {
    this.header?.current.update((action) => (action === this.action ? null : action));
  }
}
