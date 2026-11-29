import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatBDT, formatMonthLabelBn, paisaToBdtNumber } from './money.ts';
import type { MonthlyGroceryReport, GrocerySettlement } from '../types/accounting.ts';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports rows as UTF-8 BOM CSV so Bengali characters render accurately in Excel.
 */
export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

/**
 * Exports single or multi-sheet Excel (.xlsx) workbook.
 */
export function exportToExcel(
  filename: string,
  sheets: { name: string; headers: string[]; rows: (string | number)[][] }[]
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const data = [sheet.headers, ...sheet.rows];
    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

/**
 * Generates a structured English/Numeric PDF report via jsPDF (safe ASCII/Latin rendering).
 * For rich Bengali typography statements with PAID seal, use openPrintableStatementWindow / print trigger.
 */
export function exportStructuredPdf(params: {
  filename: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  summaryLines?: { label: string; value: string }[];
  paidSeal?: boolean;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFillColor(11, 93, 75);
  doc.rect(0, 0, 595, 72, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('HISABNAMA', 40, 34);
  doc.setFontSize(10);
  doc.text(params.title, 40, 52);

  doc.setTextColor(16, 33, 28);
  doc.setFontSize(10);
  doc.text(params.subtitle, 40, 96);

  if (params.paidSeal) {
    doc.setDrawColor(11, 93, 75);
    doc.setLineWidth(2);
    doc.roundedRect(440, 82, 110, 34, 4, 4);
    doc.setTextColor(11, 93, 75);
    doc.setFontSize(16);
    doc.text('PAID', 475, 105);
  }

  let startY = 126;
  if (params.summaryLines && params.summaryLines.length > 0) {
    doc.setFontSize(10);
    doc.setTextColor(40, 40, 40);
    for (const line of params.summaryLines) {
      doc.text(`${line.label}: ${line.value}`, 40, startY);
      startY += 16;
    }
    startY += 8;
  }

  autoTable(doc, {
    startY,
    head: [params.headers],
    body: params.rows,
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [11, 93, 75], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [246, 244, 238] },
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export function exportGrocerySettlementPdf(
  report: MonthlyGroceryReport,
  settlement: GrocerySettlement | undefined
) {
  const paid = settlement?.paidPaisa ?? 0;
  const prevUnpaid = settlement?.previousUnpaidPaisa ?? 0;
  const remaining = Math.max(0, report.totalSpentPaisa + prevUnpaid - paid);
  const status = settlement?.status ?? (remaining === 0 && report.totalSpentPaisa > 0 ? 'PAID' : 'UNPAID');

  exportStructuredPdf({
    filename: `HISABNAMA_Grocery_Statement_${report.monthKey}.pdf`,
    title: `Household Grocery Statement (${report.monthKey}) - Payable by Sohag Bhai`,
    subtitle: `Month: ${report.monthKey} (${formatMonthLabelBn(report.monthKey)}) | Status: ${status}`,
    paidSeal: status === 'PAID',
    summaryLines: [
      { label: 'Total Monthly Grocery', value: `BDT ${paisaToBdtNumber(report.totalSpentPaisa).toFixed(2)}` },
      { label: 'Previous Unpaid Balance', value: `BDT ${paisaToBdtNumber(prevUnpaid).toFixed(2)}` },
      { label: 'Total Paid', value: `BDT ${paisaToBdtNumber(paid).toFixed(2)}` },
      { label: 'Remaining Due', value: `BDT ${paisaToBdtNumber(remaining).toFixed(2)}` },
    ],
    headers: ['Product', 'Category', 'Quantity', 'Unit', 'Avg Price (BDT)', 'Total (BDT)'],
    rows: report.products.map((p) => [
      p.productName,
      p.category,
      p.totalQuantity,
      p.unit,
      paisaToBdtNumber(p.weightedAvgPricePaisa).toFixed(2),
      paisaToBdtNumber(p.totalSpentPaisa).toFixed(2),
    ]),
  });

  return {
    paidFormatted: formatBDT(paid),
    remainingFormatted: formatBDT(remaining),
    status,
  };
}
