import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Brand, Icon } from 'shared';
import { API_URL } from '../api-base-url';

type Connection = 'checking' | 'online' | 'offline';

@Component({
  selector: 'app-home',
  imports: [Brand, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './home.css',
  templateUrl: './home.html',
})
export class Home {
  private readonly apiUrl = inject(API_URL);
  private readonly health = httpResource<{ status: string }>(() => `${this.apiUrl}/health`);

  protected readonly connection = computed<Connection>(() => {
    if (this.health.isLoading()) {
      return 'checking';
    }

    return this.health.hasValue() && this.health.value().status === 'ok' ? 'online' : 'offline';
  });

  protected retry(): void {
    this.health.reload();
  }
}
