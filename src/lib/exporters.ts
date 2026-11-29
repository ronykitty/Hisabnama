import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  formatBDT,
  formatDateBn,
  formatDateTimeBn,
  formatMonthLabelBn,
  getDhakaNowIso,
  toBengaliDigits,
} from './money.ts';
import { GROCERY_CATEGORY_BN } from './seedData.ts';
import type {
  DailyGroceryReport,
  FinancialAccount,
  GroceryPurchase,
  GrocerySettlement,
  MonthlyGroceryReport,
} from '../types/accounting.ts';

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

// ============================================================================
// High-DPI Native-Shaped Bengali Canvas -> Multi-page A4 PDF Renderer
// Fixes WinAnsi / Helvetica Bengali glyph corruption & যুক্তবর্ণ breakage.
// ============================================================================

const PAGE_W = 1240; // A4 @ 150 DPI
const PAGE_H = 1754;
const MARGIN_X = 64;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_FAMILY = "'Noto Sans Bengali', 'Hind Siliguri', 'Inter', sans-serif";

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const raw = String(text ?? '');
  if (!raw) return [''];
  const paragraphs = raw.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    // If a single long token exceeds maxWidth, split by character
    if (ctx.measureText(current).width > maxWidth) {
      let chunk = '';
      for (const ch of current) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) lines.push(chunk);
    } else {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines : [''];
}

function isRightAlignedHeader(header: string): boolean {
  const h = header.toLowerCase();
  return (
    h.includes('টাকা') ||
    h.includes('পরিমাণ') ||
    h.includes('মূল্য') ||
    h.includes('দর') ||
    h.includes('ব্যয়') ||
    h.includes('বকেয়া') ||
    h.includes('পরিশোধ') ||
    h.includes('স্থিতি') ||
    h.includes('মোট') ||
    h.includes('amount') ||
    h.includes('total') ||
    h.includes('price') ||
    h.includes('balance') ||
    h.includes('bdt') ||
    h.includes('৳')
  );
}

function computeColumnWidths(
  ctx: CanvasRenderingContext2D,
  headers: string[],
  rows: (string | number)[][],
  totalWidth: number
): number[] {
  const colCount = headers.length;
  if (colCount === 0) return [];
  const weights = new Array<number>(colCount).fill(80);

  ctx.font = `700 20px ${FONT_FAMILY}`;
  for (let c = 0; c < colCount; c++) {
    weights[c] = Math.max(weights[c], Math.min(280, ctx.measureText(String(headers[c] ?? '')).width + 32));
  }

  ctx.font = `400 19px ${FONT_FAMILY}`;
  const sampleRows = rows.slice(0, 60);
  for (const row of sampleRows) {
    for (let c = 0; c < colCount; c++) {
      const w = ctx.measureText(String(row[c] ?? '')).width + 28;
      weights[c] = Math.max(weights[c], Math.min(340, w));
    }
  }

  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => (w / sum) * totalWidth);
}

function createPageCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PDF রেন্ডারিং কনটেক্সট তৈরি করা যায়নি।');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBrandMarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  const s = size / 64;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // White rounded badge so logo pops against #0B5D4B header
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 0, 0, 64, 64, 14);
  ctx.fill();

  // Left & right ledger pages in Ledger Green
  ctx.fillStyle = '#0B5D4B';
  ctx.beginPath();
  ctx.moveTo(15, 21);
  ctx.quadraticCurveTo(15, 18, 18, 18);
  ctx.lineTo(29.5, 18);
  ctx.quadraticCurveTo(32, 18, 32, 20.5);
  ctx.lineTo(32, 45.5);
  ctx.quadraticCurveTo(32, 43.5, 30, 43.5);
  ctx.lineTo(18, 43.5);
  ctx.quadraticCurveTo(15, 43.5, 15, 40.5);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(49, 21);
  ctx.quadraticCurveTo(49, 18, 46, 18);
  ctx.lineTo(34.5, 18);
  ctx.quadraticCurveTo(32, 18, 32, 20.5);
  ctx.lineTo(32, 45.5);
  ctx.quadraticCurveTo(32, 43.5, 34, 43.5);
  ctx.lineTo(46, 43.5);
  ctx.quadraticCurveTo(49, 43.5, 49, 40.5);
  ctx.closePath();
  ctx.fill();

  // Book text lines + amber accent
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 19, 24, 8.5, 2.4, 1.2);
  ctx.fill();
  drawRoundedRect(ctx, 19, 30, 8.5, 2.4, 1.2);
  ctx.fill();
  drawRoundedRect(ctx, 36.5, 24, 8.5, 2.4, 1.2);
  ctx.fill();
  drawRoundedRect(ctx, 36.5, 30, 8.5, 2.4, 1.2);
  ctx.fill();

  ctx.fillStyle = '#F2A93B';
  drawRoundedRect(ctx, 19, 36, 8.5, 2.4, 1.2);
  ctx.fill();
  drawRoundedRect(ctx, 36.5, 36, 8.5, 2.4, 1.2);
  ctx.fill();

  ctx.restore();
}

