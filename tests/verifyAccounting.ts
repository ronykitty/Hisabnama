import assert from 'node:assert/strict';
import {
  bdtToPaisa,
  computeAccountReconciliation,
  computeCustodialSummary,
  computeDashboardSummaries,
  computeIncomeVsExpenseSummary,
  computeLineTotalPaisa,
  computeMonthlyGroceryReport,
  formatBDT,
} from '../src/lib/money.ts';
import { createRolePermissions } from '../src/lib/permissions.ts';
import type {
  AccountMovement,
  ContactLedger,
  CustodialEntry,
  DirectFund,
  FinancialAccount,
  GroceryPurchase,
  GrocerySettlement,
  PersonalTransaction,
} from '../src/types/accounting.ts';

console.log('Running HISABNAMA Acceptance & Financial Integrity Verification...\n');

// 1. Integer Paisa Arithmetic & BDT Formatting
assert.equal(bdtToPaisa('12500'), 1250000);
assert.equal(bdtToPaisa('12.50'), 1250);
assert.equal(computeLineTotalPaisa(2.5, bdtToPaisa('172')), 43000); // 2.5L * 172 = 430 BDT
assert.equal(formatBDT(1250000, true), '৳১২,৫০০');
assert.equal(formatBDT(1250000, false), '৳12,500');
console.log('✓ 1. Integer paisa arithmetic & Bengali BDT formatting verified');

// 2. Dynamic Monthly Grocery Report:
// - Must aggregate 150 + 120 = 270 Eggs in Piece
// - Must track Soybean Oil, Cardamom, Cinnamon independently
// - Must EXCLUDE unused catalog products (e.g., Broccoli was not purchased in 2026-11)
// - Must NOT sum incompatible units (e.g., Eggs in Piece vs Eggs in Dozen stay separate)
const purchases: GroceryPurchase[] = [
  {
    id: 'gp1',
    ownerId: 'u1',
    monthKey: '2026-11',
    purchasedAt: '2026-11-04T10:00:00+06:00',
    vendorName: 'Karwan Bazar',
    accountId: 'acc_cash',
    totalAmountPaisa: 150 * 1200 + 5 * 17200 + 100 * 420,
    idempotencyKey: 'k1',
    viewerEmails: [],
    editorEmails: [],
    items: [
      {
        productId: 'prod_eggs',
        productName: 'Eggs',
        productNameBn: 'ডিম (ফার্ম)',
        category: 'Eggs',
        quantity: 150,
        unit: 'Piece',
        unitPricePaisa: 1200,
        lineTotalPaisa: 180000,
      },
      {
        productId: 'prod_soybean_oil',
        productName: 'Soybean Oil',
        productNameBn: 'সয়াবিন তেল',
        category: 'Oil and Spices',
        quantity: 5,
        unit: 'Liter',
        unitPricePaisa: 17200,
        lineTotalPaisa: 86000,
      },
      {
        productId: 'prod_cardamom',
        productName: 'Cardamom',
        productNameBn: 'এলাচ',
        category: 'Oil and Spices',
        quantity: 100,
        unit: 'Gram',
        unitPricePaisa: 420,
        lineTotalPaisa: 42000,
      },
    ],
  },
  {
    id: 'gp2',
    ownerId: 'u1',
    monthKey: '2026-11',
    purchasedAt: '2026-11-15T11:00:00+06:00',
    vendorName: 'Shwapno',
    accountId: 'acc_bkash',
    totalAmountPaisa: 120 * 1250 + 50 * 90,
    idempotencyKey: 'k2',
    viewerEmails: [],
    editorEmails: [],
    items: [
      {
        productId: 'prod_eggs',
        productName: 'Eggs',
        productNameBn: 'ডিম (ফার্ম)',
        category: 'Eggs',
        quantity: 120,
        unit: 'Piece',
        unitPricePaisa: 1250,
        lineTotalPaisa: 150000,
      },
      {
        productId: 'prod_cinnamon',
        productName: 'Cinnamon',
        productNameBn: 'দারুচিনি',
        category: 'Oil and Spices',
        quantity: 50,
        unit: 'Gram',
        unitPricePaisa: 90,
        lineTotalPaisa: 4500,
      },
    ],
  },
  // Incompatible unit test in same month (Eggs in Dozen)
  {
    id: 'gp3',
    ownerId: 'u1',
    monthKey: '2026-11',
    purchasedAt: '2026-11-20T12:00:00+06:00',
    vendorName: 'Local Shop',
    accountId: 'acc_cash',
    totalAmountPaisa: 2 * 15000,
    idempotencyKey: 'k3',
    viewerEmails: [],
    editorEmails: [],
    items: [
      {
        productId: 'prod_eggs',
        productName: 'Eggs',
        productNameBn: 'ডিম (ফার্ম)',
        category: 'Eggs',
        quantity: 2,
        unit: 'Dozen',
        unitPricePaisa: 15000,
        lineTotalPaisa: 30000,
      },
    ],
  },
];

