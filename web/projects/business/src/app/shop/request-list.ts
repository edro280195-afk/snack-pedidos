import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { describeOptions, Icon, orderNumber, OrderNumberPipe } from 'shared';
import { readProblem } from '../api/problem';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { ReasonSheet } from '../ui/reason-sheet';
import { settleGuard } from '../ui/settle-guard';
import { ItemPhoto } from './item-photo';
import { REFUSE_REASONS } from './reasons';
import { CustomerRequest } from './requests';
import { ShopStore } from './shop-store';

/** "45 Mariana quiere agregar: Elote en vaso, Chico". Se contesta aquí mismo. */
@Component({
  selector: 'app-request-list',
  imports: [Icon, ItemPhoto, OrderNumberPipe, ReasonSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ul {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      padding: 12px 14px;
      border-radius: var(--radius-l);
      background: var(--azul);
      color: var(--blanco);
      font-size: 20px;
      line-height: 1.25;
    }

    p {
      flex: 1 1 240px;
    }

    b {
      display: block;
    }

    .button {
      min-height: 64px;
      background: var(--blanco);
      font-size: 19px;
      font-weight: 800;
    }

    .refuse {
      background: rgb(255 255 255 / 18%);
      color: var(--blanco);
    }

    @media (max-width: 599px) {
      .button {
        flex: 1;
        padding: 0 12px;
      }
    }
  `,
  template: `
    @if (requests().length > 0) {
      <ul aria-label="Solicitudes de clientes">
        @for (request of requests(); track request.item.id) {
          <li>
            <app-item-photo [item]="request.item" />
            <p>
              <b
                >{{ request.order | orderNumber }} {{ request.order.customerName }} quiere
                agregar:</b
              >
              {{ request.item.productName }}
              @if (request.item.options.length > 0) {
                <span>, {{ describe(request.item.options) }}</span>
              }
            </p>
            <button type="button" class="button refuse" (click)="refusing.set(request)">
              No se puede
            </button>
            <button type="button" class="button" (click)="accept(request)">
              <al-icon name="check" [size]="24" /> Aceptar
            </button>
          </li>
        }
      </ul>
    }

    @if (refusing(); as request) {
      <app-reason-sheet
        [heading]="'No agregar ' + request.item.productName"
        question="¿Qué le decimos al cliente?"
        [reasons]="reasons"
        action="Avisar que no se puede"
        [busy]="action.busy()"
        [problem]="action.problem()"
        (confirmed)="refuse(request, $event)"
        (closed)="refusing.set(null)"
      />
    }
  `,
})
export class RequestList {
  readonly requests = input.required<readonly CustomerRequest[]>();

  private readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly describe = describeOptions;
  protected readonly reasons = REFUSE_REASONS;
  protected readonly refusing = signal<CustomerRequest | null>(null);

  private readonly isSettled = settleGuard(() =>
    this.requests()
      .map((request) => request.item.id)
      .join(),
  );

  protected async accept({ order, item }: CustomerRequest): Promise<void> {
    if (!this.isSettled()) {
      return;
    }

    try {
      await this.shop.send({
        type: 'request.resolve',
        payload: { orderId: order.id, itemId: item.id, accepted: true },
      });
      this.notices.show(`${item.productName} agregado al ${orderNumber(order)}`);
    } catch (error: unknown) {
      this.notices.warn(readProblem(error).message);
    }
  }

  protected async refuse({ order, item }: CustomerRequest, reason: string): Promise<void> {
    const refused = await this.action.run(async () => {
      await this.shop.send({
        type: 'request.resolve',
        payload: { orderId: order.id, itemId: item.id, accepted: false, reason },
      });
    });
    if (refused) {
      this.refusing.set(null);
      this.notices.show('El cliente ya puede verlo');
    }
  }
}
