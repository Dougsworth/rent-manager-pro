import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Start from '../Start';

beforeEach(() => { localStorage.clear(); window.scrollTo = vi.fn() as never; });

const begin = async (sentence: string) => {
  const user = userEvent.setup();
  render(<Start />);
  await user.type(screen.getByLabelText('Tell us who owes you'), sentence);
  await user.click(screen.getByRole('button', { name: 'Set it up' }));
  return user;
};

describe('Start', () => {
  it('goes from one sentence to a plan to a tracked amount', async () => {
    const user = await begin('John owes me money');
    await user.type(screen.getByLabelText(/How much does John owe you/), '20k');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.type(screen.getByLabelText(/How can we reach John/), '876 555 0100');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'There was no date' }));
    await user.type(screen.getByLabelText('What was it for?'), 'car repair');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Collect J$20,000 from John');
    // Will not start without a name to sign with
    await user.click(screen.getByRole('button', { name: 'Start collecting' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Add your name/);
    await user.type(screen.getByLabelText('Sign messages as'), 'Douglas');
    expect(screen.getByText(/J\$20,000 for car repair/)).toHaveTextContent(/Douglas$/);
    await user.click(screen.getByRole('button', { name: 'Start collecting' }));

    expect(screen.getByRole('status')).toHaveTextContent(/will not really send/);
    await user.click(screen.getByRole('button', { name: 'Mark done for John' }));
    expect(screen.getByText('Paid. Messages stopped.')).toBeInTheDocument();
  });

  it('skips straight to the plan when the sentence says everything', async () => {
    await begin('John owes me 20k for the car repair since October, john@example.com');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Collect J$20,000 from John');
  });

  it('takes a list for a group and says who is missing a contact', async () => {
    const user = await begin('3 people owe me 5000 a week for a pardner');
    const list = screen.getByLabelText('Who is on the list?');
    await user.type(list, 'Marcia, 876 555 0100{enter}Devon');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Devon');
    await user.type(list, ', devon@example.com');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2 of 3 people')).toBeInTheDocument();
  });

  it('lets an answer be changed from the plan', async () => {
    const user = await begin('Marcus has my drill since October, 876 555 0100');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Get your drill back from Marcus');
    await user.click(screen.getByRole('button', { name: 'Change what' }));
    const what = screen.getByLabelText(/What does Marcus have/);
    await user.clear(what);
    await user.type(what, 'my ladder');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Get your ladder back from Marcus');
  });
});