export async function exportStructuredPdf(params: {
  filename: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  summaryLines?: { label: string; value: string }[];
  paidSeal?: boolean;
}): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font-ready wait errors
    }
  }

  const pages: HTMLCanvasElement[] = [];
  let current = createPageCanvas();
  pages.push(current.canvas);
  const generatedLabel = formatDateTimeBn(getDhakaNowIso(), true);

  const drawHeaderBanner = (ctx: CanvasRenderingContext2D, isFirstPage: boolean) => {
    const bannerH = isFirstPage ? 156 : 96;
    ctx.fillStyle = '#0B5D4B';
    ctx.fillRect(0, 0, PAGE_W, bannerH);

    // Subtle amber accent bar along bottom of header
    ctx.fillStyle = '#F2A93B';
    ctx.fillRect(0, bannerH - 4, PAGE_W, 4);

    if (isFirstPage) {
      drawBrandMarkOnCanvas(ctx, MARGIN_X, 26, 68);
      const textX = MARGIN_X + 86;

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 32px ${FONT_FAMILY}`;
      ctx.fillText('হিসাবনামা · HISABNAMA', textX, 58);

      ctx.font = `600 21px ${FONT_FAMILY}`;
      ctx.fillStyle = '#E2F3EE';
      ctx.fillText(params.title, textX, 92);

      ctx.font = `400 17px ${FONT_FAMILY}`;
      ctx.fillStyle = '#CBE7DF';
      ctx.fillText(params.subtitle, textX, 124);
    } else {
      drawBrandMarkOnCanvas(ctx, MARGIN_X, 22, 48);
      const textX = MARGIN_X + 64;

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 22px ${FONT_FAMILY}`;
      ctx.fillText('হিসাবনামা · HISABNAMA', textX, 46);

      ctx.font = `500 17px ${FONT_FAMILY}`;
      ctx.fillStyle = '#E2F3EE';
      ctx.fillText(params.title, textX, 74);
    }
  };

  drawHeaderBanner(current.ctx, true);
  let y = 186;

  // Optional PAID stamp
  if (params.paidSeal) {
    const ctx = current.ctx;
    ctx.save();
    ctx.strokeStyle = '#0B5D4B';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, PAGE_W - MARGIN_X - 230, 168, 230, 62, 10);
    ctx.stroke();
    ctx.fillStyle = '#0B5D4B';
    ctx.font = `700 23px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText('PAID · পরিশোধিত', PAGE_W - MARGIN_X - 115, 207);
    ctx.restore();
  }

  // Optional summary box
  if (params.summaryLines && params.summaryLines.length > 0) {
    const ctx = current.ctx;
    const boxW = params.paidSeal ? CONTENT_W - 260 : CONTENT_W;
    const boxH = params.summaryLines.length * 34 + 28;
    ctx.fillStyle = '#F6F4EE';
    drawRoundedRect(ctx, MARGIN_X, y, boxW, boxH, 12);
    ctx.fill();
    ctx.strokeStyle = '#E2DDD1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    let sy = y + 36;
    for (const line of params.summaryLines) {
      ctx.fillStyle = '#4A5954';
      ctx.font = `500 20px ${FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.fillText(`${line.label}:`, MARGIN_X + 20, sy);

      ctx.fillStyle = '#10211C';
      ctx.font = `700 21px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.fillText(line.value, MARGIN_X + boxW - 20, sy);
      sy += 34;
    }
    ctx.textAlign = 'left';
    y += Math.max(boxH, params.paidSeal ? 82 : 0) + 26;
  } else if (params.paidSeal) {
    y += 74;
  }

  const colWidths = computeColumnWidths(current.ctx, params.headers, params.rows, CONTENT_W);
  const colRightFlags = params.headers.map(isRightAlignedHeader);
  const cellPadX = 12;
  const lineH = 27;

  const drawTableHeader = (ctx: CanvasRenderingContext2D, startY: number): number => {
    ctx.font = `700 19px ${FONT_FAMILY}`;
    const wrappedHeaders = params.headers.map((h, i) =>
      wrapTextLines(ctx, String(h ?? ''), Math.max(30, colWidths[i] - cellPadX * 2))
    );
    const maxLines = Math.max(1, ...wrappedHeaders.map((w) => w.length));
    const headerH = maxLines * 25 + 22;

    ctx.fillStyle = '#0B5D4B';
    ctx.fillRect(MARGIN_X, startY, CONTENT_W, headerH);

    ctx.fillStyle = '#FFFFFF';
    let cx = MARGIN_X;
    for (let i = 0; i < params.headers.length; i++) {
      const right = colRightFlags[i];
      ctx.textAlign = right ? 'right' : 'left';
      const tx = right ? cx + colWidths[i] - cellPadX : cx + cellPadX;
      wrappedHeaders[i].forEach((ln, li) => {
        ctx.fillText(ln, tx, startY + 28 + li * 25);
      });
      cx += colWidths[i];
    }
    ctx.textAlign = 'left';
    return startY + headerH;
  };

  if (params.headers.length > 0) {
    y = drawTableHeader(current.ctx, y);
  }

  if (params.rows.length === 0) {
    current.ctx.fillStyle = '#6B7280';
    current.ctx.font = `400 20px ${FONT_FAMILY}`;
    current.ctx.fillText('নির্বাচিত সময়সীমায় কোনো তথ্য পাওয়া যায়নি।', MARGIN_X + 12, y + 40);
  } else {
    for (let rIdx = 0; rIdx < params.rows.length; rIdx++) {
      const row = params.rows[rIdx];
      current.ctx.font = `400 19px ${FONT_FAMILY}`;
      const wrappedCells = params.headers.map((_, cIdx) =>
        wrapTextLines(current.ctx, String(row[cIdx] ?? ''), Math.max(30, colWidths[cIdx] - cellPadX * 2))
      );
      const maxLines = Math.max(1, ...wrappedCells.map((w) => w.length));
      const rowH = maxLines * lineH + 18;

      if (y + rowH > PAGE_H - 90) {
        current = createPageCanvas();
        pages.push(current.canvas);
        drawHeaderBanner(current.ctx, false);
        y = 122;
        if (params.headers.length > 0) {
          y = drawTableHeader(current.ctx, y);
        }
      }

      const ctx = current.ctx;
      ctx.fillStyle = rIdx % 2 === 1 ? '#F6F4EE' : '#FFFFFF';
      ctx.fillRect(MARGIN_X, y, CONTENT_W, rowH);

      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y + rowH);
      ctx.lineTo(MARGIN_X + CONTENT_W, y + rowH);
      ctx.stroke();

      ctx.fillStyle = '#10211C';
      ctx.font = `400 19px ${FONT_FAMILY}`;
      let cx = MARGIN_X;
      for (let cIdx = 0; cIdx < params.headers.length; cIdx++) {
        const right = colRightFlags[cIdx];
        ctx.textAlign = right ? 'right' : 'left';
        const tx = right ? cx + colWidths[cIdx] - cellPadX : cx + cellPadX;
        wrappedCells[cIdx].forEach((ln, li) => {
          ctx.fillText(ln, tx, y + 29 + li * lineH);
        });
        cx += colWidths[cIdx];
      }
      ctx.textAlign = 'left';
      y += rowH;
    }
  }

  // Page footers
  const totalPages = pages.length;
  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, PAGE_H - 64);
    ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 64);
    ctx.stroke();

    ctx.fillStyle = '#6B7280';
    ctx.font = `400 16px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(`হিসাবনামা · তৈরি: ${generatedLabel}`, MARGIN_X, PAGE_H - 34);
    ctx.textAlign = 'right';
    ctx.fillText(
      `পৃষ্ঠা ${toBengaliDigits(idx + 1)} / ${toBengaliDigits(totalPages)}`,
      PAGE_W - MARGIN_X,
      PAGE_H - 34
    );
    ctx.textAlign = 'left';
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  pages.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}

