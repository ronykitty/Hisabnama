import type {
  AccountMovement,
  CashExchange,
  ContactLedger,
  CustodialEntry,
  DirectFund,
  FinancialAccount,
  GroceryPurchase,
  GrocerySettlement,
  MonthlyGroceryProductSummary,
  MonthlyGroceryReport,
  PersonalTransaction,
} from '../types/accounting.ts';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

/**
 * Converts a BDT decimal string/number into exact integer paisa (1 BDT = 100 paisa).
 * Never uses unsafe floating point arithmetic for cumulative ledger math.
 */
export function bdtToPaisa(value: string | number): number {
  const cleaned = String(value).replace(/,/g, '').trim();
  if (!cleaned || isNaN(Number(cleaned))) return 0;
  const negative = cleaned.startsWith('-');
  const absStr = negative ? cleaned.slice(1) : cleaned;
  const [wholePart = '0', fracPart = ''] = absStr.split('.');
  const whole = parseInt(wholePart || '0', 10);
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const frac = parseInt(paddedFrac, 10);
  const total = whole * 100 + frac;
  return negative ? -total : total;
}

export function paisaToBdtNumber(paisa: number): number {
  return Math.round(paisa) / 100;
}

/**
 * Formats integer paisa as BDT with Bengali or English digits, e.g. ৳১২,৫০০
 */
export function formatBDT(paisa: number, useBengaliDigits = true): string {
  const rounded = Math.round(paisa);
  const isNegative = rounded < 0;
  const absPaisa = Math.abs(rounded);
  const whole = Math.floor(absPaisa / 100);
  const rem = absPaisa % 100;

  // South Asian grouping (12,34,567) or standard comma grouping via Intl
  const formattedWhole = new Intl.NumberFormat('en-IN').format(whole);
  const raw =
    rem === 0
      ? `৳${formattedWhole}`
      : `৳${formattedWhole}.${String(rem).padStart(2, '0')}`;
  const signed = isNegative ? `-${raw}` : raw;
  return useBengaliDigits ? toBengaliDigits(signed) : signed;
}

export function computeLineTotalPaisa(quantity: number, unitPricePaisa: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitPricePaisa)) return 0;
  return Math.round(quantity * unitPricePaisa);
}

export function getDhakaNowIso(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}+06:00`;
}

export function getDhakaDateStr(date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getDhakaMonthKey(dateInput?: string | Date): string {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}/.test(dateInput)) {
    return dateInput.slice(0, 7);
  }
  const d = dateInput instanceof Date ? dateInput : new Date();
  return getDhakaDateStr(d).slice(0, 7);
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export function formatMonthLabelBn(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  const idx = Number(m) - 1;
  const mLabel = BN_MONTHS[idx] ?? monthKey;
  return `${mLabel} ${toBengaliDigits(y)}`;
}

export function formatDateBn(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const datePart = isoOrDate.slice(0, 10);
  const [y, m, d] = datePart.split('-');
  if (!y || !m || !d) return isoOrDate;
  const mName = BN_MONTHS[Number(m) - 1] ?? m;
  return `${toBengaliDigits(Number(d))} ${mName}, ${toBengaliDigits(y)}`;
}

export function generateId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateIdempotencyKey(scope: string): string {
  return `${scope}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Dynamic Monthly Grocery Report (Requirement D & E):
 * - Queries ONLY actual purchases for `monthKey`.
 * - NEVER emits rows for unused catalog products (zero-quantity items excluded).
 * - Groups strictly by (productId, unit) so incompatible units (Piece vs KG) are never merged blindly.
 */
