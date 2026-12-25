import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HelmetProvider } from 'react-helmet-async';
import { renderWithProviders } from '@/test/renderWithProviders';
import Pricing from '../Pricing';

const renderPage = () => renderWithProviders(<HelmetProvider><Pricing /></HelmetProvider>);

describe('Pricing', () => {
  it('lists all five plans with their prices', () => {
    renderPage();
    for (const name of ['Free', 'Landlord', 'Manager', 'Strata', 'Lender']) {
      expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
    }
    expect(screen.getAllByText('J$2,500').length).toBeGreaterThan(0);
  });

  it('starts on the Landlord plan for 8 units and moves to Manager at 50', async () => {
    renderPage();
    const user = userEvent.setup();
    expect(screen.getByText('The plan that fits').nextElementSibling).toHaveTextContent('Landlord');

    const units = screen.getByLabelText('Rental units');
    await user.clear(units);
    await user.type(units, '50');

    expect(screen.getByText('The plan that fits').nextElementSibling).toHaveTextContent('Manager');
    expect(screen.getByText(/J\$100,000 for a year/)).toBeInTheDocument();
  });

  it('prices a 30 lot strata complex at J$5,250', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Rental units'));
    await user.type(screen.getByLabelText('Strata lots'), '30');
    expect(screen.getByText('The plan that fits').nextElementSibling).toHaveTextContent('Strata');
    expect(screen.getAllByText('J$5,250').length).toBeGreaterThan(0);
  });
});