const novReport = computeMonthlyGroceryReport(purchases, '2026-11');
const eggsPiece = novReport.products.find((p) => p.productId === 'prod_eggs' && p.unit === 'Piece');
const eggsDozen = novReport.products.find((p) => p.productId === 'prod_eggs' && p.unit === 'Dozen');
const broccoli = novReport.products.find((p) => p.productName === 'Broccoli');

assert.equal(eggsPiece?.totalQuantity, 270);
assert.equal(eggsPiece?.totalSpentPaisa, 330000); // 1800 + 1500 = 3300 BDT
assert.equal(eggsDozen?.totalQuantity, 2); // Separate unit row!
assert.equal(broccoli, undefined); // Unused product MUST NOT appear!
assert.ok(novReport.products.some((p) => p.productId === 'prod_soybean_oil'));
assert.ok(novReport.products.some((p) => p.productId === 'prod_cardamom'));
assert.ok(novReport.products.some((p) => p.productId === 'prod_cinnamon'));
assert.equal(novReport.products.length, 5);
console.log('✓ 2. Dynamic monthly grocery report, 270 eggs, unit isolation & unused-product exclusion verified');

// 3. Income vs Expense Surplus / Deficit & Direct Fund Surplus Inclusion
const personalTx: PersonalTransaction[] = [
  {
    id: 'pt1',
    ownerId: 'u1',
    type: 'income',
    amountPaisa: 5000000, // 50,000 BDT
    occurredAt: '2026-11-01T10:00:00+06:00',
    monthKey: '2026-11',
    categoryId: 'c_free',
    categoryName: 'Freelancing',
    accountId: 'acc_bank',
    description: 'Client work',
    isReversal: false,
    idempotencyKey: 'p1',
    viewerEmails: [],
    editorEmails: [],
  },
  // Direct Fund Surplus of 200 BDT (Faiyaz 1000 received - 800 spent = 200 retained)
  {
    id: 'df_surplus_f1',
    ownerId: 'u1',
    type: 'income',
    amountPaisa: 20000, // 200 BDT
    occurredAt: '2026-11-08T10:00:00+06:00',
    monthKey: '2026-11',
    categoryId: 'cat_inc_direct_surplus',
    categoryName: 'Direct Fund Surplus',
    accountId: 'acc_cash',
    description: 'Faiyaz fruit surplus',
    linkedDirectFundId: 'f1',
    isReversal: false,
    idempotencyKey: 'surplus_f1',
    viewerEmails: [],
    editorEmails: [],
  },
  {
    id: 'pt2',
    ownerId: 'u1',
    type: 'expense',
    amountPaisa: 6000000, // 60,000 BDT -> creates -9,800 BDT deficit!
    occurredAt: '2026-11-10T10:00:00+06:00',
    monthKey: '2026-11',
    categoryId: 'c_rent',
    categoryName: 'House Rent',
    accountId: 'acc_bank',
    description: 'Rent + travel',
    isReversal: false,
    idempotencyKey: 'p2',
    viewerEmails: [],
    editorEmails: [],
  },
];

const incExp = computeIncomeVsExpenseSummary(personalTx, '2026-11');
assert.equal(incExp.totalIncomePaisa, 5020000);
assert.equal(incExp.totalExpensePaisa, 6000000);
assert.equal(incExp.netBalancePaisa, -980000);
assert.equal(incExp.status, 'deficit');
console.log('✓ 3. Personal Income vs Expense & Direct Fund Surplus recognition verified');

// 4. Custodial Separation & Overall Personal Net Worth Isolation
const accounts: FinancialAccount[] = [
  {
    id: 'acc_cash',
    ownerId: 'u1',
    name: 'Cash',
    accountType: 'cash',
    openingBalancePaisa: 1000000, // 10,000
    currentBalancePaisa: 1000000,
    isActive: true,
    viewerEmails: [],
    editorEmails: [],
  },
  {
    id: 'acc_bank',
    ownerId: 'u1',
    name: 'Bank',
    accountType: 'bank',
    openingBalancePaisa: 10000000, // 100,000
    currentBalancePaisa: 15000000, // 150,000 (includes 50,000 custodial deposit)
    isActive: true,
    viewerEmails: [],
    editorEmails: [],
  },
];

