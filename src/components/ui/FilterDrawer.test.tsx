import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FilterDrawer, type ActiveFilter } from './FilterDrawer';

function FilterDrawerHarness() {
  const [zone, setZone] = useState('North 1');
  const activeFilters: ActiveFilter[] = zone
    ? [{ id: 'zone', label: 'Zone', value: zone, onRemove: () => setZone('') }]
    : [];

  return (
    <FilterDrawer activeFilters={activeFilters}>
      <label>
        Zone
        <select aria-label="Zone"><option>North 1</option></select>
      </label>
    </FilterDrawer>
  );
}

describe('FilterDrawer', () => {
  it('opens from the filter button, removes active filters, and closes with Escape', () => {
    render(<FilterDrawerHarness />);

    const toggle = screen.getByRole('button', { name: /Filter/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Zone: North 1')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Zone filter' }));
    expect(screen.queryByText('Zone: North 1')).not.toBeInTheDocument();
    expect(screen.getByText('No filters applied')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Filters' })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('uses the parent clear-all handler for related filter state', () => {
    const clearAll = vi.fn();
    const onRemove = vi.fn();
    render(
      <FilterDrawer
        activeFilters={[{ id: 'client', label: 'Client', value: 'Client A', onRemove }]}
        onClearAll={clearAll}
      >
        <div />
      </FilterDrawer>
    );

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));

    expect(clearAll).toHaveBeenCalledTimes(1);
    expect(onRemove).not.toHaveBeenCalled();
  });
});
