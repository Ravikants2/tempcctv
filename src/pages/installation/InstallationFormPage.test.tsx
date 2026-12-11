import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../../types';
import { getInitialData } from '../../utils/storage';
import { useAuth } from '../../context/AuthContext';
import InstallationFormPage from './InstallationFormPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const initialData: AppData = {
  ...getInitialData(),
  requirements: [
    {
      id: 'nta-first-day',
      zone: 'East 1',
      state: 'State',
      city: 'City',
      tcCode: '100',
      tcName: 'Test Venue',
      clientName: 'NTA',
      examName: 'Exam A',
      examDate: '2026-12-14',
      createdBy: 'user-1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'nta-last-day',
      zone: 'East 1',
      state: 'State',
      city: 'City',
      tcCode: '100',
      tcName: 'Test Venue',
      clientName: 'NTA',
      examName: 'Exam A',
      examDate: '2026-12-27',
      createdBy: 'user-1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
    {
      id: 'other-exam',
      zone: 'East 1',
      state: 'State',
      city: 'City',
      tcCode: '100',
      tcName: 'Test Venue',
      clientName: 'Other Client',
      examName: 'Other Exam',
      examDate: '2026-12-20',
      createdBy: 'user-2',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
  ],
};

describe('InstallationFormPage', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/installation/new?client=NTA&exam=Exam%20A');
    vi.mocked(useAuth).mockReturnValue({
      currentUser: { id: 'user-1', name: 'User', email: 'user@example.com', role: 'user' },
      data: initialData,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: true,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount: async user => user,
      changeUserPassword: async () => undefined,
      updateData: vi.fn(),
      addAuditLog: vi.fn(),
      can: () => true,
      reloadFromGitHub: async () => undefined,
    });
  });

  it('alerts quote creators about an exam inside the venue coverage period', () => {
    render(
      <MemoryRouter initialEntries={['/installation/new']}>
        <Routes>
          <Route path="/installation/new" element={<InstallationFormPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Search / select TC Code'), {
      target: { value: '100' },
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Concurrent exams scheduled at this venue');
    expect(screen.getByRole('alert')).toHaveTextContent('20/12/2026 · Other Client · Other Exam');
  });
});
