import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';

import { assistantFeatureContext } from 'assistant-launcher';

import { CustomerData } from '../../data/customers';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatCardModule, MatButtonModule],
  template: `
    <h1>Dashboard</h1>
    <p class="muted intro">
      Open the assistant in the bottom right corner, then navigate around. Every route change and
      feature state is pushed to the assistant as context.
    </p>
    <div class="cards">
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-subtitle>Customers</mat-card-subtitle>
          <mat-card-title class="kpi">{{ customers.length }}</mat-card-title>
        </mat-card-header>
        <mat-card-actions>
          <a mat-button routerLink="/customers">View customers</a>
        </mat-card-actions>
      </mat-card>
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-subtitle>Open claims</mat-card-subtitle>
          <mat-card-title class="kpi">{{ openClaims }}</mat-card-title>
        </mat-card-header>
        <mat-card-actions>
          <a mat-button routerLink="/claims">View claims</a>
        </mat-card-actions>
      </mat-card>
    </div>
  `,
  styles: `
    .intro {
      max-width: 62ch;
      margin-bottom: 2rem;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 320px));
      gap: 1rem;
    }
    .kpi {
      font-family: var(--brand-heading-font);
      font-size: 2.5rem;
      line-height: 1.2;
      font-weight: 800;
    }
  `,
})
export default class Dashboard {
  protected readonly customers = inject(CustomerData).customers();
  protected readonly openClaims = inject(CustomerData)
    .claims()
    .filter((claim) => claim.status !== 'closed').length;

  constructor() {
    assistantFeatureContext(() => ({
      kpis: { customers: this.customers.length, openClaims: this.openClaims },
    }));
  }
}
