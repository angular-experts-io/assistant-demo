import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatListModule } from '@angular/material/list';

import { assistantFeatureContext } from 'assistant-launcher';

import { CustomerData } from '../../data/customers';

@Component({
  selector: 'app-customer-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, RouterLink, MatButtonModule, MatCardModule, MatListModule],
  template: `
    <a mat-button routerLink="/customers">← Customers</a>
    @if (customer(); as customer) {
      <h1>{{ customer.name }}</h1>
      <p class="muted">{{ customer.id }} · {{ customer.city }} · {{ customer.segment }}</p>
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-title>Policies</mat-card-title>
        </mat-card-header>
        <mat-list>
          @for (policy of customer.policies; track policy.id) {
            <mat-list-item>
              <span matListItemTitle>{{ policy.product }}</span>
              <span matListItemLine>{{ policy.premium | currency: 'CHF' }} / year</span>
            </mat-list-item>
          }
        </mat-list>
      </mat-card>
    } @else {
      <h1>Customer not found</h1>
    }
  `,
  styles: `
    h1 {
      margin-top: 1rem;
    }
    mat-card {
      max-width: 640px;
      margin-top: 1.5rem;
    }
  `,
})
export default class CustomerDetail {
  /** bound from the `:id` route param via `withComponentInputBinding()` */
  readonly id = input.required<string>();
  readonly #data = inject(CustomerData);
  protected readonly customer = computed(() => this.#data.customer(this.id()));

  constructor() {
    assistantFeatureContext(() => ({ customer: this.customer() ?? null }));
  }
}
