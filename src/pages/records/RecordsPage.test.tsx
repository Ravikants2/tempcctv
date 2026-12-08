import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getInitialData } from '../../utils/storage';
import RecordsPage from './RecordsPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

describe('RecordsPage configuration', () => {
  let data: AppData;
  let savedData: AppData | undefined;
  const updateData = vi.fn((updater: (previous: AppData) => AppData) => {
    savedData = updater(data);
  });

  beforeEach(() => {
    data = getInitialData();
    savedData = undefined;
    updateData.mockClear();
    vi.mocked(useAuth).mockReturnValue({
      currentUser: { id: 'admin', name: 'Admin', email: 'admin@example.com', role: 'super_admin' },
      data,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: true,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount: async user => user,
      changeUserPassword: async () => undefined,
      updateData,
      addAuditLog: vi.fn(),
      can: () => true,
      reloadFromGitHub: async () => undefined,
    });
  });

  it('lets an admin configure mandatory bulk fields, defaulting to vendor and cost', () => {
    render(<MemoryRouter><RecordsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('tab', { name: 'Configuration parameter' }));

    expect(screen.getByLabelText('Vendor Name')).toBeChecked();
    expect(screen.getByLabelText('Local Vendor Cost (₹, Excl. Tax)')).toBeChecked();
    expect(screen.getByLabelText('Exam Date')).not.toBeChecked();

    fireEvent.click(screen.getByLabelText('Local Vendor Cost (₹, Excl. Tax)'));
    fireEvent.click(screen.getByLabelText('Exam Date'));
    fireEvent.click(screen.getByRole('button', { name: 'Save mandatory fields' }));

    expect(savedData?.recordMandatoryFields).toEqual(['vendorName', 'examDate']);
  });
});