export async function exportGrocerySettlementPdf(
  report: MonthlyGroceryReport,
  settlement: GrocerySettlement | undefined
) {
  const paid = settlement?.paidPaisa ?? 0;
  const prevUnpaid = settlement?.previousUnpaidPaisa ?? 0;
  const remaining = Math.max(0, report.totalSpentPaisa + prevUnpaid - paid);
  const status = settlement?.status ?? (remaining === 0 && report.totalSpentPaisa > 0 ? 'PAID' : 'UNPAID');
  const statusBn =
    status === 'PAID'
      ? 'পরিশোধিত (PAID)'
      : status === 'PARTIALLY_PAID'
      ? 'আংশিক পরিশোধিত'
      : 'অপরিশোধিত (UNPAID)';

  const gb = report.groupedBreakdown;
  const activeBills = gb.monthlyBillGroups
    .filter((b) => b.totalSpentPaisa > 0)
    .map((b) => `${b.labelBn}: ${formatBDT(b.totalSpentPaisa, true)}`)
    .join(' · ');

  const summaryLines: { label: string; value: string }[] = [
    { label: 'কাঁচাবাজার ও দৈনিক বাজার (মাস শেষে একত্রে)', value: formatBDT(gb.kachaBazarTotalPaisa, true) },
    { label: 'ফল কেনার খরচ', value: formatBDT(gb.fruitsTotalPaisa, true) },
    ...(gb.medicalTotalPaisa > 0
      ? [{ label: 'মেডিক্যাল সংক্রান্ত খরচ', value: formatBDT(gb.medicalTotalPaisa, true) }]
      : []),
    {
      label: activeBills ? `মাসিক বিলসমূহ (${activeBills})` : 'মাসিক বিলসমূহ',
      value: formatBDT(gb.monthlyBillsTotalPaisa, true),
    },
    { label: 'চলতি মাসের সর্বমোট খরচ', value: formatBDT(report.totalSpentPaisa, true) },
    { label: 'পূর্বের অপরিশোধিত বকেয়া', value: formatBDT(prevUnpaid, true) },
    { label: 'পরিশোধিত অর্থ', value: formatBDT(paid, true) },
    { label: 'অবশিষ্ট বকেয়া', value: formatBDT(remaining, true) },
  ];

  await exportStructuredPdf({
    filename: `HISABNAMA_Grocery_Statement_${report.monthKey}.pdf`,
    title: `মাসিক বাজার, বিল ও নিষ্পত্তি বিবরণী (${formatMonthLabelBn(report.monthKey)})`,
    subtitle: `সোহাগ ভাই প্রদেয় হিসাব · অবস্থা: ${statusBn}`,
    paidSeal: status === 'PAID',
    summaryLines,
    headers: ['পণ্যের নাম / বিল', 'ক্যাটাগরি', 'পরিমাণ ও একক', 'গড় দর (৳)', 'মোট টাকা (৳)'],
    rows: report.products.map((p) => [
      `${p.productNameBn} (${p.productName})`,
      GROCERY_CATEGORY_BN[p.category] ?? p.category,
      `${toBengaliDigits(p.totalQuantity)} ${p.unit}`,
      formatBDT(p.weightedAvgPricePaisa, true),
      formatBDT(p.totalSpentPaisa, true),
    ]),
  });

  return {
    paidFormatted: formatBDT(paid),
    remainingFormatted: formatBDT(remaining),
    status,
  };
}