export function computeMonthlyGroceryReport(
  purchases: GroceryPurchase[],
  monthKey: string
): MonthlyGroceryReport {
  const monthPurchases = purchases.filter((p) => p.monthKey === monthKey);
  const productMap = new Map<string, MonthlyGroceryProductSummary>();
  const categoryMap = new Map<string, number>();

  let totalSpentPaisa = 0;

  for (const purchase of monthPurchases) {
    totalSpentPaisa += purchase.totalAmountPaisa;
    for (const item of purchase.items) {
      if (item.quantity <= 0) continue;
      const key = `${item.productId}::${item.unit}`;
      const existing = productMap.get(key);
      if (existing) {
        existing.totalQuantity = Math.round((existing.totalQuantity + item.quantity) * 1000) / 1000;
        existing.totalSpentPaisa += item.lineTotalPaisa;
        existing.purchaseCount += 1;
        existing.weightedAvgPricePaisa =
          existing.totalQuantity > 0
            ? Math.round(existing.totalSpentPaisa / existing.totalQuantity)
            : 0;
      } else {
        productMap.set(key, {
          productId: item.productId,
          productName: item.productName,
          productNameBn: item.productNameBn,
          category: item.category,
          unit: item.unit,
          totalQuantity: Math.round(item.quantity * 1000) / 1000,
          totalSpentPaisa: item.lineTotalPaisa,
          weightedAvgPricePaisa:
            item.quantity > 0 ? Math.round(item.lineTotalPaisa / item.quantity) : 0,
          purchaseCount: 1,
        });
      }

      categoryMap.set(item.category, (categoryMap.get(item.category) ?? 0) + item.lineTotalPaisa);
    }
  }

  const products = Array.from(productMap.values()).sort(
    (a, b) => b.totalSpentPaisa - a.totalSpentPaisa
  );
  const categoryTotals = Array.from(categoryMap.entries())
    .map(([category, spent]) => ({ category, totalSpentPaisa: spent }))
    .sort((a, b) => b.totalSpentPaisa - a.totalSpentPaisa);

  const mostFrequentProducts = [...products]
    .sort((a, b) => b.purchaseCount - a.purchaseCount || b.totalQuantity - a.totalQuantity)
    .slice(0, 6);
  const mostExpensiveProducts = [...products]
    .sort((a, b) => b.totalSpentPaisa - a.totalSpentPaisa)
    .slice(0, 6);

  return {
    monthKey,
    totalSpentPaisa,
    purchaseCount: monthPurchases.length,
    products,
    categoryTotals,
    mostFrequentProducts,
    mostExpensiveProducts,
  };
}

/**
 * Computes Personal Income vs Expense summary (Requirement C).
 * Strictly excludes custodial deposits, account transfers, unspent direct funds, and unpaid grocery receivables.
 */
export function computeIncomeVsExpenseSummary(
  transactions: PersonalTransaction[],
  monthKey?: string
) {
  const filtered = monthKey
    ? transactions.filter((t) => t.monthKey === monthKey)
    : transactions;

  let totalIncomePaisa = 0;
  let totalExpensePaisa = 0;

  for (const tx of filtered) {
    if (tx.type === 'income') {
      totalIncomePaisa += tx.isReversal ? -tx.amountPaisa : tx.amountPaisa;
    } else {
      totalExpensePaisa += tx.isReversal ? -tx.amountPaisa : tx.amountPaisa;
    }
  }

  const netBalancePaisa = totalIncomePaisa - totalExpensePaisa;
  const status: 'surplus' | 'deficit' | 'balanced' =
    netBalancePaisa > 0 ? 'surplus' : netBalancePaisa < 0 ? 'deficit' : 'balanced';

  return {
    totalIncomePaisa,
    totalExpensePaisa,
    netBalancePaisa,
    status,
  };
}

/**
 * Computes Sohag Bhai's Custodial Balance (Section 8).
 * Never counted as personal income or personal net worth.
 */
export function computeCustodialSummary(entries: CustodialEntry[]) {
  let totalCustodialPaisa = 0;
  const byAccountPaisa: Record<string, number> = {};

  for (const e of entries) {
    const delta =
      e.entryType === 'opening' || e.entryType === 'deposit'
        ? e.amountPaisa
        : -e.amountPaisa;
    totalCustodialPaisa += delta;
    byAccountPaisa[e.accountId] = (byAccountPaisa[e.accountId] ?? 0) + delta;
  }

  return {
    totalCustodialPaisa,
    byAccountPaisa,
  };
}

/**
 * Computes Account Reconciliation against opening balance + all immutable account_movements.
 */
export function computeAccountReconciliation(
  account: FinancialAccount,
  movements: AccountMovement[]
) {
  const acctMovements = movements.filter((m) => m.accountId === account.id);
  let computedPaisa = account.openingBalancePaisa;
  for (const m of acctMovements) {
    computedPaisa += m.direction === 'credit' ? m.amountPaisa : -m.amountPaisa;
  }
  const discrepancyPaisa = account.currentBalancePaisa - computedPaisa;
  return {
    openingBalancePaisa: account.openingBalancePaisa,
    storedBalancePaisa: account.currentBalancePaisa,
    computedBalancePaisa: computedPaisa,
    discrepancyPaisa,
    isReconciled: discrepancyPaisa === 0,
    movementCount: acctMovements.length,
  };
}

/**
 * Computes Overall Dashboard Balances cleanly separating Personal Assets from Custodial Liabilities.
 */
