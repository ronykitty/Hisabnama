export type RoleKey = 'super_admin' | 'family_viewer' | 'market_viewer' | 'entry_operator' | 'custom';

export type ModuleKey =
  | 'dashboard'
  | 'personal'
  | 'trips'
  | 'grocery'
  | 'direct_funds'
  | 'custodial'
  | 'accounts'
  | 'cash_exchange'
  | 'loans'
  | 'special_expenses'
  | 'reports'
  | 'admin';

export interface PermissionFlags {
  view: boolean;
  add: boolean;
  edit: boolean;
  delete: boolean;
  export: boolean;
  download: boolean;
}

export type PermissionMatrix = Record<ModuleKey, PermissionFlags>;

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: RoleKey;
  workspaceOwnerUid: string;
  isActive: boolean;
  permissions: PermissionMatrix;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceMember {
  id: string;
  ownerId: string;
  username: string;
  email: string;
  role: RoleKey;
  isActive: boolean;
  permissions: PermissionMatrix;
  viewerEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AccountType = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'bank' | 'custom';

export interface FinancialAccount {
  id: string;
  ownerId: string;
  name: string;
  accountType: AccountType;
  bankName?: string;
  accountNumberMasked?: string;
  openingBalancePaisa: number;
  currentBalancePaisa: number;
  isActive: boolean;
  viewerEmails: string[];
  editorEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccountMovement {
  id: string;
  ownerId: string;
  accountId: string;
  movementType: string;
  direction: 'credit' | 'debit';
  amountPaisa: number;
  balanceAfterPaisa: number;
  referenceModule: string;
  referenceId: string;
  occurredAt: string;
  description: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface AccountTransfer {
  id: string;
  ownerId: string;
  fromAccountId: string;
  toAccountId: string;
  amountPaisa: number;
  transferType: 'transfer' | 'adjustment';
  occurredAt: string;
  notes?: string;
  idempotencyKey: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface MonthlyClosingSnapshot {
  accountId: string;
  accountName: string;
  balancePaisa: number;
}

export interface MonthlyClosing {
  id: string;
  ownerId: string;
  monthKey: string;
  totalPersonalAssetsPaisa: number;
  totalCustodialPaisa: number;
  accountSnapshots: MonthlyClosingSnapshot[];
  notes?: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface TransactionCategory {
  id: string;
  ownerId: string;
  kind: 'expense' | 'income';
  name: string;
  nameBn: string;
  parentId?: string;
  isSystem: boolean;
  isActive: boolean;
  viewerEmails: string[];
  editorEmails: string[];
  createdAt?: unknown;
}

export interface PersonalTransaction {
  id: string;
  ownerId: string;
  type: 'income' | 'expense';
  amountPaisa: number;
  occurredAt: string;
  monthKey: string;
  categoryId: string;
  categoryName: string;
  subcategoryId?: string;
  subcategoryName?: string;
  accountId: string;
  description: string;
  sourceOrPayer?: string;
  location?: string;
  beneficiary?: string;
  attachmentName?: string;
  tripId?: string;
  linkedDirectFundId?: string;
  isReversal: boolean;
  reversesTransactionId?: string;
  idempotencyKey: string;
  viewerEmails: string[];
  editorEmails: string[];
  createdAt?: unknown;
}

export type TripExpenseCategory =
  | 'Accommodation'
  | 'Food'
  | 'Tickets'
  | 'Local Transportation'
  | 'Sightseeing'
  | 'Other';

export interface Trip {
  id: string;
  ownerId: string;
  name: string;
  destination: string;
  country: string;
  city: string;
  startDate: string;
  endDate: string;
  transportType: string;
  totalExpensePaisa: number;
  notes?: string;
  viewerEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TripExpense {
  id: string;
  ownerId: string;
  tripId: string;
  category: TripExpenseCategory;
  amountPaisa: number;
  accountId: string;
  occurredAt: string;
  description: string;
  linkedPersonalTxId?: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface GroceryProduct {
  id: string;
  ownerId: string;
  name: string;
  nameBn: string;
  parentCategory: string;
  defaultUnit: string;
  defaultUnitPricePaisa?: number;
  isActive: boolean;
  isCustom: boolean;
  viewerEmails: string[];
  editorEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroceryPurchaseItem {
  productId: string;
  productName: string;
  productNameBn: string;
  category: string;
  quantity: number;
  unit: string;
  unitPricePaisa: number;
  lineTotalPaisa: number;
}

export interface GroceryPaymentSplit {
  accountId: string;
  accountName?: string;
  amountPaisa: number;
  methodLabel?: string;
}

export interface GroceryPurchase {
  id: string;
  ownerId: string;
  monthKey: string;
  purchasedAt: string;
  vendorName: string;
  accountId: string;
  paymentSplits?: GroceryPaymentSplit[];
  notes?: string;
  receiptName?: string;
  totalAmountPaisa: number;
  items: GroceryPurchaseItem[];
  idempotencyKey: string;
  viewerEmails: string[];
  editorEmails: string[];
  createdAt?: unknown;
}

export interface GrocerySettlementPayment {
  id: string;
  amountPaisa: number;
  paidAt: string;
  accountId: string;
  method: string;
  reference: string;
  notes?: string;
}

export type SettlementStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID';

export interface GrocerySettlement {
  id: string;
  ownerId: string;
  monthKey: string;
  totalGroceryPaisa: number;
  previousUnpaidPaisa: number;
  paidPaisa: number;
  remainingDuePaisa: number;
  status: SettlementStatus;
  payments: GrocerySettlementPayment[];
  viewerEmails: string[];
  editorEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DirectFundExpenseItem {
  id: string;
  amountPaisa: number;
  occurredAt: string;
  accountId: string;
  description: string;
  beneficiary?: string;
}

export type DirectFundStatus = 'ACTIVE' | 'SETTLED_RETAINED' | 'SETTLED_RETURNED';

export interface DirectFund {
  id: string;
  ownerId: string;
  category: string;
  purpose: string;
  amountReceivedPaisa: number;
  amountSpentPaisa: number;
  refundsPaisa: number;
  remainingPaisa: number;
  retainedSurplusPaisa: number;
  receivingAccountId: string;
  receivedAt: string;
  status: DirectFundStatus;
  settledAt?: string;
  surplusIncomeTxId?: string;
  expenses: DirectFundExpenseItem[];
  viewerEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CustodialEntryType = 'opening' | 'deposit' | 'withdrawal' | 'transfer' | 'payment_on_behalf';

export interface CustodialEntry {
  id: string;
  ownerId: string;
  entryType: CustodialEntryType;
  amountPaisa: number;
  accountId: string;
  recipient?: string;
  paymentMethod?: string;
  reference?: string;
  occurredAt: string;
  notes?: string;
  idempotencyKey: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface CashExchange {
  id: string;
  ownerId: string;
  personName: string;
  sourceAccountId: string;
  destinationAccountId: string;
  settlementAccountId?: string;
  amountPaisa: number;
  occurredAt: string;
  status: 'PENDING' | 'COMPLETED';
  reference?: string;
  notes?: string;
  idempotencyKey: string;
  viewerEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ContactLedgerType = 'receivable' | 'payable' | 'loan_taken' | 'loan_given';

export interface ContactLedgerEntry {
  id: string;
  entryType: 'repayment' | 'additional_borrowing' | 'interest';
  amountPaisa: number;
  accountId?: string;
  occurredAt: string;
  notes?: string;
}

export interface ContactLedger {
  id: string;
  ownerId: string;
  ledgerType: ContactLedgerType;
  personName: string;
  principalPaisa: number;
  additionalBorrowedPaisa: number;
  interestPaisa: number;
  paidPaisa: number;
  remainingPaisa: number;
  startDate: string;
  dueDate?: string;
  accountId?: string;
  notes?: string;
  entries: ContactLedgerEntry[];
  viewerEmails: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SpecialExpense {
  id: string;
  ownerId: string;
  year: number;
  category: string;
  title: string;
  amountPaisa: number;
  accountId: string;
  occurredAt: string;
  isRecurring: boolean;
  notes?: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  module: string;
  entityId: string;
  summary: string;
  occurredAt: string;
  viewerEmails: string[];
  createdAt?: unknown;
}

export interface MonthlyGroceryProductSummary {
  productId: string;
  productName: string;
  productNameBn: string;
  category: string;
  unit: string;
  totalQuantity: number;
  totalSpentPaisa: number;
  weightedAvgPricePaisa: number;
  purchaseCount: number;
}

export interface MonthlyBillSubgroupSummary {
  key: string;
  labelBn: string;
  totalSpentPaisa: number;
  entryCount: number;
}

export interface MonthlyGroceryGroupedBreakdown {
  kachaBazarTotalPaisa: number;
  fruitsTotalPaisa: number;
  medicalTotalPaisa: number;
  monthlyBillsTotalPaisa: number;
  monthlyBillGroups: MonthlyBillSubgroupSummary[];
}

export interface MonthlyGroceryReport {
  monthKey: string;
  totalSpentPaisa: number;
  purchaseCount: number;
  products: MonthlyGroceryProductSummary[];
  categoryTotals: { category: string; totalSpentPaisa: number }[];
  mostFrequentProducts: MonthlyGroceryProductSummary[];
  mostExpensiveProducts: MonthlyGroceryProductSummary[];
  groupedBreakdown: MonthlyGroceryGroupedBreakdown;
}

export interface DailyGroceryReport {
  dateStr: string;
  totalSpentPaisa: number;
  purchaseCount: number;
  purchases: GroceryPurchase[];
  products: MonthlyGroceryProductSummary[];
}