export async function exportDailyGroceryPdf(
  dailyReport: DailyGroceryReport,
  accounts: FinancialAccount[]
) {
  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অ্যাকাউন্ট';
  const rows: (string | number)[][] = [];

  for (const gp of dailyReport.purchases) {
    const paymentStr =
      gp.paymentSplits && gp.paymentSplits.length > 0
        ? gp.paymentSplits
            .map((sp) => `${sp.methodLabel || getAccountName(sp.accountId)} (${formatBDT(sp.amountPaisa, true)})`)
            .join(' + ')
        : getAccountName(gp.accountId);

    for (const item of gp.items) {
      rows.push([
        formatDateTimeBn(gp.purchasedAt, true),
        gp.vendorName,
        `${item.productNameBn} (${GROCERY_CATEGORY_BN[item.category] ?? item.category})`,
        `${toBengaliDigits(item.quantity)} ${item.unit}`,
        formatBDT(item.unitPricePaisa, true),
        paymentStr,
        formatBDT(item.lineTotalPaisa, true),
      ]);
    }
  }

  await exportStructuredPdf({
    filename: `HISABNAMA_Daily_Bazar_${dailyReport.dateStr}.pdf`,
    title: `দৈনন্দিন বাজার বিবরণী (${formatDateBn(dailyReport.dateStr, true)})`,
    subtitle: `দৈনিক ক্রয় সংখ্যা: ${toBengaliDigits(dailyReport.purchaseCount)}টি · মোট পণ্য: ${toBengaliDigits(rows.length)}টি`,
    summaryLines: [
      { label: 'নির্বাচিত তারিখ', value: formatDateBn(dailyReport.dateStr, true) },
      { label: 'মোট বাজার বিল', value: formatBDT(dailyReport.totalSpentPaisa, true) },
    ],
    headers: ['সময়', 'দোকান / বাজার', 'পণ্য ও খাত', 'পরিমাণ', 'একক দর', 'পেমেন্ট মাধ্যম', 'মোট টাকা (৳)'],
    rows,
  });
}

