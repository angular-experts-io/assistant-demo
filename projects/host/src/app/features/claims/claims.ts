import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { MatTableModule } from '@angular/material/table';

import { assistantFeatureContext } from 'assistant-launcher';

import { CustomerData } from '../../data/customers';

@Component({
  selector: 'app-claims',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, MatTableModule],
  template: `
    <h1>Claims</h1>
    <table mat-table [dataSource]="claims">
      <ng-container matColumnDef="id">
        <th mat-header-cell *matHeaderCellDef>ID</th>
        <td mat-cell *matCellDef="let claim">{{ claim.id }}</td>
      </ng-container>
      <ng-container matColumnDef="type">
        <th mat-header-cell *matHeaderCellDef>Type</th>
        <td mat-cell *matCellDef="let claim">{{ claim.type }}</td>
      </ng-container>
      <ng-container matColumnDef="status">
        <th mat-header-cell *matHeaderCellDef>Status</th>
        <td mat-cell *matCellDef="let claim">
          <span class="status" [attr.data-status]="claim.status">{{ claim.status }}</span>
        </td>
      </ng-container>
      <ng-container matColumnDef="amount">
        <th mat-header-cell *matHeaderCellDef>Amount</th>
        <td mat-cell *matCellDef="let claim">{{ claim.amount | currency: 'CHF' }}</td>
      </ng-container>
      <tr mat-header-row *matHeaderRowDef="columns"></tr>
      <tr mat-row *matRowDef="let row; columns: columns"></tr>
    </table>
  `,
  styles: `
    table {
      max-width: 800px;
      border: 1px solid var(--brand-line);
      border-radius: 12px;
      overflow: hidden;
    }
    .status {
      padding: 0.15rem 0.6rem;
      border-radius: 1rem;
      font-size: 0.8rem;
      color: var(--brand-accent-dark);
      background: var(--brand-tint);
    }
    .status[data-status='closed'] {
      color: var(--brand-soft);
      background: var(--mat-sys-surface-container-high);
    }
  `,
})
export default class Claims {
  protected readonly claims = inject(CustomerData).claims();
  protected readonly columns = ['id', 'type', 'status', 'amount'];

  constructor() {
    assistantFeatureContext(() => ({
      claims: this.claims.map(({ id, status, amount }) => ({ id, status, amount })),
    }));
  }
}