const movements: AccountMovement[] = [
  {
    id: 'm1',
    ownerId: 'u1',
    accountId: 'acc_bank',
    movementType: 'custodial_deposit',
    direction: 'credit',
    amountPaisa: 5000000,
    balanceAfterPaisa: 15000000,
    referenceModule: 'custodial_ledger',
    referenceId: 'ce1',
    occurredAt: '2026-11-08T10:00:00+06:00',
    description: 'Sohag Bhai custodial deposit',
    viewerEmails: [],
  },
];

const custodialEntries: CustodialEntry[] = [
  {
    id: 'ce1',
    ownerId: 'u1',
    entryType: 'deposit',
    amountPaisa: 5000000, // 50,000 BDT Sohag Bhai custodial money
    accountId: 'acc_bank',
    occurredAt: '2026-11-08T10:00:00+06:00',
    idempotencyKey: 'ce1',
    viewerEmails: [],
  },
];

const directFunds: DirectFund[] = [
  {
    id: 'df_active',
    ownerId: 'u1',
    category: 'Samiha',
    purpose: 'School fee',
    amountReceivedPaisa: 500000,
    amountSpentPaisa: 200000,
    refundsPaisa: 0,
    remainingPaisa: 300000, // 3,000 BDT unspent direct fund held
    retainedSurplusPaisa: 0,
    receivingAccountId: 'acc_cash',
    receivedAt: '2026-11-05T10:00:00+06:00',
    status: 'ACTIVE',
    expenses: [],
    viewerEmails: [],
  },
];

const settlements: GrocerySettlement[] = [
  {
    id: 'set_nov',
    ownerId: 'u1',
    monthKey: '2026-11',
    totalGroceryPaisa: novReport.totalSpentPaisa,
    previousUnpaidPaisa: 0,
    paidPaisa: 200000, // 2,000 paid
    remainingDuePaisa: novReport.totalSpentPaisa - 200000,
    status: 'PARTIALLY_PAID',
    payments: [],
    viewerEmails: [],
    editorEmails: [],
  },
];

const contacts: ContactLedger[] = [
  {
    id: 'cl1',
    ownerId: 'u1',
    ledgerType: 'loan_taken',
    personName: 'Bank Loan',
    principalPaisa: 2000000,
    additionalBorrowedPaisa: 0,
    interestPaisa: 100000,
    paidPaisa: 500000,
    remainingPaisa: 1600000,
    startDate: '2026-01-01',
    entries: [],
    viewerEmails: [],
  },
];

const recBank = computeAccountReconciliation(accounts[1], movements);
assert.equal(recBank.isReconciled, true);

const custSum = computeCustodialSummary(custodialEntries);
assert.equal(custSum.totalCustodialPaisa, 5000000);

const dash = computeDashboardSummaries({
  accounts,
  personalTransactions: personalTx,
  groceryPurchases: purchases,
  grocerySettlements: settlements,
  directFunds,
  custodialEntries,
  cashExchanges: [],
  contacts,
  selectedMonthKey: '2026-11',
});

// Total accounts = 10,000 + 150,000 = 160,000 (16,000,000 paisa)
// Less 50,000 custodial + 3,000 active direct fund = 107,000 personal assets (10,700,000 paisa)
assert.equal(dash.totalAccountsBalancePaisa, 16000000);
assert.equal(dash.custodialBalancePaisa, 5000000);
assert.equal(dash.directFundsRemainingPaisa, 300000);
assert.equal(dash.totalPersonalAssetsPaisa, 10700000);
assert.equal(dash.loansOutstandingPaisa, 1600000);
assert.equal(dash.monthGroceryTotalPaisa, novReport.totalSpentPaisa);
assert.equal(dash.monthGroceryDuePaisa, novReport.totalSpentPaisa - 200000);
console.log('✓ 4. Account reconciliation, custodial isolation, net personal assets & settlement due verified');

// 5. RBAC Permission Boundary Verification (Sohag Bhai / Family Viewer)
const sohagPerms = createRolePermissions('family_viewer');
assert.equal(sohagPerms.grocery.view, true);
assert.equal(sohagPerms.reports.download, true);
assert.equal(sohagPerms.personal.view, false);
assert.equal(sohagPerms.custodial.view, false);
assert.equal(sohagPerms.loans.view, false);
assert.equal(sohagPerms.accounts.view, false);
assert.equal(sohagPerms.admin.view, false);
console.log('✓ 5. RBAC isolation (Family Viewer sees grocery/reports only, blocked from personal/custodial/loans) verified');

console.log('\nALL ACCEPTANCE & FINANCIAL INTEGRITY TESTS PASSED!');