export function computeDashboardSummaries(params: {
  accounts: FinancialAccount[];
  personalTransactions: PersonalTransaction[];
  groceryPurchases: GroceryPurchase[];
  grocerySettlements: GrocerySettlement[];
  directFunds: DirectFund[];
  custodialEntries: CustodialEntry[];
  cashExchanges: CashExchange[];
  contacts: ContactLedger[];
  selectedMonthKey: string;
}) {
  const {
    accounts,
    personalTransactions,
    groceryPurchases,
    grocerySettlements,
    directFunds,
    custodialEntries,
    contacts,
    selectedMonthKey,
  } = params;

  const monthlyPersonal = computeIncomeVsExpenseSummary(personalTransactions, selectedMonthKey);
  const allTimePersonal = computeIncomeVsExpenseSummary(personalTransactions);
  const custodial = computeCustodialSummary(custodialEntries);

  let cashBalancePaisa = 0;
  let bankBalancePaisa = 0;
  let mfsBalancePaisa = 0; // bKash, Nagad, Rocket
  let totalAccountsBalancePaisa = 0;

  for (const acc of accounts) {
    if (!acc.isActive) continue;
    totalAccountsBalancePaisa += acc.currentBalancePaisa;
    if (acc.accountType === 'cash') cashBalancePaisa += acc.currentBalancePaisa;
    else if (acc.accountType === 'bank') bankBalancePaisa += acc.currentBalancePaisa;
    else if (
      acc.accountType === 'bkash' ||
      acc.accountType === 'nagad' ||
      acc.accountType === 'rocket'
    ) {
      mfsBalancePaisa += acc.currentBalancePaisa;
    }
  }

  // Personal assets exclude custodial funds held on Sohag Bhai's behalf and unspent active direct funds
  const activeDirectFundsRemainingPaisa = directFunds
    .filter((f) => f.status === 'ACTIVE')
    .reduce((sum, f) => sum + f.remainingPaisa, 0);

  const totalPersonalAssetsPaisa =
    totalAccountsBalancePaisa - custodial.totalCustodialPaisa - activeDirectFundsRemainingPaisa;

  const directFundsReceivedPaisa = directFunds.reduce((s, f) => s + f.amountReceivedPaisa, 0);
  const directFundsSpentPaisa = directFunds.reduce((s, f) => s + f.amountSpentPaisa, 0);
  const directFundsRemainingPaisa = activeDirectFundsRemainingPaisa;

  // Grocery monthly due & payments
  const monthPurchasesTotal = groceryPurchases
    .filter((p) => p.monthKey === selectedMonthKey)
    .reduce((s, p) => s + p.totalAmountPaisa, 0);

  const monthSettlement = grocerySettlements.find((s) => s.monthKey === selectedMonthKey);
  const monthPaidPaisa = monthSettlement?.paidPaisa ?? 0;
  const previousUnpaidPaisa = monthSettlement?.previousUnpaidPaisa ?? 0;
  const monthDuePaisa = Math.max(
    0,
    monthPurchasesTotal + previousUnpaidPaisa - monthPaidPaisa
  );

  // Total unpaid grocery across all months
  const totalGroceryBought = groceryPurchases.reduce((s, p) => s + p.totalAmountPaisa, 0);
  const totalGroceryPaid = grocerySettlements.reduce((s, st) => s + st.paidPaisa, 0);
  const totalGroceryDuePaisa = Math.max(0, totalGroceryBought - totalGroceryPaid);

  const receivablesPaisa = contacts
    .filter((c) => c.ledgerType === 'receivable' || c.ledgerType === 'loan_given')
    .reduce((s, c) => s + c.remainingPaisa, 0);

  const payablesPaisa = contacts
    .filter((c) => c.ledgerType === 'payable')
    .reduce((s, c) => s + c.remainingPaisa, 0);

  const loansOutstandingPaisa = contacts
    .filter((c) => c.ledgerType === 'loan_taken')
    .reduce((s, c) => s + c.remainingPaisa, 0);

  return {
    monthlyPersonal,
    allTimePersonal,
    cashBalancePaisa,
    bankBalancePaisa,
    mfsBalancePaisa,
    totalAccountsBalancePaisa,
    totalPersonalAssetsPaisa,
    custodialBalancePaisa: custodial.totalCustodialPaisa,
    custodialByAccountPaisa: custodial.byAccountPaisa,
    directFundsReceivedPaisa,
    directFundsSpentPaisa,
    directFundsRemainingPaisa,
    monthGroceryTotalPaisa: monthPurchasesTotal,
    monthGroceryPaidPaisa: monthPaidPaisa,
    monthGroceryDuePaisa: monthDuePaisa,
    totalGroceryDuePaisa,
    receivablesPaisa,
    payablesPaisa,
    loansOutstandingPaisa,
  };
}
