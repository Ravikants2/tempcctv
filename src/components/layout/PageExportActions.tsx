import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../ui/Button';
import { exportPageTablesToExcel } from '../../utils/pageExport';

export function PageExportActions({ showExcel = true }: { showExcel?: boolean }) {
  const [error, setError] = useState('');

  const exportData = () => {
    setError('');
    try {
      const exported = exportPageTablesToExcel();
      if (!exported) setError('There is no table data on this page to export.');
    } catch (reason) {
      console.error('Failed to export page data as Excel.', reason);
      setError('Could not export Excel data. Please try again.');
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-xs text-red-600">{error}</p>}
      {showExcel && (
        <Button variant="outline" size="sm" onClick={exportData}>
          <Download size={14} /> Export Excel
        </Button>
      )}
    </div>
  );
}
