import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import HddPendriveRequirementPage from './HddPendriveRequirementPage';

describe('HddPendriveRequirementPage', () => {
  it('opens the first section when navigating to the parent tab', () => {
    render(
      <MemoryRouter initialEntries={['/hdd-pendrive-requirement']}>
        <Routes>
          <Route path="/hdd-pendrive-requirement/*" element={<HddPendriveRequirementPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'TC Center details' })).toBeInTheDocument();
  });

  it('shows the section selected by its sub-tab route', () => {
    render(
      <MemoryRouter initialEntries={['/hdd-pendrive-requirement/cctv-details']}>
        <Routes>
          <Route path="/hdd-pendrive-requirement/*" element={<HddPendriveRequirementPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'CCTV Details' })).toBeInTheDocument();
  });
});
