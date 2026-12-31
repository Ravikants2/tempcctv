import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const authMocks = vi.hoisted(() => ({
  login: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ login: authMocks.login, isApiConfigured: true }),
}));

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.login.mockResolvedValue(true);
  });

  it('presents the current operations workspace and authorized-use notice', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>Permission-selected landing</p>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Welcome to iON CCTV' })).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Original illustration of venue locations and CCTV operations' })).toHaveLength(2);
    expect(screen.getByText(/Authorized personnel only\./)).toBeInTheDocument();
    expect(screen.getByText(/© \d{4} iON CCTV\. All rights reserved\./)).toBeInTheDocument();
  });

  it('navigates to the permission-aware app landing route after login', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>Permission-selected landing</p>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'user@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign in to workspace/ }));

    await waitFor(() => expect(screen.getByText('Permission-selected landing')).toBeInTheDocument());
    expect(authMocks.login).toHaveBeenCalledWith('user@example.com', 'password');
  });
});
