import { render, screen } from '@testing-library/react';
import App from './App';

// Smoke test: with nobody signed in, the app opens on the Athena sign-in page.
test('shows the sign-in page when nobody is signed in', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Athena' })).toBeInTheDocument();
  expect(screen.getByLabelText('Email Address')).toBeInTheDocument();
  expect(screen.getByLabelText('Password')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /create an account/i })).toBeInTheDocument();
});
