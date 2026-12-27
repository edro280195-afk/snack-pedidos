import { Pipe, PipeTransform } from '@angular/core';
import { orderNumber } from './queue-rules';
import { Order } from './state';

/** `{{ order() | orderNumber }}`: el número tal como lo oye el cliente. */
@Pipe({ name: 'orderNumber' })
export class OrderNumberPipe implements PipeTransform {
  transform(order: Pick<Order, 'folio' | 'folioLetter'>): string {
    return orderNumber(order);
  }
}
