import { httpResource } from '@angular/common/http';
import { computed, Injectable } from '@angular/core';
import { PlanStatus } from 'shared';
import { BusinessSummary, PlatformBusinesses } from './platform-types';

/** Primero a quien hay que cobrarle. */
const ORDER: readonly PlanStatus[] = ['past_due', 'trial', 'active', 'practice', 'suspended'];

@Injectable()
export class BusinessesStore {
  readonly list = httpResource<PlatformBusinesses>(() => '/api/platform/businesses');
  readonly monthlyPrice = computed(() =>
    this.list.hasValue() ? this.list.value().monthlyPrice : null,
  );
  readonly businesses = computed((): readonly BusinessSummary[] =>
    this.list.hasValue() ? [...this.list.value().businesses].sort(byUrgency) : [],
  );
}

function byUrgency(one: BusinessSummary, other: BusinessSummary): number {
  return (
    ORDER.indexOf(one.plan) - ORDER.indexOf(other.plan) ||
    (one.lastDay ?? '').localeCompare(other.lastDay ?? '') ||
    one.name.localeCompare(other.name, 'es')
  );
}