export async function exportMonthDayWiseGroceryPdf(
  monthKey: string,
  purchases: GroceryPurchase[],
  accounts: FinancialAccount[]
) {
  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অ্যাকাউন্ট';
  const monthPurchases = purchases
    .filter((p) => p.monthKey === monthKey)
    .sort((a, b) => a.purchasedAt.localeCompare(b.purchasedAt));

  let monthTotal = 0;
  const rows: (string | number)[][] = [];

  for (const gp of monthPurchases) {
    monthTotal += gp.totalAmountPaisa;
    const paymentStr =
      gp.paymentSplits && gp.paymentSplits.length > 0
        ? gp.paymentSplits
            .map((sp) => `${sp.methodLabel || getAccountName(sp.accountId)}`)
            .join(' + ')
        : getAccountName(gp.accountId);

    for (const item of gp.items) {
      rows.push([
        formatDateTimeBn(gp.purchasedAt, true),
        gp.vendorName,
        item.productNameBn,
        `${toBengaliDigits(item.quantity)} ${item.unit}`,
        formatBDT(item.unitPricePaisa, true),
        paymentStr,
        formatBDT(item.lineTotalPaisa, true),
      ]);
    }
  }

  await exportStructuredPdf({
    filename: `HISABNAMA_Daily_Log_${monthKey}.pdf`,
    title: `তারিখভিত্তিক বিস্তারিত বাজার খতিয়ান (${formatMonthLabelBn(monthKey)})`,
    subtitle: `সকল দিনের প্রতিটি বাজার ও পণ্যের পূর্ণাঙ্গ তালিকা`,
    summaryLines: [
      { label: 'মোট বাজার সংখ্যা', value: `${toBengaliDigits(monthPurchases.length)} বার` },
      { label: 'মাসের সর্বমোট খরচ', value: formatBDT(monthTotal, true) },
    ],
    headers: ['তারিখ ও সময়', 'দোকান / বাজার', 'পণ্যের নাম', 'পরিমাণ', 'দর', 'পেমেন্ট', 'মোট টাকা (৳)'],
    rows,
  });
}
