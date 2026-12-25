import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/renderWithProviders';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, profile: { email: 'owner@example.com' }, loading: false }),
}));

const planState = {
  plan: 'free' as string,
  subscription: null as null | Record<string, unknown>,
  usage: { units: 14, lots: 0, complexes: [] as number[], tenants: 12, activeLoans: 0 },
  loading: false,
  failed: false,
};
vi.mock('@/hooks/usePlan', () => ({ usePlan: () => planState }));

const requestPlan = vi.fn();
const getPlanRequests = vi.fn();
vi.mock('@/services/plans', () => ({
  requestPlan: (...a: unknown[]) => requestPlan(...a),
  getPlanRequests: (...a: unknown[]) => getPlanRequests(...a),
}));

import { PlanSection } from '../PlanSection';

beforeEach(() => {
  vi.clearAllMocks();
  planState.plan = 'free';
  planState.subscription = null;
  planState.failed = false;
  getPlanRequests.mockResolvedValue([]);
  requestPlan.mockImplementation((_id, plan, billing) =>
    Promise.resolve({ id: 'r1', plan, billing, quoted_jmd: 5000, status: 'new', created_at: '2026-12-25T10:00:00Z' }));
});

describe('PlanSection', () => {
  it('shows the current plan, usage and the plan that fits', async () => {
    renderWithProviders(<PlanSection />);
    expect(await screen.findByText(/You are on the Free plan/)).toBeInTheDocument();
    expect(screen.getByText(/You have 12\./)).toBeInTheDocument();
    // 14 units is past Landlord's 10, so Manager is suggested and selected
    expect(screen.getByRole('radio', { name: /Manager, fits what you hold/ })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Ask for Manager, J$5,000 a month' })).toBeInTheDocument();
  });

  it('quotes ten months for a year and sends the request with the chosen plan', async () => {
    renderWithProviders(<PlanSection />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: /Pay for a year/ }));
    await user.click(screen.getByRole('button', { name: 'Ask for Manager, J$50,000 a year' }));

    await waitFor(() => expect(requestPlan).toHaveBeenCalledTimes(1));
    const [id, plan, billing] = requestPlan.mock.calls[0];
    expect([id, plan, billing]).toEqual(['test-user', 'manager', 'yearly']);
    expect(await screen.findByText(/We have your request for the Manager plan/)).toBeInTheDocument();
    expect(screen.getByText(/goes to owner@example.com/)).toBeInTheDocument();
  });

  it('shows a request that is already open instead of the form', async () => {
    getPlanRequests.mockResolvedValue([{ id: 'r0', plan: 'strata', billing: 'monthly', quoted_jmd: 8400, status: 'invoiced', created_at: '2026-12-20T10:00:00Z' }]);
    renderWithProviders(<PlanSection />);
    expect(await screen.findByText(/We have your request for the Strata plan/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ask for/ })).not.toBeInTheDocument();
  });

  it('says so plainly when the request does not send', async () => {
    requestPlan.mockRejectedValue(new Error('offline'));
    renderWithProviders(<PlanSection />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Ask for Manager/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/did not send/);
  });

  it('tells the account holder nothing is affected when the plan cannot load', () => {
    planState.failed = true;
    renderWithProviders(<PlanSection />);
    expect(screen.getByText('Your plan did not load')).toBeInTheDocument();
  });
});
