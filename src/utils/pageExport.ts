import * as XLSX from 'xlsx';

function getTables(): HTMLTableElement[] {
  return Array.from(document.querySelectorAll('main table'));
}

function getFileDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function cleanTable(table: HTMLTableElement): HTMLTableElement {
  const copy = table.cloneNode(true) as HTMLTableElement;
  const header = copy.rows[0];
  if (!header) return copy;
  const actionColumns = Array.from(header.cells)
    .map((cell, index) => /^(actions?|quotation)$/i.test(cell.textContent?.trim() || '') ? index : -1)
    .filter(index => index >= 0);

  Array.from(copy.rows).forEach(row => {
    actionColumns.slice().reverse().forEach(index => row.deleteCell(index));
    row.querySelectorAll('th button').forEach(button => {
      const label = button.firstChild?.textContent?.trim() || button.textContent?.trim() || '';
      button.replaceWith(document.createTextNode(label));
    });
  });
  return copy;
}

export function exportPageTablesToExcel(): boolean {
  const tables = getTables();
  if (tables.length === 0) return false;

  const workbook = XLSX.utils.book_new();
  tables.forEach((table, index) => {
    const worksheet = XLSX.utils.table_to_sheet(cleanTable(table));
    const heading = table.closest('section')?.querySelector('h1, h2, h3')?.textContent
      || table.closest('div')?.querySelector('h1, h2, h3')?.textContent
      || `Table ${index + 1}`;
    const sheetName = heading.replace(/[\\/?*:[\]]/g, ' ').trim().slice(0, 31) || `Table ${index + 1}`;
    let uniqueName = sheetName;
    let suffix = 2;
    while (workbook.SheetNames.includes(uniqueName)) {
      const suffixText = ` ${suffix++}`;
      uniqueName = `${sheetName.slice(0, 31 - suffixText.length)}${suffixText}`;
    }
    XLSX.utils.book_append_sheet(workbook, worksheet, uniqueName);
  });
  XLSX.writeFile(workbook, `ion-cctv-page-data-${getFileDate()}.xlsx`);
  return true;
}
