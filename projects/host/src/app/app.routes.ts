import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard',
    data: { assistant: { feature: 'dashboard' } },
    loadComponent: () => import('./features/dashboard/dashboard'),
  },
  {
    path: 'customers',
    data: { assistant: { feature: 'customers' } },
    children: [
      {
        path: '',
        title: 'Customers',
        loadComponent: () => import('./features/customers/customer-list'),
      },
      {
        path: ':id',
        title: 'Customer detail',
        loadComponent: () => import('./features/customers/customer-detail'),
      },
    ],
  },
  {
    path: 'claims',
    title: 'Claims',
    data: { assistant: { feature: 'claims', context: { team: 'claims-handling-bern' } } },
    loadComponent: () => import('./features/claims/claims'),
  },
  {
    path: 'context',
    title: 'Context sharing',
    data: { assistant: { feature: 'context' } },
    loadComponent: () => import('./features/context/context-sharing'),
  },
  {
    path: 'auth',
    title: 'Auth flows',
    data: { assistant: { feature: 'auth' } },
    loadComponent: () => import('./features/auth/auth-flows'),
  },
  { path: '**', redirectTo: 'dashboard' },
];
