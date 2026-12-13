import * as XLSX from 'xlsx';

/**
 * Exports a single dataset array as a formatted native Excel (.xlsx) workbook.
 */
export function exportToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName: string
): void {
  const safeRows = rows.length > 0 ? rows : [{ Notice: 'No records available' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const finalName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

/**
 * Exports multiple ERP tables into one multi-sheet Master Excel (.xlsx) workbook.
 */
export function exportMasterWorkbook(
  sheets: { name: string; rows: Record<string, unknown>[] }[],
  fileName: string
): void {
  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const safeRows = sheet.rows.length > 0 ? sheet.rows : [{ Notice: 'Empty table' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  });
  const finalName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

/**
 * Downloads clean structured JSON ready for REST API ingestion (Xero, MYOB, Power BI, custom ETL).
 */
export function exportToJson(payload: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
