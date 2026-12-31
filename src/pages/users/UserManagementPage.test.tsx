import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../context/AuthContext';
import type { AppData, User } from '../../types';
import { getInitialData } from '../../utils/storage';
import UserManagementPage from './UserManagementPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

describe('UserManagementPage create user access', () => {
  let data: AppData;
  let createdUser: User | undefined;
  const createUserAccount = vi.fn(async (...args: [User, string, AppData['accessRoles'][number]?]) => {
    const [user] = args;
    createdUser = user;
    return user;
  });
  const updateData = vi.fn((updater: (previous: AppData) => AppData) => {
    data = updater(data);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    createdUser = undefined;
    data = {
      ...getInitialData(),
      users: [],
    };
    vi.mocked(useAuth).mockReturnValue({
      currentUser: { id: 'admin', name: 'Admin', email: 'admin@example.com', role: 'super_admin' },
      data,
      syncStatus: 'idle',
      syncError: '',
      isApiConfigured: false,
      login: async () => false,
      logout: async () => undefined,
      createUserAccount,
      changeUserPassword: async () => undefined,
      updateData,
      addAuditLog: vi.fn(),
      can: permission => permission === 'manage_users',
      reloadFromGitHub: async () => undefined,
    });
  });

  it('creates a dedicated role from the permissions selected in Create User', async () => {
    render(<UserManagementPage />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Create User' })[0]);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Ravi User' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ravi.user@example.com' } });
    fireEvent.change(screen.getByLabelText('Temporary password'), { target: { value: 'long-enough-password' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'custom' } });

    fireEvent.click(screen.getByLabelText(/Access Temp\. CCTV/));
    fireEvent.click(screen.getByLabelText(/View requirements/));
    fireEvent.click(screen.getAllByRole('button', { name: 'Create User' })[1]);

    await waitFor(() => expect(createUserAccount).toHaveBeenCalledOnce());
    const [, , accessRole] = createUserAccount.mock.calls[0];
    expect(accessRole).toMatchObject({
      name: 'Ravi User Access',
      permissions: ['module:temp-cctv', 'page:requirements'],
      allZones: false,
      zones: [],
    });
    expect(createdUser?.role).toBe('custom');
    expect(createdUser?.customRoleId).toBe(accessRole?.id);
    expect(updateData).toHaveBeenCalled();
    expect(data.accessRoles).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: accessRole?.id, permissions: ['module:temp-cctv', 'page:requirements'] }),
    ]));
  });
});
