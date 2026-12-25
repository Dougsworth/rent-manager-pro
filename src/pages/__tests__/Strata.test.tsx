import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/renderWithProviders';
import { buildComplex } from '@/lib/strata';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, profile: { role: 'landlord', company_name: 'Mews Strata' }, loading: false }),
}));

vi.mock('@/hooks/usePlan', () => ({
  usePlan: () => ({ plan: 'strata', blocked: () => null, refresh: vi.fn(), loading: false, failed: false }),
}));

const raiseLevy = vi.fn().mockResolvedValue({ created: 2, failed: 0, total: 50000 });
const getComplexes = vi.fn();

vi.mock('@/services/strata', () => ({
  getComplexes: (...a: unknown[]) => getComplexes(...a),
  raiseLevy: (...a: unknown[]) => raiseLevy(...a),
  getLotStatement: vi.fn().mockResolvedValue({ opening: 0, lines: [], closing: 0 }),
}));

vi.mock('@/services/properties', () => ({
  createProperty: vi.fn().mockResolvedValue({ id: 'new' }),
  createUnit: vi.fn().mockResolvedValue({ id: 'u-new' }),
}));

const complex = () => ({
  id: 'c1',
  name: 'Cherry Mews',
  address: 'Kingston 8',
  ...buildComplex(
    [{ id: 'u1', name: 'Lot 1', fee: 12000 }, { id: 'u2', name: 'Lot 2', fee: 18000 }, { id: 'u3', name: 'Lot 3', fee: 12000 }],
    [
      { id: 'o1', unitId: 'u1', firstName: 'Marcia', lastName: 'Reid', email: '' },
      { id: 'o2', unitId: 'u2', firstName: 'Devon', lastName: 'Brown', email: '' },
    ],
    [{ id: 'i1', tenantId: 'o1', amount: 24000, dueDate: '2026-10-01', status: 'overdue', paymentToken: 'tok' }],
    [],
    '2026-12-25',
  ),
});

beforeEach(() => {
  vi.clearAllMocks();
  getComplexes.mockResolvedValue([complex()]);
});

describe('Strata', () => {
  it('shows what is owed, who is behind and which lot has no owner', async () => {
    const Strata = (await import('../Strata')).default;
    renderWithProviders(<Strata />);

    expect(await screen.findByRole('heading', { name: 'Cherry Mews' })).toBeInTheDocument();
    expect(screen.getAllByText('J$24,000').length).toBeGreaterThan(0);
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(screen.getByText(/1 charge behind, since Oct 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText('Paid up')).toBeInTheDocument();
    expect(screen.getByText(/1 lot has no owner on file/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Marcia Reid' })).toHaveAttribute('href', '/tenants/o1');
  });

  it('previews a levy lot by lot and bills only lots with owners', async () => {
    const Strata = (await import('../Strata')).default;
    renderWithProviders(<Strata />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Raise a levy' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('What is it for?'), 'Roof repair');
    await user.type(within(dialog).getByLabelText('Amount for each lot (J$)'), '25000');

    expect(within(dialog).getByText(/across 2 lots/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Bill 2 lots' }));

    await waitFor(() => expect(raiseLevy).toHaveBeenCalledTimes(1));
    const [landlordId, , levy] = raiseLevy.mock.calls[0];
    expect(landlordId).toBe('test-user');
    expect(levy).toMatchObject({ description: 'Roof repair', mode: 'same', amount: 25000 });
  });

  it('will not raise a levy without saying what it is for', async () => {
    const Strata = (await import('../Strata')).default;
    renderWithProviders(<Strata />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Raise a levy' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('What is it for?'), '   ');
    await user.type(within(dialog).getByLabelText('Amount for each lot (J$)'), '5000');
    await user.click(within(dialog).getByRole('button', { name: 'Bill 2 lots' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/what the levy is for/i);
    expect(raiseLevy).not.toHaveBeenCalled();
  });

  it('explains what to do when there is no complex yet', async () => {
    getComplexes.mockResolvedValue([]);
    const Strata = (await import('../Strata')).default;
    renderWithProviders(<Strata />);
    expect(await screen.findByText('No strata complex yet')).toBeInTheDocument();
  });
});
