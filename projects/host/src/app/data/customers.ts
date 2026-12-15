import { Injectable } from '@angular/core';

export interface Customer {
  id: string;
  name: string;
  segment: 'private' | 'business';
  city: string;
  policies: { id: string; product: string; premium: number }[];
}

export interface Claim {
  id: string;
  customerId: string;
  type: string;
  status: 'open' | 'in-review' | 'closed';
  amount: number;
}

const CUSTOMERS: Customer[] = [
  {
    id: 'c-100',
    name: 'Anna Muster',
    segment: 'private',
    city: 'Bern',
    policies: [
      { id: 'p-1', product: 'Household', premium: 420 },
      { id: 'p-2', product: 'Car', premium: 1180 },
    ],
  },
  {
    id: 'c-200',
    name: 'Beck & Co AG',
    segment: 'business',
    city: 'Zürich',
    policies: [{ id: 'p-3', product: 'Liability', premium: 5400 }],
  },
  {
    id: 'c-300',
    name: 'Luca Rossi',
    segment: 'private',
    city: 'Lugano',
    policies: [{ id: 'p-4', product: 'Travel', premium: 160 }],
  },
];

const CLAIMS: Claim[] = [
  { id: 'cl-1', customerId: 'c-100', type: 'Water damage', status: 'open', amount: 3200 },
  { id: 'cl-2', customerId: 'c-200', type: 'Liability', status: 'in-review', amount: 18000 },
  { id: 'cl-3', customerId: 'c-300', type: 'Lost luggage', status: 'closed', amount: 900 },
];

@Injectable({ providedIn: 'root' })
export class CustomerData {
  customers(): Customer[] {
    return CUSTOMERS;
  }
  customer(id: string): Customer | undefined {
    return CUSTOMERS.find((customer) => customer.id === id);
  }
  claims(): Claim[] {
    return CLAIMS;
  }
}
