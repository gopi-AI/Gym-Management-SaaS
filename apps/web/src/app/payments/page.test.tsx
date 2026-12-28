/** @jest-environment jsdom */

import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useInvoices, type InvoiceListItem } from '@/lib';
import PaymentsPage from './page';

jest.mock('@/components/layout/AppLayout', () => ({
  __esModule: true,
  default: ({ children }: React.PropsWithChildren) => <main>{children}</main>,
}));
jest.mock('@/components/auth/AuthGuard', () => ({
  __esModule: true,
  default: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));
jest.mock('@/lib', () => ({
  useInvoices: jest.fn(),
  useMembers: () => ({ data: { data: [] } }),
  usePayments: () => ({ data: { data: [] } }),
  useRecordPayment: () => ({ mutate: jest.fn() }),
  useVoidInvoice: () => ({ mutate: jest.fn() }),
}));

it('offers closed no-charge invoice history outside the outstanding view, with no collection or void action', () => {
  const date = '2026-12-13T00:00:00.000Z';
  const invoice: InvoiceListItem = {
    id: 'invoice-no-charge',
    organization_id: 'synthetic-org',
    member_id: 'synthetic-member',
    invoice_number: 'INV-000001',
    invoice_date: date,
    due_date: date,
    created_at: date,
    updated_at: date,
    status: 'closed_no_charge',
    subtotal: '0.00',
    tax_amount: '0.00',
    total_amount: '0.00',
    amount_paid: '0.00',
    outstanding_amount: '0.00',
    paid_at: null,
  };
  const invoices = jest.mocked(useInvoices);
  invoices.mockImplementation((query) => {
    const data = query?.status === 'closed_no_charge' ? [invoice] : [];
    return { data: { data, total: data.length, page: 1, limit: 20 } } as ReturnType<typeof useInvoices>;
  });

  render(<PaymentsPage />);
  expect(invoices).toHaveBeenLastCalledWith(expect.objectContaining({ outstanding_only: true }));
  expect(screen.queryByText(invoice.invoice_number)).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'closed_no_charge' } });
  expect(invoices).toHaveBeenLastCalledWith(expect.objectContaining({
    status: 'closed_no_charge', outstanding_only: undefined,
  }));
  const row = within(screen.getByRole('row', { name: /INV-000001/ }));
  expect(row.getByText('Closed without charge')).toBeInTheDocument();
  expect(row.getByRole('button', { name: 'Record payment' })).toBeDisabled();
  expect(row.queryByRole('button', { name: 'Void' })).not.toBeInTheDocument();
});
