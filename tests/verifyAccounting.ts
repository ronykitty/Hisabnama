import assert from 'node:assert/strict';
import {
  bdtToPaisa,
  computeAccountReconciliation,
  computeCustodialSummary,
  computeDailyGroceryReport,
  computeDashboardSummaries,
  computeIncomeVsExpenseSummary,
  computeLineTotalPaisa,
  computeMonthlyGroceryReport,
  computePreviousUnpaidGroceryPaisa,
  formatBDT,
  formatDateTimeBn,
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

// 6. Negative-zero BDT guard & Exact Bengali Date+Time formatting
assert.equal(formatBDT(-0, true), '৳০');
assert.equal(formatBDT(-0, false), '৳0');
assert.equal(
  formatDateTimeBn('2026-11-29T15:20:00+06:00', true),
  '২৯ নভেম্বর, ২০২৬ · দুপুর ৩:২০'
);
assert.equal(formatDateTimeBn('2026-11-29', true), '২৯ নভেম্বর, ২০২৬');
console.log('✓ 6. Negative-zero guard & Dhaka Bengali date-time formatting verified');

// 7. Carry-forward Grocery Due Consistency (when selected month has no settlement row yet)
const octPurchase: GroceryPurchase = {
  id: 'gp_oct',
  ownerId: 'u1',
  monthKey: '2026-10',
  purchasedAt: '2026-10-20T09:15:00+06:00',
  vendorName: 'Karwan Bazar',
  accountId: 'acc_cash',
  totalAmountPaisa: 500000, // 5,000 BDT
  idempotencyKey: 'k_oct',
  viewerEmails: [],
  editorEmails: [],
  items: [],
};
const octSettlement: GrocerySettlement = {
  id: 'set_oct',
  ownerId: 'u1',
  monthKey: '2026-10',
  totalGroceryPaisa: 500000,
  previousUnpaidPaisa: 0,
  paidPaisa: 300000, // 3,000 paid -> 2,000 unpaid carries forward
  remainingDuePaisa: 200000,
  status: 'PARTIALLY_PAID',
  payments: [],
  viewerEmails: [],
  editorEmails: [],
};
const carryForward = computePreviousUnpaidGroceryPaisa(
  [octPurchase, ...purchases],
  [octSettlement],
  '2026-11'
);
assert.equal(carryForward, 200000);
const dashWithCarry = computeDashboardSummaries({
  accounts,
  personalTransactions: personalTx,
  groceryPurchases: [octPurchase, ...purchases],
  grocerySettlements: [octSettlement], // no 2026-11 settlement yet
  directFunds,
  custodialEntries,
  cashExchanges: [],
  contacts,
  selectedMonthKey: '2026-11',
});
assert.equal(dashWithCarry.monthGroceryDuePaisa, novReport.totalSpentPaisa + 200000);
console.log('✓ 7. Grocery carry-forward unpaid balance consistency verified');

// 8. Opening Balance Update Invariant & Custodial Separation
const oldOpening = accounts[1].openingBalancePaisa; // 100,000 BDT
const newOpening = 12500000; // 125,000 BDT (+25,000 BDT)
const delta = newOpening - oldOpening;
const updatedBankAccount: FinancialAccount = {
  ...accounts[1],
  openingBalancePaisa: newOpening,
  currentBalancePaisa: accounts[1].currentBalancePaisa + delta,
};
const recAfterOpeningUpdate = computeAccountReconciliation(updatedBankAccount, movements);
assert.equal(recAfterOpeningUpdate.isReconciled, true);
assert.equal(updatedBankAccount.currentBalancePaisa, 17500000);
console.log('✓ 8. Opening balance delta shift preserves account reconciliation invariant');

// 9. Month-End Grouped Breakdown (Kacha Bazar roll-up + Fruits + Medical + 6 Monthly Bills) & Daily Report
const decPurchases: GroceryPurchase[] = [
  {
    id: 'gp_dec_1',
    ownerId: 'u1',
    monthKey: '2026-12',
    purchasedAt: '2026-12-02T09:00:00+06:00',
    vendorName: 'Karwan Bazar',
    accountId: 'acc_cash',
    totalAmountPaisa: 120000 + 35000 + 45000,
    idempotencyKey: 'dec1',
    viewerEmails: [],
    editorEmails: [],
    items: [
      {
        productId: 'prod_beef',
        productName: 'Beef',
        productNameBn: 'গরুর মাংস',
        category: 'Fish and Meat',
        quantity: 1.5,
        unit: 'KG',
        unitPricePaisa: 80000,
        lineTotalPaisa: 120000,
      },
      {
        productId: 'prod_fruit_apple',
        productName: 'Apple',
        productNameBn: 'আপেল',
        category: 'Fruits',
        quantity: 1,
        unit: 'KG',
        unitPricePaisa: 35000,
        lineTotalPaisa: 35000,
      },
      {
        productId: 'prod_med_medicine',
        productName: 'Medicine & Pharmacy',
        productNameBn: 'ওষুধ ও ফার্মেসি',
        category: 'Medical Expenses',
        quantity: 1,
        unit: 'Pack',
        unitPricePaisa: 45000,
        lineTotalPaisa: 45000,
      },
    ],
  },
  {
    id: 'gp_dec_2',
    ownerId: 'u1',
    monthKey: '2026-12',
    purchasedAt: '2026-12-05T19:00:00+06:00',
    vendorName: 'মাসিক বিল পরিশোধ',
    accountId: 'acc_bank',
    totalAmountPaisa: 108000 + 250000 + 100000 + 150000 + 300000 + 180000,
    idempotencyKey: 'dec2',
    viewerEmails: [],
    editorEmails: [],
    items: [
      {
        productId: 'u1_prod_bill_gas',
        productName: 'Gas Bill',
        productNameBn: 'গ্যাস বিল',
        category: 'Monthly Bills',
        quantity: 1,
        unit: 'Month',
        unitPricePaisa: 108000,
        lineTotalPaisa: 108000,
      },
      {
        productId: 'u1_prod_bill_electricity',
        productName: 'Electricity Bill',
        productNameBn: 'বিদ্যুৎ বিল',
        category: 'Monthly Bills',
        quantity: 1,
        unit: 'Month',
        unitPricePaisa: 250000,
        lineTotalPaisa: 250000,
      },
      {
        productId: 'u1_prod_bill_internet',
        productName: 'Internet Bill',
        productNameBn: 'ইন্টারনেট বিল',
        category: 'Monthly Bills',
        quantity: 1,
        unit: 'Month',
        unitPricePaisa: 100000,
        lineTotalPaisa: 100000,
      },
      {
        productId: 'u1_prod_bill_rahim',
        productName: 'Rahim Bill',
        productNameBn: 'রাহিমের বিল',
        category: 'Monthly Bills',
        quantity: 1,
        unit: 'Month',
        unitPricePaisa: 150000,
        lineTotalPaisa: 150000,
      },
      {
        productId: 'u1_prod_bill_maid',
        productName: 'Maid Bill',
        productNameBn: 'কাজের মহিলার বিল',
        category: 'Monthly Bills',
        quantity: 1,
        unit: 'Month',
        unitPricePaisa: 300000,
        lineTotalPaisa: 300000,
      },
      {
        productId: 'u1_prod_bill_milk',
        productName: 'Milk Bill',
        productNameBn: 'দুধ বিল',
        category: 'Monthly Bills',
        quantity: 1,
        unit: 'Month',
        unitPricePaisa: 180000,
        lineTotalPaisa: 180000,
      },
    ],
  },
];

const decReport = computeMonthlyGroceryReport(decPurchases, '2026-12');
assert.equal(decReport.groupedBreakdown.kachaBazarTotalPaisa, 120000);
assert.equal(decReport.groupedBreakdown.fruitsTotalPaisa, 35000);
assert.equal(decReport.groupedBreakdown.medicalTotalPaisa, 45000);
assert.equal(decReport.groupedBreakdown.monthlyBillsTotalPaisa, 1088000);
assert.equal(decReport.groupedBreakdown.monthlyBillGroups.find((g) => g.key === 'gas')?.totalSpentPaisa, 108000);
assert.equal(decReport.groupedBreakdown.monthlyBillGroups.find((g) => g.key === 'electricity')?.totalSpentPaisa, 250000);
assert.equal(decReport.groupedBreakdown.monthlyBillGroups.find((g) => g.key === 'internet')?.totalSpentPaisa, 100000);
assert.equal(decReport.groupedBreakdown.monthlyBillGroups.find((g) => g.key === 'rahim')?.totalSpentPaisa, 150000);
assert.equal(decReport.groupedBreakdown.monthlyBillGroups.find((g) => g.key === 'maid')?.totalSpentPaisa, 300000);
assert.equal(decReport.groupedBreakdown.monthlyBillGroups.find((g) => g.key === 'milk')?.totalSpentPaisa, 180000);

const decDayReport = computeDailyGroceryReport(decPurchases, '2026-12-02');
assert.equal(decDayReport.purchaseCount, 1);
assert.equal(decDayReport.totalSpentPaisa, 200000);
assert.equal(decDayReport.products.length, 3);
console.log('✓ 9. Month-end grouped breakdown (Kacha Bazar + Fruits + Medical + 6 Monthly Bills) & Daily report verified');

console.log('\nALL ACCEPTANCE & FINANCIAL INTEGRITY TESTS PASSED!');
