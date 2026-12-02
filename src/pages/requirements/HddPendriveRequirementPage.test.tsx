import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import HddPendriveRequirementPage from './HddPendriveRequirementPage';

describe('HddPendriveRequirementPage', () => {
  it('switches between the requirement sections', () => {
    render(<HddPendriveRequirementPage />);

    expect(screen.getByRole('tab', { name: 'TC Center details' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'CCTV Details' }));

    expect(screen.getByRole('tab', { name: 'TC Center details' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'CCTV Details' })).toHaveAttribute('aria-selected', 'true');
  });
});
