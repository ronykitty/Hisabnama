import type {
  AccountMovement,
  CashExchange,
  ContactLedger,
  CustodialEntry,
  DailyGroceryReport,
  DirectFund,
  FinancialAccount,
  GroceryPurchase,
  GrocerySettlement,
  MonthlyBillSubgroupSummary,
  MonthlyGroceryGroupedBreakdown,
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
  const normalized = rounded === 0 ? 0 : rounded;
  const isNegative = normalized < 0;
  const absPaisa = Math.abs(normalized);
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

export function formatDateBn(isoOrDate: string, useBengaliDigits = true): string {
  if (!isoOrDate) return '—';
  const datePart = isoOrDate.slice(0, 10);
  const [y, m, d] = datePart.split('-');
  if (!y || !m || !d) return isoOrDate;
  const mName = BN_MONTHS[Number(m) - 1] ?? m;
  const out = `${Number(d)} ${mName}, ${y}`;
  return useBengaliDigits ? toBengaliDigits(out) : out;
}

function getBengaliPeriodLabel(hour24: number): string {
  if (hour24 >= 4 && hour24 < 6) return 'ভোর';
  if (hour24 >= 6 && hour24 < 12) return 'সকাল';
  if (hour24 >= 12 && hour24 < 16) return 'দুপুর';
  if (hour24 >= 16 && hour24 < 18) return 'বিকাল';
  if (hour24 >= 18 && hour24 < 20) return 'সন্ধ্যা';
  return 'রাত';
}

export function formatDateTimeBn(isoOrDate: string, useBengaliDigits = true): string {
  if (!isoOrDate) return '—';
  if (!/T\d{2}:\d{2}/.test(isoOrDate)) {
    return formatDateBn(isoOrDate, useBengaliDigits);
  }

  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    return formatDateBn(isoOrDate, useBengaliDigits);
  }

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(parsed);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = get('year');
  const monthIdx = Number(get('month')) - 1;
  const day = Number(get('day'));
  const hour24 = Number(get('hour')) % 24;
  const minute = get('minute');

  const mName = BN_MONTHS[monthIdx] ?? get('month');
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const period = getBengaliPeriodLabel(hour24);
  const formatted = `${day} ${mName}, ${year} · ${period} ${hour12}:${minute}`;
  return useBengaliDigits ? toBengaliDigits(formatted) : formatted;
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

const STANDARD_MONTHLY_BILLS: { key: string; matchTokens: string[]; labelBn: string }[] = [
  { key: 'gas', matchTokens: ['prod_bill_gas', 'gas bill', 'গ্যাস'], labelBn: 'গ্যাস বিল' },
  { key: 'electricity', matchTokens: ['prod_bill_electricity', 'electricity', 'বিদ্যুৎ'], labelBn: 'বিদ্যুৎ বিল' },
  { key: 'internet', matchTokens: ['prod_bill_internet', 'internet', 'wifi', 'ইন্টারনেট'], labelBn: 'ইন্টারনেট বিল' },
  { key: 'rahim', matchTokens: ['prod_bill_rahim', 'rahim', 'রাহিম'], labelBn: 'রাহিমের বিল' },
  { key: 'maid', matchTokens: ['prod_bill_maid', 'maid', 'househelp', 'কাজের মহিলা', 'বুয়া'], labelBn: 'কাজের মহিলার বিল' },
  { key: 'milk', matchTokens: ['prod_bill_milk', 'milk bill', 'দুধ বিল', 'দুধ'], labelBn: 'দুধ বিল' },
];

function resolveMonthlyBillGroup(productId: string, productName: string, productNameBn: string): { key: string; labelBn: string } {
  const hay = `${productId} ${productName} ${productNameBn}`.toLowerCase();
  for (const def of STANDARD_MONTHLY_BILLS) {
    if (def.matchTokens.some((tok) => hay.includes(tok))) {
      return { key: def.key, labelBn: def.labelBn };
    }
  }
  return {
    key: `bill_${productId || productName}`,
    labelBn: productNameBn || productName || 'অন্যান্য মাসিক বিল',
  };
}

/**
 * Dynamic Monthly Grocery Report (Requirement D & E):
 * - Queries ONLY actual purchases for `monthKey`.
 * - NEVER emits rows for unused catalog products (zero-quantity items excluded).
 * - Groups strictly by (productId, unit) so incompatible units (Piece vs KG) are never merged blindly.
 * - Rolls all Kacha Bazar categories together while separating Fruits, Medical, and 6 Monthly Bill subgroups.
 */
export function computeMonthlyGroceryReport(
  purchases: GroceryPurchase[],
  monthKey: string
): MonthlyGroceryReport {
  const monthPurchases = purchases.filter((p) => p.monthKey === monthKey);
  const productMap = new Map<string, MonthlyGroceryProductSummary>();
  const categoryMap = new Map<string, number>();

  let totalSpentPaisa = 0;
  let kachaBazarTotalPaisa = 0;
  let fruitsTotalPaisa = 0;
  let medicalTotalPaisa = 0;
  let monthlyBillsTotalPaisa = 0;

  const billGroupMap = new Map<string, MonthlyBillSubgroupSummary>(
    STANDARD_MONTHLY_BILLS.map((def) => [
      def.key,
      { key: def.key, labelBn: def.labelBn, totalSpentPaisa: 0, entryCount: 0 },
    ])
  );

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

      if (item.category === 'Fruits') {
        fruitsTotalPaisa += item.lineTotalPaisa;
      } else if (item.category === 'Medical Expenses') {
        medicalTotalPaisa += item.lineTotalPaisa;
      } else if (item.category === 'Monthly Bills') {
        monthlyBillsTotalPaisa += item.lineTotalPaisa;
        const grp = resolveMonthlyBillGroup(item.productId, item.productName, item.productNameBn);
        const cur = billGroupMap.get(grp.key) ?? {
          key: grp.key,
          labelBn: grp.labelBn,
          totalSpentPaisa: 0,
          entryCount: 0,
        };
        cur.totalSpentPaisa += item.lineTotalPaisa;
        cur.entryCount += 1;
        billGroupMap.set(grp.key, cur);
      } else {
        kachaBazarTotalPaisa += item.lineTotalPaisa;
      }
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

  const groupedBreakdown: MonthlyGroceryGroupedBreakdown = {
    kachaBazarTotalPaisa,
    fruitsTotalPaisa,
    medicalTotalPaisa,
    monthlyBillsTotalPaisa,
    monthlyBillGroups: Array.from(billGroupMap.values()),
  };

  return {
    monthKey,
    totalSpentPaisa,
    purchaseCount: monthPurchases.length,
    products,
    categoryTotals,
    mostFrequentProducts,
    mostExpensiveProducts,
    groupedBreakdown,
  };
}

export function computeDailyGroceryReport(
  purchases: GroceryPurchase[],
  dateStr: string
): DailyGroceryReport {
  const dayPurchases = purchases
    .filter((p) => p.purchasedAt.slice(0, 10) === dateStr)
    .sort((a, b) => a.purchasedAt.localeCompare(b.purchasedAt));

  const productMap = new Map<string, MonthlyGroceryProductSummary>();
  let totalSpentPaisa = 0;

  for (const purchase of dayPurchases) {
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
    }
  }

  return {
    dateStr,
    totalSpentPaisa,
    purchaseCount: dayPurchases.length,
    purchases: dayPurchases,
    products: Array.from(productMap.values()).sort((a, b) => b.totalSpentPaisa - a.totalSpentPaisa),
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

export function computePreviousUnpaidGroceryPaisa(
  groceryPurchases: GroceryPurchase[],
  grocerySettlements: GrocerySettlement[],
  selectedMonthKey: string
): number {
  const existing = grocerySettlements.find((s) => s.monthKey === selectedMonthKey);
  if (existing) return existing.previousUnpaidPaisa;
  let unpaid = 0;
  const months = new Set(
    groceryPurchases
      .filter((p) => p.monthKey < selectedMonthKey)
      .map((p) => p.monthKey)
  );
  for (const mk of months) {
    const bought = groceryPurchases
      .filter((p) => p.monthKey === mk)
      .reduce((s, p) => s + p.totalAmountPaisa, 0);
    const paid = grocerySettlements.find((s) => s.monthKey === mk)?.paidPaisa ?? 0;
    unpaid += Math.max(0, bought - paid);
  }
  return unpaid;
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
  const previousUnpaidPaisa =
    monthSettlement?.previousUnpaidPaisa ??
    computePreviousUnpaidGroceryPaisa(groceryPurchases, grocerySettlements, selectedMonthKey);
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
