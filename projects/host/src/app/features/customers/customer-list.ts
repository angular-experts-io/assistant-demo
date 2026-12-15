import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';

import { assistantFeatureContext } from 'assistant-launcher';

import { CustomerData } from '../../data/customers';

@Component({
  selector: 'app-customer-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatFormFieldModule, MatInputModule, MatListModule],
  template: `
    <h1>Customers</h1>
    <mat-form-field appearance="outline">
      <mat-label>Search</mat-label>
      <input matInput type="search" [value]="query()" (input)="query.set($any($event.target).value)" />
    </mat-form-field>
    <mat-nav-list>
      @for (customer of filtered(); track customer.id) {
        <a mat-list-item [routerLink]="customer.id">
          <span matListItemTitle>{{ customer.name }}</span>
          <span matListItemLine>{{ customer.city }} · {{ customer.segment }}</span>
        </a>
      } @empty {
        <p class="muted">No customers match "{{ query() }}"</p>
      }
    </mat-nav-list>
  `,
  styles: `
    mat-form-field {
      width: min(100%, 420px);
    }
    mat-nav-list {
      max-width: 640px;
      border: 1px solid var(--brand-line);
      border-radius: 12px;
      background: var(--mat-sys-surface);
    }
    .muted {
      padding: 0 1rem;
    }
  `,
})
export default class CustomerList {
  readonly #customers = inject(CustomerData).customers();
  protected readonly query = signal('');
  protected readonly filtered = computed(() =>
    this.#customers.filter((customer) =>
      customer.name.toLowerCase().includes(this.query().toLowerCase()),
    ),
  );

  constructor() {
    // reactive: assistant receives the current search + visible results while typing
    assistantFeatureContext(() => ({
      search: this.query(),
      visibleCustomers: this.filtered().map(({ id, name }) => ({ id, name })),
    }));
  }
}
