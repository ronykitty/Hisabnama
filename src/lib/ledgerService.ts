import { emitLedgerChanged, requireSupabase } from './supabase.ts';
import {
  computeLineTotalPaisa,
  generateId,
  generateIdempotencyKey,
  getDhakaDateStr,
  getDhakaMonthKey,
  getDhakaNowIso,
} from './money.ts';
import { createRolePermissions } from './permissions.ts';
import {
  DEFAULT_ACCOUNTS,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_GROCERY_PRODUCTS,
  DEFAULT_INCOME_CATEGORIES,
} from './seedData.ts';
import type {
  AccountMovement,
  AccountTransfer,
  AccountType,
  AuditLog,
  CashExchange,
  ContactLedger,
  ContactLedgerEntry,
  ContactLedgerType,
  CustodialEntry,
  CustodialEntryType,
  DirectFund,
  DirectFundExpenseItem,
  FinancialAccount,
  GroceryPaymentSplit,
  GroceryProduct,
  GroceryPurchase,
  GroceryPurchaseItem,
  GrocerySettlement,
  GrocerySettlementPayment,
  MonthlyClosing,
  MonthlyClosingSnapshot,
  PermissionMatrix,
  PersonalTransaction,
  RoleKey,
  SpecialExpense,
  TransactionCategory,
  Trip,
  TripExpense,
  TripExpenseCategory,
  UserProfile,
  WorkspaceMember,
} from '../types/accounting.ts';

export interface ActorContext {
  uid: string;
  email: string;
  ownerId: string;
  viewerEmails?: string[];
  editorEmails?: string[];
}

function throwIfError(error: { message: string; code?: string } | null, context: string): void {
  if (error) {
    if (error.message.includes('relation') && error.message.includes('does not exist')) {
      throw new Error(
        `Supabase ডেটাবেস টেবিল এখনও তৈরি হয়নি (${context})। অনুগ্রহ করে supabase/schema.sql স্ক্রিপ্টটি Supabase SQL Editor-এ রান করুন।`
      );
    }
    throw new Error(`${context}: ${error.message}`);
  }
}

// ---------- ROW MAPPERS (snake_case <-> camelCase) ----------

export function mapUserProfileRow(r: Record<string, unknown>): UserProfile {
  return {
    id: String(r.id),
    uid: String(r.uid),
    email: String(r.email),
    displayName: String(r.display_name ?? ''),
    role: r.role as RoleKey,
    workspaceOwnerUid: String(r.workspace_owner_uid),
    isActive: Boolean(r.is_active),
    permissions: r.permissions as PermissionMatrix,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapWorkspaceMemberRow(r: Record<string, unknown>): WorkspaceMember {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    username: String(r.username),
    email: String(r.email),
    role: r.role as RoleKey,
    isActive: Boolean(r.is_active),
    permissions: r.permissions as PermissionMatrix,
    viewerEmails: [String(r.email)],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapAccountRow(r: Record<string, unknown>): FinancialAccount {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    name: String(r.name),
    accountType: r.account_type as AccountType,
    bankName: r.bank_name ? String(r.bank_name) : undefined,
    accountNumberMasked: r.account_number_masked ? String(r.account_number_masked) : undefined,
    openingBalancePaisa: Number(r.opening_balance_paisa ?? 0),
    currentBalancePaisa: Number(r.current_balance_paisa ?? 0),
    isActive: Boolean(r.is_active),
    viewerEmails: [],
    editorEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapMovementRow(r: Record<string, unknown>): AccountMovement {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    accountId: String(r.account_id),
    movementType: String(r.movement_type),
    direction: r.direction as 'credit' | 'debit',
    amountPaisa: Number(r.amount_paisa ?? 0),
    balanceAfterPaisa: Number(r.balance_after_paisa ?? 0),
    referenceModule: String(r.reference_module),
    referenceId: String(r.reference_id),
    occurredAt: String(r.occurred_at),
    description: String(r.description),
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

export function mapTransferRow(r: Record<string, unknown>): AccountTransfer {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    fromAccountId: String(r.from_account_id),
    toAccountId: String(r.to_account_id),
    amountPaisa: Number(r.amount_paisa ?? 0),
    transferType: r.transfer_type as 'transfer' | 'adjustment',
    occurredAt: String(r.occurred_at),
    notes: r.notes ? String(r.notes) : undefined,
    idempotencyKey: String(r.idempotency_key),
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

export function mapMonthlyClosingRow(r: Record<string, unknown>): MonthlyClosing {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    monthKey: String(r.month_key),
    totalPersonalAssetsPaisa: Number(r.total_personal_assets_paisa ?? 0),
    totalCustodialPaisa: Number(r.total_custodial_paisa ?? 0),
    accountSnapshots: (r.account_snapshots as MonthlyClosingSnapshot[]) ?? [],
    notes: r.notes ? String(r.notes) : undefined,
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

export function mapCategoryRow(r: Record<string, unknown>): TransactionCategory {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    kind: r.kind as 'expense' | 'income',
    name: String(r.name),
    nameBn: String(r.name_bn),
    parentId: r.parent_id ? String(r.parent_id) : undefined,
    isSystem: Boolean(r.is_system),
    isActive: Boolean(r.is_active),
    viewerEmails: [],
    editorEmails: [],
    createdAt: r.created_at,
  };
}

export function mapPersonalTxRow(r: Record<string, unknown>): PersonalTransaction {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    type: r.type as 'income' | 'expense',
    amountPaisa: Number(r.amount_paisa ?? 0),
    occurredAt: String(r.occurred_at),
    monthKey: String(r.month_key),
    categoryId: String(r.category_id),
    categoryName: String(r.category_name),
    subcategoryId: r.subcategory_id ? String(r.subcategory_id) : undefined,
    subcategoryName: r.subcategory_name ? String(r.subcategory_name) : undefined,
    accountId: String(r.account_id),
    description: String(r.description ?? ''),
    sourceOrPayer: r.source_or_payer ? String(r.source_or_payer) : undefined,
    location: r.location ? String(r.location) : undefined,
    beneficiary: r.beneficiary ? String(r.beneficiary) : undefined,
    attachmentName: r.attachment_name ? String(r.attachment_name) : undefined,
    tripId: r.trip_id ? String(r.trip_id) : undefined,
    linkedDirectFundId: r.linked_direct_fund_id ? String(r.linked_direct_fund_id) : undefined,
    isReversal: Boolean(r.is_reversal),
    reversesTransactionId: r.reverses_transaction_id ? String(r.reverses_transaction_id) : undefined,
    idempotencyKey: String(r.idempotency_key),
    viewerEmails: [],
    editorEmails: [],
    createdAt: r.created_at,
  };
}

export function mapTripRow(r: Record<string, unknown>): Trip {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    name: String(r.name),
    destination: String(r.destination),
    country: String(r.country),
    city: String(r.city),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    transportType: String(r.transport_type),
    totalExpensePaisa: Number(r.total_expense_paisa ?? 0),
    notes: r.notes ? String(r.notes) : undefined,
    viewerEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapTripExpenseRow(r: Record<string, unknown>): TripExpense {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    tripId: String(r.trip_id),
    category: r.category as TripExpenseCategory,
    amountPaisa: Number(r.amount_paisa ?? 0),
    accountId: String(r.account_id),
    occurredAt: String(r.occurred_at),
    description: String(r.description),
    linkedPersonalTxId: r.linked_personal_tx_id ? String(r.linked_personal_tx_id) : undefined,
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

export function mapGroceryProductRow(r: Record<string, unknown>): GroceryProduct {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    name: String(r.name),
    nameBn: String(r.name_bn),
    parentCategory: String(r.parent_category),
    defaultUnit: String(r.default_unit),
    defaultUnitPricePaisa:
      r.default_unit_price_paisa !== null && r.default_unit_price_paisa !== undefined
        ? Number(r.default_unit_price_paisa)
        : undefined,
    isActive: Boolean(r.is_active),
    isCustom: Boolean(r.is_custom),
    viewerEmails: [],
    editorEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapGroceryPurchaseRow(r: Record<string, unknown>): GroceryPurchase {
  let rawNotes = r.notes ? String(r.notes) : undefined;
  let splits: GroceryPaymentSplit[] | undefined = Array.isArray(r.payment_splits)
    ? (r.payment_splits as GroceryPaymentSplit[])
    : undefined;

  if (rawNotes && rawNotes.includes('\n__SPLITS__:')) {
    const [cleanNote, encoded] = rawNotes.split('\n__SPLITS__:');
    rawNotes = cleanNote.trim() || undefined;
    if ((!splits || splits.length === 0) && encoded) {
      try {
        const parsed = JSON.parse(encoded);
        if (Array.isArray(parsed)) splits = parsed as GroceryPaymentSplit[];
      } catch {
        // ignore malformed fallback
      }
    }
  }

  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    monthKey: String(r.month_key),
    purchasedAt: String(r.purchased_at),
    vendorName: String(r.vendor_name),
    accountId: String(r.account_id),
    paymentSplits: splits && splits.length > 0 ? splits : undefined,
    notes: rawNotes,
    receiptName: r.receipt_name ? String(r.receipt_name) : undefined,
    totalAmountPaisa: Number(r.total_amount_paisa ?? 0),
    items: (r.items as GroceryPurchaseItem[]) ?? [],
    idempotencyKey: String(r.idempotency_key),
    viewerEmails: [],
    editorEmails: [],
    createdAt: r.created_at,
  };
}

export function mapGrocerySettlementRow(r: Record<string, unknown>): GrocerySettlement {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    monthKey: String(r.month_key),
    totalGroceryPaisa: Number(r.total_grocery_paisa ?? 0),
    previousUnpaidPaisa: Number(r.previous_unpaid_paisa ?? 0),
    paidPaisa: Number(r.paid_paisa ?? 0),
    remainingDuePaisa: Number(r.remaining_due_paisa ?? 0),
    status: r.status as GrocerySettlement['status'],
    payments: (r.payments as GrocerySettlementPayment[]) ?? [],
    viewerEmails: [],
    editorEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapDirectFundRow(r: Record<string, unknown>): DirectFund {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    category: String(r.category),
    purpose: String(r.purpose),
    amountReceivedPaisa: Number(r.amount_received_paisa ?? 0),
    amountSpentPaisa: Number(r.amount_spent_paisa ?? 0),
    refundsPaisa: Number(r.refunds_paisa ?? 0),
    remainingPaisa: Number(r.remaining_paisa ?? 0),
    retainedSurplusPaisa: Number(r.retained_surplus_paisa ?? 0),
    receivingAccountId: String(r.receiving_account_id),
    receivedAt: String(r.received_at),
    status: r.status as DirectFund['status'],
    settledAt: r.settled_at ? String(r.settled_at) : undefined,
    surplusIncomeTxId: r.surplus_income_tx_id ? String(r.surplus_income_tx_id) : undefined,
    expenses: (r.expenses as DirectFundExpenseItem[]) ?? [],
    viewerEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapCustodialEntryRow(r: Record<string, unknown>): CustodialEntry {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    entryType: r.entry_type as CustodialEntryType,
    amountPaisa: Number(r.amount_paisa ?? 0),
    accountId: String(r.account_id),
    recipient: r.recipient ? String(r.recipient) : undefined,
    paymentMethod: r.payment_method ? String(r.payment_method) : undefined,
    reference: r.reference ? String(r.reference) : undefined,
    occurredAt: String(r.occurred_at),
    notes: r.notes ? String(r.notes) : undefined,
    idempotencyKey: String(r.idempotency_key),
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

export function mapCashExchangeRow(r: Record<string, unknown>): CashExchange {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    personName: String(r.person_name),
    sourceAccountId: String(r.source_account_id),
    destinationAccountId: String(r.destination_account_id),
    settlementAccountId: r.settlement_account_id ? String(r.settlement_account_id) : undefined,
    amountPaisa: Number(r.amount_paisa ?? 0),
    occurredAt: String(r.occurred_at),
    status: r.status as 'PENDING' | 'COMPLETED',
    reference: r.reference ? String(r.reference) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    idempotencyKey: String(r.idempotency_key),
    viewerEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapContactLedgerRow(r: Record<string, unknown>): ContactLedger {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    ledgerType: r.ledger_type as ContactLedgerType,
    personName: String(r.person_name),
    principalPaisa: Number(r.principal_paisa ?? 0),
    additionalBorrowedPaisa: Number(r.additional_borrowed_paisa ?? 0),
    interestPaisa: Number(r.interest_paisa ?? 0),
    paidPaisa: Number(r.paid_paisa ?? 0),
    remainingPaisa: Number(r.remaining_paisa ?? 0),
    startDate: String(r.start_date),
    dueDate: r.due_date ? String(r.due_date) : undefined,
    accountId: r.account_id ? String(r.account_id) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    entries: (r.entries as ContactLedgerEntry[]) ?? [],
    viewerEmails: [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapSpecialExpenseRow(r: Record<string, unknown>): SpecialExpense {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    year: Number(r.year),
    category: String(r.category),
    title: String(r.title),
    amountPaisa: Number(r.amount_paisa ?? 0),
    accountId: String(r.account_id),
    occurredAt: String(r.occurred_at),
    isRecurring: Boolean(r.is_recurring),
    notes: r.notes ? String(r.notes) : undefined,
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

export function mapAuditLogRow(r: Record<string, unknown>): AuditLog {
  return {
    id: String(r.id),
    ownerId: String(r.owner_id),
    actorUid: String(r.actor_uid),
    actorEmail: String(r.actor_email),
    action: String(r.action),
    module: String(r.module),
    entityId: String(r.entity_id),
    summary: String(r.summary),
    occurredAt: String(r.occurred_at),
    viewerEmails: [],
    createdAt: r.created_at,
  };
}

// ---------- INTERNAL HELPERS ----------

async function writeAuditLog(
  actor: ActorContext,
  action: string,
  module: string,
  entityId: string,
  summary: string
): Promise<void> {
  const sb = requireSupabase();
  const auditId = generateId('aud');
  const { error } = await sb.from('audit_logs').insert({
    id: auditId,
    owner_id: actor.ownerId,
    actor_uid: actor.uid,
    actor_email: actor.email,
    action,
    module,
    entity_id: entityId,
    summary: summary.slice(0, 390),
    occurred_at: getDhakaNowIso(),
  });
  throwIfError(error, 'audit_logs');
}

async function applyAccountDelta(params: {
  ownerId: string;
  accountId: string;
  deltaPaisa: number;
  movementType: string;
  referenceModule: string;
  referenceId: string;
  occurredAt: string;
  description: string;
}): Promise<{ newBalancePaisa: number; accountName: string }> {
  const sb = requireSupabase();
  const { data: accData, error: accErr } = await sb
    .from('accounts')
    .select('id, name, current_balance_paisa')
    .eq('id', params.accountId)
    .eq('owner_id', params.ownerId)
    .single();

  throwIfError(accErr, 'accounts fetch');
  if (!accData) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');

  const currentBal = Number(accData.current_balance_paisa ?? 0);
  const newBal = currentBal + params.deltaPaisa;

  const { data: updatedAcc, error: updErr } = await sb
    .from('accounts')
    .update({
      current_balance_paisa: newBal,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.accountId)
    .eq('owner_id', params.ownerId)
    .eq('current_balance_paisa', currentBal)
    .select('id')
    .maybeSingle();

  throwIfError(updErr, 'accounts balance update');
  if (!updatedAcc) {
    throw new Error('অ্যাকাউন্ট ব্যালেন্স আপডেটে সাময়িক দ্বন্দ্ব হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
  }

  const movId = generateId('mov');
  const { error: movErr } = await sb.from('account_movements').insert({
    id: movId,
    owner_id: params.ownerId,
    account_id: params.accountId,
    movement_type: params.movementType,
    direction: params.deltaPaisa >= 0 ? 'credit' : 'debit',
    amount_paisa: Math.abs(params.deltaPaisa),
    balance_after_paisa: newBal,
    reference_module: params.referenceModule,
    reference_id: params.referenceId,
    occurred_at: params.occurredAt,
    description: params.description,
  });
  throwIfError(movErr, 'account_movements insert');

  return { newBalancePaisa: newBal, accountName: String(accData.name) };
}

// ---------- BOOTSTRAP & SEEDING ----------

export async function bootstrapUserAndWorkspace(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const sb = requireSupabase();
  const { uid, email, displayName } = params;
  const emailLower = email.trim().toLowerCase();
  const isPrimarySuperAdmin = emailLower === 'calyxordusk@gmail.com';

  const { data: existingRow, error: fetchErr } = await sb
    .from('user_profiles')
    .select('*')
    .eq('id', uid)
    .maybeSingle();

  throwIfError(fetchErr, 'user_profiles fetch');

  // Check if invited via workspace_members
  let invitedMember: WorkspaceMember | null = null;
  if (!isPrimarySuperAdmin && emailLower) {
    const { data: memRows, error: memErr } = await sb
      .from('workspace_members')
      .select('*')
      .ilike('email', emailLower)
      .eq('is_active', true)
      .limit(1);
    throwIfError(memErr, 'workspace_members lookup');
    if (memRows && memRows.length > 0) {
      invitedMember = mapWorkspaceMemberRow(memRows[0]);
    }
  }

  if (existingRow) {
    const existing = mapUserProfileRow(existingRow);
    if (invitedMember) {
      return {
        ...existing,
        role: invitedMember.role,
        workspaceOwnerUid: invitedMember.ownerId,
        isActive: invitedMember.isActive,
        permissions: invitedMember.permissions,
      };
    }
    if (existing.workspaceOwnerUid === uid) {
      await seedDefaultsIfEmpty({ uid, email: emailLower, ownerId: uid });
    }
    return existing;
  }

  const role: RoleKey = invitedMember ? invitedMember.role : 'super_admin';
  const workspaceOwnerUid = invitedMember ? invitedMember.ownerId : uid;
  const permissions = invitedMember ? invitedMember.permissions : createRolePermissions('super_admin');
  const cleanDisplayName = displayName || emailLower.split('@')[0] || 'User';

  const { data: insertedRow, error: insertErr } = await sb
    .from('user_profiles')
    .insert({
      id: uid,
      uid,
      email: emailLower,
      display_name: cleanDisplayName,
      role,
      workspace_owner_uid: workspaceOwnerUid,
      is_active: true,
      permissions,
    })
    .select('*')
    .single();

  throwIfError(insertErr, 'user_profiles insert');

  if (workspaceOwnerUid === uid) {
    await seedDefaultsIfEmpty({ uid, email: emailLower, ownerId: uid });
  }

  return mapUserProfileRow(insertedRow);
}

export async function seedDefaultsIfEmpty(actor: ActorContext): Promise<void> {
  const sb = requireSupabase();
  const prefix = actor.ownerId.slice(0, 8);

  const [accRes, catRes, prodRes] = await Promise.all([
    sb.from('accounts').select('id').eq('owner_id', actor.ownerId),
    sb.from('categories').select('id').eq('owner_id', actor.ownerId),
    sb.from('grocery_products').select('id').eq('owner_id', actor.ownerId),
  ]);

  throwIfError(accRes.error, 'seed accounts check');
  throwIfError(catRes.error, 'seed categories check');
  throwIfError(prodRes.error, 'seed products check');

  if (!accRes.data || accRes.data.length === 0) {
    const accRows = DEFAULT_ACCOUNTS.map((acc) => ({
      id: `${prefix}_${acc.id}`,
      owner_id: actor.ownerId,
      name: acc.name,
      account_type: acc.accountType,
      bank_name: acc.bankName ?? null,
      opening_balance_paisa: 0,
      current_balance_paisa: 0,
      is_active: true,
    }));
    const { error } = await sb.from('accounts').upsert(accRows, { onConflict: 'id' });
    throwIfError(error, 'seed accounts insert');
  }

  // Safely insert any missing system categories (preserves existing user custom/edited rows)
  const existingCatIds = new Set((catRes.data ?? []).map((r) => String(r.id)));
  const missingCatRows: Record<string, unknown>[] = [];
  for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
    const parentId = `${prefix}_${cat.id}`;
    if (!existingCatIds.has(parentId)) {
      missingCatRows.push({
        id: parentId,
        owner_id: actor.ownerId,
        kind: 'expense',
        name: cat.name,
        name_bn: cat.nameBn,
        parent_id: null,
        is_system: true,
        is_active: true,
      });
    }
    if (cat.subcategories) {
      for (const sub of cat.subcategories) {
        const subId = `${prefix}_${sub.id}`;
        if (!existingCatIds.has(subId)) {
          missingCatRows.push({
            id: subId,
            owner_id: actor.ownerId,
            kind: 'expense',
            name: sub.name,
            name_bn: sub.nameBn,
            parent_id: parentId,
            is_system: true,
            is_active: true,
          });
        }
      }
    }
  }
  for (const cat of DEFAULT_INCOME_CATEGORIES) {
    const catId = `${prefix}_${cat.id}`;
    if (!existingCatIds.has(catId)) {
      missingCatRows.push({
        id: catId,
        owner_id: actor.ownerId,
        kind: 'income',
        name: cat.name,
        name_bn: cat.nameBn,
        parent_id: null,
        is_system: true,
        is_active: true,
      });
    }
  }
  if (missingCatRows.length > 0) {
    const { error } = await sb.from('categories').upsert(missingCatRows, { onConflict: 'id' });
    throwIfError(error, 'seed categories insert');
  }

  // Safely insert any missing default grocery/bill/medical/fruit products
  const existingProdIds = new Set((prodRes.data ?? []).map((r) => String(r.id)));
  const missingProdRows = DEFAULT_GROCERY_PRODUCTS.filter(
    (prod) => !existingProdIds.has(`${prefix}_${prod.id}`)
  ).map((prod) => ({
    id: `${prefix}_${prod.id}`,
    owner_id: actor.ownerId,
    name: prod.name,
    name_bn: prod.nameBn,
    parent_category: prod.parentCategory,
    default_unit: prod.defaultUnit,
    default_unit_price_paisa: prod.defaultUnitPricePaisa ?? 0,
    is_active: true,
    is_custom: false,
  }));
  if (missingProdRows.length > 0) {
    const { error } = await sb.from('grocery_products').upsert(missingProdRows, { onConflict: 'id' });
    throwIfError(error, 'seed grocery_products insert');
  }
}

// ---------- ACCOUNTS & TRANSFERS ----------

export async function createFinancialAccount(
  actor: ActorContext,
  input: {
    name: string;
    accountType: AccountType;
    bankName?: string;
    accountNumberMasked?: string;
    openingBalancePaisa: number;
  }
): Promise<string> {
  const sb = requireSupabase();
  const accountId = generateId('acc');

  const { error } = await sb.from('accounts').insert({
    id: accountId,
    owner_id: actor.ownerId,
    name: input.name.trim(),
    account_type: input.accountType,
    bank_name: input.bankName?.trim() || null,
    account_number_masked: input.accountNumberMasked?.trim() || null,
    opening_balance_paisa: input.openingBalancePaisa,
    current_balance_paisa: input.openingBalancePaisa,
    is_active: true,
  });
  throwIfError(error, 'createFinancialAccount');

  await writeAuditLog(actor, 'CREATE_ACCOUNT', 'accounts', accountId, `নতুন অ্যাকাউন্ট তৈরি: ${input.name}`);
  emitLedgerChanged();
  return accountId;
}

export async function updateAccountOpeningBalance(
  actor: ActorContext,
  input: {
    accountId: string;
    openingBalancePaisa: number;
  }
): Promise<void> {
  if (!Number.isFinite(input.openingBalancePaisa) || input.openingBalancePaisa < 0) {
    throw new Error('প্রারম্ভিক ব্যালেন্স শূন্য বা তার বেশি হতে হবে।');
  }
  const sb = requireSupabase();
  const { data: accData, error: fetchErr } = await sb
    .from('accounts')
    .select('id, name, opening_balance_paisa, current_balance_paisa')
    .eq('id', input.accountId)
    .eq('owner_id', actor.ownerId)
    .single();
  throwIfError(fetchErr, 'updateAccountOpeningBalance fetch');
  if (!accData) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');

  const oldOpening = Number(accData.opening_balance_paisa ?? 0);
  const oldCurrent = Number(accData.current_balance_paisa ?? 0);
  const delta = input.openingBalancePaisa - oldOpening;
  const newCurrent = oldCurrent + delta;

  const { error: updErr } = await sb
    .from('accounts')
    .update({
      opening_balance_paisa: input.openingBalancePaisa,
      current_balance_paisa: newCurrent,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.accountId)
    .eq('owner_id', actor.ownerId);
  throwIfError(updErr, 'updateAccountOpeningBalance update');

  await writeAuditLog(
    actor,
    'UPDATE_OPENING_BALANCE',
    'accounts',
    input.accountId,
    `প্রারম্ভিক ব্যালেন্স আপডেট: ${accData.name}`
  );
  emitLedgerChanged();
}

export async function transferBetweenAccounts(
  actor: ActorContext,
  input: {
    fromAccountId: string;
    toAccountId: string;
    amountPaisa: number;
    occurredAt: string;
    notes?: string;
    idempotencyKey?: string;
  }
): Promise<string> {
  if (input.fromAccountId === input.toAccountId) {
    throw new Error('উৎস ও গন্তব্য অ্যাকাউন্ট এক হতে পারবে না।');
  }
  if (input.amountPaisa <= 0) {
    throw new Error('ট্রান্সফার পরিমাণ শূন্যের বেশি হতে হবে।');
  }

  const sb = requireSupabase();
  const transferId = generateId('trf');
  const idempotencyKey = input.idempotencyKey ?? generateIdempotencyKey('transfer');

  const { data: accountsData, error: accErr } = await sb
    .from('accounts')
    .select('id, name')
    .in('id', [input.fromAccountId, input.toAccountId])
    .eq('owner_id', actor.ownerId);
  throwIfError(accErr, 'transfer accounts check');
  const fromAcc = accountsData?.find((a) => a.id === input.fromAccountId);
  const toAcc = accountsData?.find((a) => a.id === input.toAccountId);
  if (!fromAcc || !toAcc) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');

  const { error: trfErr } = await sb.from('account_transfers').insert({
    id: transferId,
    owner_id: actor.ownerId,
    from_account_id: input.fromAccountId,
    to_account_id: input.toAccountId,
    amount_paisa: input.amountPaisa,
    transfer_type: 'transfer',
    occurred_at: input.occurredAt,
    notes: input.notes?.trim() || null,
    idempotency_key: idempotencyKey,
  });
  throwIfError(trfErr, 'account_transfers insert');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.fromAccountId,
    deltaPaisa: -input.amountPaisa,
    movementType: 'internal_transfer_out',
    referenceModule: 'account_transfers',
    referenceId: transferId,
    occurredAt: input.occurredAt,
    description: `ট্রান্সফার → ${toAcc.name}`,
  });

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.toAccountId,
    deltaPaisa: input.amountPaisa,
    movementType: 'internal_transfer_in',
    referenceModule: 'account_transfers',
    referenceId: transferId,
    occurredAt: input.occurredAt,
    description: `ট্রান্সফার ← ${fromAcc.name}`,
  });

  await writeAuditLog(
    actor,
    'ACCOUNT_TRANSFER',
    'accounts',
    transferId,
    `অ্যাকাউন্ট ট্রান্সফার: ${fromAcc.name} → ${toAcc.name}`
  );
  emitLedgerChanged();
  return transferId;
}

export async function adjustAccountBalance(
  actor: ActorContext,
  input: {
    accountId: string;
    direction: 'credit' | 'debit';
    amountPaisa: number;
    occurredAt: string;
    notes: string;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const transferId = generateId('adj');

  const delta = input.direction === 'credit' ? input.amountPaisa : -input.amountPaisa;
  const { accountName } = await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.accountId,
    deltaPaisa: delta,
    movementType: 'balance_adjustment',
    referenceModule: 'account_transfers',
    referenceId: transferId,
    occurredAt: input.occurredAt,
    description: `সমন্বয়: ${input.notes.trim()}`,
  });

  const { error } = await sb.from('account_transfers').insert({
    id: transferId,
    owner_id: actor.ownerId,
    from_account_id: input.accountId,
    to_account_id: input.accountId,
    amount_paisa: input.amountPaisa,
    transfer_type: 'adjustment',
    occurred_at: input.occurredAt,
    notes: input.notes.trim(),
    idempotency_key: generateIdempotencyKey('adj'),
  });
  throwIfError(error, 'adjustAccountBalance insert');

  await writeAuditLog(actor, 'ADJUST_BALANCE', 'accounts', transferId, `ব্যালেন্স সমন্বয়: ${accountName}`);
  emitLedgerChanged();
  return transferId;
}

export async function closeMonthSnapshot(
  actor: ActorContext,
  input: {
    monthKey: string;
    accounts: FinancialAccount[];
    totalPersonalAssetsPaisa: number;
    totalCustodialPaisa: number;
    notes?: string;
  }
): Promise<string> {
  const sb = requireSupabase();
  const closingId = `${actor.ownerId.slice(0, 8)}_${input.monthKey.replace('-', '_')}`;
  const snapshots: MonthlyClosingSnapshot[] = input.accounts.map((a) => ({
    accountId: a.id,
    accountName: a.name,
    balancePaisa: a.currentBalancePaisa,
  }));

  const { error } = await sb.from('monthly_closings').upsert(
    {
      id: closingId,
      owner_id: actor.ownerId,
      month_key: input.monthKey,
      total_personal_assets_paisa: input.totalPersonalAssetsPaisa,
      total_custodial_paisa: input.totalCustodialPaisa,
      account_snapshots: snapshots,
      notes: input.notes?.trim() || null,
    },
    { onConflict: 'id' }
  );
  throwIfError(error, 'closeMonthSnapshot');

  await writeAuditLog(actor, 'MONTH_CLOSING', 'accounts', closingId, `মাস ক্লোজিং: ${input.monthKey}`);
  emitLedgerChanged();
  return closingId;
}

// ---------- PERSONAL CATEGORIES & TRANSACTIONS ----------

export async function createCustomCategory(
  actor: ActorContext,
  input: {
    kind: 'expense' | 'income';
    name: string;
    nameBn: string;
    parentId?: string;
  }
): Promise<string> {
  const sb = requireSupabase();
  const categoryId = generateId('cat');

  const { error } = await sb.from('categories').insert({
    id: categoryId,
    owner_id: actor.ownerId,
    kind: input.kind,
    name: input.name.trim(),
    name_bn: input.nameBn.trim() || input.name.trim(),
    parent_id: input.parentId || null,
    is_system: false,
    is_active: true,
  });
  throwIfError(error, 'createCustomCategory');

  await writeAuditLog(
    actor,
    'CREATE_CATEGORY',
    'personal',
    categoryId,
    `নতুন ${input.kind === 'income' ? 'আয়' : 'ব্যয়'} ক্যাটাগরি: ${input.nameBn}`
  );
  emitLedgerChanged();
  return categoryId;
}

export async function createPersonalTransaction(
  actor: ActorContext,
  input: {
    type: 'income' | 'expense';
    amountPaisa: number;
    occurredAt: string;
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
    idempotencyKey?: string;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const txId = generateId('ptx');
  const monthKey = getDhakaMonthKey(input.occurredAt);
  const idempotencyKey = input.idempotencyKey ?? generateIdempotencyKey('ptx');

  const { error } = await sb.from('personal_transactions').insert({
    id: txId,
    owner_id: actor.ownerId,
    type: input.type,
    amount_paisa: input.amountPaisa,
    occurred_at: input.occurredAt,
    month_key: monthKey,
    category_id: input.categoryId,
    category_name: input.categoryName,
    subcategory_id: input.subcategoryId || null,
    subcategory_name: input.subcategoryName || null,
    account_id: input.accountId,
    description: input.description.trim(),
    source_or_payer: input.sourceOrPayer?.trim() || null,
    location: input.location?.trim() || null,
    beneficiary: input.beneficiary?.trim() || null,
    attachment_name: input.attachmentName?.trim() || null,
    trip_id: input.tripId || null,
    is_reversal: false,
    idempotency_key: idempotencyKey,
  });
  throwIfError(error, 'createPersonalTransaction');

  const delta = input.type === 'income' ? input.amountPaisa : -input.amountPaisa;
  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.accountId,
    deltaPaisa: delta,
    movementType: input.type === 'income' ? 'personal_income' : 'personal_expense',
    referenceModule: 'personal_transactions',
    referenceId: txId,
    occurredAt: input.occurredAt,
    description: `${input.categoryName}: ${input.description || 'ব্যক্তিগত লেনদেন'}`,
  });

  await writeAuditLog(
    actor,
    input.type === 'income' ? 'CREATE_INCOME' : 'CREATE_EXPENSE',
    'personal',
    txId,
    `${input.type === 'income' ? 'ব্যক্তিগত আয়' : 'ব্যক্তিগত খরচ'} (${input.categoryName})`
  );
  emitLedgerChanged();
  return txId;
}

export async function reversePersonalTransaction(
  actor: ActorContext,
  original: PersonalTransaction,
  reason: string
): Promise<string> {
  if (original.isReversal) {
    throw new Error('রিভার্সাল এন্ট্রি পুনরায় রিভার্স করা যাবে না।');
  }
  const sb = requireSupabase();
  const revId = generateId('rev');
  const nowIso = getDhakaNowIso();

  const { error } = await sb.from('personal_transactions').insert({
    id: revId,
    owner_id: actor.ownerId,
    type: original.type,
    amount_paisa: original.amountPaisa,
    occurred_at: nowIso,
    month_key: original.monthKey,
    category_id: original.categoryId,
    category_name: original.categoryName,
    subcategory_id: original.subcategoryId || null,
    subcategory_name: original.subcategoryName || null,
    account_id: original.accountId,
    description: `রিভার্সাল (${original.description}): ${reason}`,
    is_reversal: true,
    reverses_transaction_id: original.id,
    idempotency_key: `rev_${original.id}`,
  });
  throwIfError(error, 'reversePersonalTransaction');

  const delta = original.type === 'income' ? -original.amountPaisa : original.amountPaisa;
  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: original.accountId,
    deltaPaisa: delta,
    movementType: 'personal_reversal',
    referenceModule: 'personal_transactions',
    referenceId: revId,
    occurredAt: nowIso,
    description: `রিভার্সাল: ${original.categoryName}`,
  });

  await writeAuditLog(actor, 'REVERSE_TRANSACTION', 'personal', revId, `লেনদেন রিভার্সাল: ${original.id}`);
  emitLedgerChanged();
  return revId;
}

export async function deletePersonalTransaction(
  actor: ActorContext,
  tx: PersonalTransaction
): Promise<void> {
  if (tx.linkedDirectFundId) {
    throw new Error('ডিরেক্ট ফান্ড থেকে যুক্ত আয় এখান থেকে সরাসরি মোছা যাবে না; সংশ্লিষ্ট ডিরেক্ট ফান্ড থেকে পরিচালনা করুন।');
  }
  const sb = requireSupabase();

  // Check if any reversal references this transaction
  const { data: revRows, error: revCheckErr } = await sb
    .from('personal_transactions')
    .select('id')
    .eq('owner_id', actor.ownerId)
    .eq('reverses_transaction_id', tx.id)
    .limit(1);
  throwIfError(revCheckErr, 'personal tx reversal check');
  if (revRows && revRows.length > 0) {
    throw new Error('এই লেনদেনের বিপরীতে ইতিমধ্যেই একটি রিভার্সাল এন্ট্রি রয়েছে।');
  }

  const { error: delErr } = await sb
    .from('personal_transactions')
    .delete()
    .eq('id', tx.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deletePersonalTransaction');

  // Compensate account balance so opening + movements === current remains exact
  let deltaPaisa = tx.type === 'income' ? -tx.amountPaisa : tx.amountPaisa;
  if (tx.isReversal) deltaPaisa = -deltaPaisa;

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: tx.accountId,
    deltaPaisa,
    movementType: 'entry_deleted_reversal',
    referenceModule: 'personal_transactions',
    referenceId: tx.id,
    occurredAt: getDhakaNowIso(),
    description: `ভুল এন্ট্রি বাতিল (${tx.categoryName})`,
  });

  await writeAuditLog(
    actor,
    'DELETE_PERSONAL_TX',
    'personal',
    tx.id,
    `ভুল ব্যক্তিগত লেনদেন বাতিল: ${tx.categoryName}`
  );
  emitLedgerChanged();
}

// ---------- TRIP MANAGEMENT ----------

export async function createTrip(
  actor: ActorContext,
  input: {
    name: string;
    destination: string;
    country: string;
    city: string;
    startDate: string;
    endDate: string;
    transportType: string;
    notes?: string;
  }
): Promise<string> {
  const sb = requireSupabase();
  const tripId = generateId('trp');

  const { error } = await sb.from('trips').insert({
    id: tripId,
    owner_id: actor.ownerId,
    name: input.name.trim(),
    destination: input.destination.trim(),
    country: input.country.trim(),
    city: input.city.trim(),
    start_date: input.startDate,
    end_date: input.endDate,
    transport_type: input.transportType,
    total_expense_paisa: 0,
    notes: input.notes?.trim() || null,
  });
  throwIfError(error, 'createTrip');

  await writeAuditLog(actor, 'CREATE_TRIP', 'trips', tripId, `নতুন ট্রিপ: ${input.name}`);
  emitLedgerChanged();
  return tripId;
}

export async function addTripExpense(
  actor: ActorContext,
  input: {
    tripId: string;
    category: TripExpenseCategory;
    amountPaisa: number;
    accountId: string;
    occurredAt: string;
    description: string;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('খরচের পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const expId = generateId('texp');
  const ptxId = generateId('ptx');

  const { data: tripData, error: tripErr } = await sb
    .from('trips')
    .select('*')
    .eq('id', input.tripId)
    .eq('owner_id', actor.ownerId)
    .single();
  throwIfError(tripErr, 'trip fetch');
  if (!tripData) throw new Error('ট্রিপ পাওয়া যায়নি।');
  const trip = mapTripRow(tripData);

  const newTripTotal = trip.totalExpensePaisa + input.amountPaisa;
  const { error: updTripErr } = await sb
    .from('trips')
    .update({ total_expense_paisa: newTripTotal, updated_at: new Date().toISOString() })
    .eq('id', input.tripId)
    .eq('owner_id', actor.ownerId);
  throwIfError(updTripErr, 'trip update');

  const prefix = actor.ownerId.slice(0, 8);
  const travelCategoryId =
    trip.country.toLowerCase() === 'bangladesh' || trip.country === 'বাংলাদেশ'
      ? `${prefix}_cat_exp_domestic_travel`
      : `${prefix}_cat_exp_intl_travel`;

  const { error: expErr } = await sb.from('trip_expenses').insert({
    id: expId,
    owner_id: actor.ownerId,
    trip_id: input.tripId,
    category: input.category,
    amount_paisa: input.amountPaisa,
    account_id: input.accountId,
    occurred_at: input.occurredAt,
    description: input.description.trim(),
    linked_personal_tx_id: ptxId,
  });
  throwIfError(expErr, 'trip_expenses insert');

  const { error: ptxErr } = await sb.from('personal_transactions').insert({
    id: ptxId,
    owner_id: actor.ownerId,
    type: 'expense',
    amount_paisa: input.amountPaisa,
    occurred_at: input.occurredAt,
    month_key: getDhakaMonthKey(input.occurredAt),
    category_id: travelCategoryId,
    category_name: `${trip.name} (${input.category})`,
    account_id: input.accountId,
    description: input.description.trim() || `${trip.destination} — ${input.category}`,
    location: `${trip.city}, ${trip.country}`,
    trip_id: input.tripId,
    is_reversal: false,
    idempotency_key: `trip_${expId}`,
  });
  throwIfError(ptxErr, 'trip linked personal_transaction');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.accountId,
    deltaPaisa: -input.amountPaisa,
    movementType: 'trip_expense',
    referenceModule: 'trips',
    referenceId: expId,
    occurredAt: input.occurredAt,
    description: `ভ্রমণ খরচ (${trip.name}): ${input.category}`,
  });

  await writeAuditLog(actor, 'ADD_TRIP_EXPENSE', 'trips', expId, `ট্রিপ খরচ: ${trip.name}`);
  emitLedgerChanged();
  return expId;
}

export async function deleteTripExpense(
  actor: ActorContext,
  expense: TripExpense
): Promise<void> {
  const sb = requireSupabase();

  const { error: delErr } = await sb
    .from('trip_expenses')
    .delete()
    .eq('id', expense.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteTripExpense');

  if (expense.linkedPersonalTxId) {
    await sb
      .from('personal_transactions')
      .delete()
      .eq('id', expense.linkedPersonalTxId)
      .eq('owner_id', actor.ownerId);
  }

  const { data: tripData } = await sb
    .from('trips')
    .select('id, name, total_expense_paisa')
    .eq('id', expense.tripId)
    .eq('owner_id', actor.ownerId)
    .maybeSingle();

  if (tripData) {
    const nextTotal = Math.max(0, Number(tripData.total_expense_paisa ?? 0) - expense.amountPaisa);
    await sb
      .from('trips')
      .update({ total_expense_paisa: nextTotal, updated_at: new Date().toISOString() })
      .eq('id', expense.tripId)
      .eq('owner_id', actor.ownerId);
  }

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: expense.accountId,
    deltaPaisa: expense.amountPaisa,
    movementType: 'trip_expense_deleted',
    referenceModule: 'trips',
    referenceId: expense.id,
    occurredAt: getDhakaNowIso(),
    description: `ভুল ট্রিপ খরচ বাতিল: ${expense.description || expense.category}`,
  });

  await writeAuditLog(actor, 'DELETE_TRIP_EXPENSE', 'trips', expense.id, `ট্রিপ খরচ বাতিল: ${expense.category}`);
  emitLedgerChanged();
}

export async function deleteTrip(actor: ActorContext, trip: Trip): Promise<void> {
  const sb = requireSupabase();
  const { data: expRows, error: expErr } = await sb
    .from('trip_expenses')
    .select('*')
    .eq('trip_id', trip.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(expErr, 'deleteTrip fetch expenses');

  const expenses = (expRows ?? []).map(mapTripExpenseRow);
  for (const ex of expenses) {
    await deleteTripExpense(actor, ex);
  }

  const { error: delTripErr } = await sb
    .from('trips')
    .delete()
    .eq('id', trip.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delTripErr, 'deleteTrip');

  await writeAuditLog(actor, 'DELETE_TRIP', 'trips', trip.id, `ট্রিপ বাতিল: ${trip.name}`);
  emitLedgerChanged();
}

// ---------- HOUSEHOLD GROCERY ACCOUNTING & SETTLEMENT ----------

export async function createGroceryProduct(
  actor: ActorContext,
  input: {
    name: string;
    nameBn: string;
    parentCategory: string;
    defaultUnit: string;
    defaultUnitPricePaisa?: number;
  }
): Promise<string> {
  const sb = requireSupabase();
  const prodId = generateId('prod');

  const { error } = await sb.from('grocery_products').insert({
    id: prodId,
    owner_id: actor.ownerId,
    name: input.name.trim(),
    name_bn: input.nameBn.trim() || input.name.trim(),
    parent_category: input.parentCategory,
    default_unit: input.defaultUnit,
    default_unit_price_paisa: input.defaultUnitPricePaisa ?? 0,
    is_active: true,
    is_custom: true,
  });
  throwIfError(error, 'createGroceryProduct');

  await writeAuditLog(actor, 'CREATE_PRODUCT', 'grocery', prodId, `নতুন বাজার পণ্য: ${input.nameBn}`);
  emitLedgerChanged();
  return prodId;
}

export async function toggleGroceryProductStatus(
  product: GroceryProduct,
  isActive: boolean
): Promise<void> {
  const sb = requireSupabase();
  const { error } = await sb
    .from('grocery_products')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', product.id)
    .eq('owner_id', product.ownerId);
  throwIfError(error, 'toggleGroceryProductStatus');
  emitLedgerChanged();
}

export async function recordGroceryPurchase(
  actor: ActorContext,
  input: {
    purchasedAt: string;
    vendorName: string;
    accountId: string;
    paymentSplits?: GroceryPaymentSplit[];
    notes?: string;
    receiptName?: string;
    items: Omit<GroceryPurchaseItem, 'lineTotalPaisa'>[];
    idempotencyKey?: string;
  }
): Promise<string> {
  if (input.items.length === 0) throw new Error('অন্তত একটি পণ্য যোগ করুন।');
  const computedItems: GroceryPurchaseItem[] = input.items.map((item) => ({
    ...item,
    lineTotalPaisa: computeLineTotalPaisa(item.quantity, item.unitPricePaisa),
  }));
  const totalAmountPaisa = computedItems.reduce((s, i) => s + i.lineTotalPaisa, 0);
  if (totalAmountPaisa <= 0) throw new Error('মোট ক্রয়মূল্য শূন্যের বেশি হতে হবে।');

  const normalizedSplits: GroceryPaymentSplit[] =
    input.paymentSplits && input.paymentSplits.length > 0
      ? input.paymentSplits.filter((sp) => sp.accountId && sp.amountPaisa > 0)
      : [{ accountId: input.accountId, amountPaisa: totalAmountPaisa }];

  const splitSum = normalizedSplits.reduce((s, sp) => s + sp.amountPaisa, 0);
  if (normalizedSplits.length === 0 || splitSum !== totalAmountPaisa) {
    throw new Error('পেমেন্ট বিভাজনের যোগফল অবশ্যই মোট বাজার বিলের সমান হতে হবে।');
  }

  const primaryAccountId = normalizedSplits[0].accountId;
  const sb = requireSupabase();
  const purchaseId = generateId('gp');
  const monthKey = getDhakaMonthKey(input.purchasedAt);
  const settlementId = `${actor.ownerId.slice(0, 8)}_settle_${monthKey.replace('-', '_')}`;
  const cleanNotes = input.notes?.trim() || null;

  const basePayload = {
    id: purchaseId,
    owner_id: actor.ownerId,
    month_key: monthKey,
    purchased_at: input.purchasedAt,
    vendor_name: input.vendorName.trim() || 'স্থানীয় বাজার',
    account_id: primaryAccountId,
    notes: cleanNotes,
    receipt_name: input.receiptName?.trim() || null,
    total_amount_paisa: totalAmountPaisa,
    items: computedItems,
    idempotency_key: input.idempotencyKey ?? generateIdempotencyKey('gp'),
  };

  let { error: purErr } = await sb.from('grocery_purchases').insert({
    ...basePayload,
    payment_splits: normalizedSplits,
  });

  if (purErr && purErr.message.includes('payment_splits')) {
    const fallbackNotes = `${cleanNotes ?? ''}\n__SPLITS__:${JSON.stringify(normalizedSplits)}`;
    const retry = await sb.from('grocery_purchases').insert({
      ...basePayload,
      notes: fallbackNotes,
    });
    purErr = retry.error;
  }
  throwIfError(purErr, 'recordGroceryPurchase insert');

  for (const sp of normalizedSplits) {
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: sp.accountId,
      deltaPaisa: -sp.amountPaisa,
      movementType: 'grocery_purchase',
      referenceModule: 'grocery_purchases',
      referenceId: purchaseId,
      occurredAt: input.purchasedAt,
      description: `মাসিক বাজার (${input.vendorName || 'বাজার'})${sp.methodLabel ? ` · ${sp.methodLabel}` : ''}`,
    });
  }

  // Update or initialize monthly grocery settlement ledger
  const { data: settleRow, error: settleFetchErr } = await sb
    .from('grocery_settlements')
    .select('*')
    .eq('owner_id', actor.ownerId)
    .eq('month_key', monthKey)
    .maybeSingle();
  throwIfError(settleFetchErr, 'settlement fetch');

  if (settleRow) {
    const s = mapGrocerySettlementRow(settleRow);
    const newTotal = s.totalGroceryPaisa + totalAmountPaisa;
    const remaining = Math.max(0, newTotal + s.previousUnpaidPaisa - s.paidPaisa);
    const status = remaining === 0 ? 'PAID' : s.paidPaisa > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
    const { error: updErr } = await sb
      .from('grocery_settlements')
      .update({
        total_grocery_paisa: newTotal,
        remaining_due_paisa: remaining,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', s.id);
    throwIfError(updErr, 'settlement update');
  } else {
    const { error: insErr } = await sb.from('grocery_settlements').insert({
      id: settlementId,
      owner_id: actor.ownerId,
      month_key: monthKey,
      total_grocery_paisa: totalAmountPaisa,
      previous_unpaid_paisa: 0,
      paid_paisa: 0,
      remaining_due_paisa: totalAmountPaisa,
      status: 'UNPAID',
      payments: [],
    });
    throwIfError(insErr, 'settlement insert');
  }

  await writeAuditLog(
    actor,
    'RECORD_GROCERY',
    'grocery',
    purchaseId,
    `বাজার ক্রয় (${monthKey}): ${computedItems.length}টি পণ্য`
  );
  emitLedgerChanged();
  return purchaseId;
}

export async function deleteGroceryPurchase(
  actor: ActorContext,
  purchase: GroceryPurchase
): Promise<void> {
  const sb = requireSupabase();
  const { error: delErr } = await sb
    .from('grocery_purchases')
    .delete()
    .eq('id', purchase.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteGroceryPurchase');

  const splits: GroceryPaymentSplit[] =
    purchase.paymentSplits && purchase.paymentSplits.length > 0
      ? purchase.paymentSplits
      : [{ accountId: purchase.accountId, amountPaisa: purchase.totalAmountPaisa }];

  for (const sp of splits) {
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: sp.accountId,
      deltaPaisa: sp.amountPaisa,
      movementType: 'grocery_purchase_deleted',
      referenceModule: 'grocery_purchases',
      referenceId: purchase.id,
      occurredAt: getDhakaNowIso(),
      description: `ভুল বাজার এন্ট্রি বাতিল (${purchase.vendorName})`,
    });
  }

  const { data: settleRow } = await sb
    .from('grocery_settlements')
    .select('*')
    .eq('owner_id', actor.ownerId)
    .eq('month_key', purchase.monthKey)
    .maybeSingle();

  if (settleRow) {
    const s = mapGrocerySettlementRow(settleRow);
    const newTotal = Math.max(0, s.totalGroceryPaisa - purchase.totalAmountPaisa);
    const remaining = Math.max(0, newTotal + s.previousUnpaidPaisa - s.paidPaisa);
    const status =
      newTotal + s.previousUnpaidPaisa === 0 || remaining === 0
        ? 'PAID'
        : s.paidPaisa > 0
        ? 'PARTIALLY_PAID'
        : 'UNPAID';
    await sb
      .from('grocery_settlements')
      .update({
        total_grocery_paisa: newTotal,
        remaining_due_paisa: remaining,
        status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', s.id);
  }

  await writeAuditLog(
    actor,
    'DELETE_GROCERY',
    'grocery',
    purchase.id,
    `ভুল বাজার এন্ট্রি বাতিল (${purchase.monthKey}): ${purchase.vendorName}`
  );
  emitLedgerChanged();
}

export async function recordGrocerySettlementPayment(
  actor: ActorContext,
  input: {
    monthKey: string;
    totalGroceryPaisaForMonth: number;
    previousUnpaidPaisa?: number;
    amountPaisa: number;
    paidAt: string;
    accountId: string;
    method: string;
    reference: string;
    notes?: string;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পেমেন্টের পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const settlementId = `${actor.ownerId.slice(0, 8)}_settle_${input.monthKey.replace('-', '_')}`;
  const paymentId = generateId('gpay');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.accountId,
    deltaPaisa: input.amountPaisa,
    movementType: 'grocery_settlement_received',
    referenceModule: 'grocery_settlements',
    referenceId: settlementId,
    occurredAt: input.paidAt,
    description: `সোহাগ ভাই বাজার নিষ্পত্তি (${input.monthKey})`,
  });

  const paymentEntry: GrocerySettlementPayment = {
    id: paymentId,
    amountPaisa: input.amountPaisa,
    paidAt: input.paidAt,
    accountId: input.accountId,
    method: input.method,
    reference: input.reference.trim() || 'Sohag Bhai Settlement',
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  };

  const { data: settleRow, error: fetchErr } = await sb
    .from('grocery_settlements')
    .select('*')
    .eq('owner_id', actor.ownerId)
    .eq('month_key', input.monthKey)
    .maybeSingle();
  throwIfError(fetchErr, 'settlement payment fetch');

  if (settleRow) {
    const s = mapGrocerySettlementRow(settleRow);
    const totalGrocery = input.totalGroceryPaisaForMonth;
    const prevUnpaid = input.previousUnpaidPaisa ?? s.previousUnpaidPaisa;
    const newPaid = s.paidPaisa + input.amountPaisa;
    const remaining = Math.max(0, totalGrocery + prevUnpaid - newPaid);
    const status = remaining === 0 ? 'PAID' : newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';

    const { error: updErr } = await sb
      .from('grocery_settlements')
      .update({
        total_grocery_paisa: totalGrocery,
        previous_unpaid_paisa: prevUnpaid,
        paid_paisa: newPaid,
        remaining_due_paisa: remaining,
        status,
        payments: [...s.payments, paymentEntry],
        updated_at: new Date().toISOString(),
      })
      .eq('id', s.id);
    throwIfError(updErr, 'settlement payment update');
  } else {
    const prevUnpaid = input.previousUnpaidPaisa ?? 0;
    const remaining = Math.max(0, input.totalGroceryPaisaForMonth + prevUnpaid - input.amountPaisa);
    const status = remaining === 0 ? 'PAID' : 'PARTIALLY_PAID';
    const { error: insErr } = await sb.from('grocery_settlements').insert({
      id: settlementId,
      owner_id: actor.ownerId,
      month_key: input.monthKey,
      total_grocery_paisa: input.totalGroceryPaisaForMonth,
      previous_unpaid_paisa: prevUnpaid,
      paid_paisa: input.amountPaisa,
      remaining_due_paisa: remaining,
      status,
      payments: [paymentEntry],
    });
    throwIfError(insErr, 'settlement payment insert');
  }

  await writeAuditLog(
    actor,
    'GROCERY_PAYMENT',
    'grocery',
    settlementId,
    `বাজার বিল পরিশোধ প্রাপ্তি (${input.monthKey})`
  );
  emitLedgerChanged();
  return settlementId;
}

export async function deleteGrocerySettlementPayment(
  actor: ActorContext,
  monthKey: string,
  paymentId: string
): Promise<void> {
  const sb = requireSupabase();
  const { data: settleRow, error: fetchErr } = await sb
    .from('grocery_settlements')
    .select('*')
    .eq('owner_id', actor.ownerId)
    .eq('month_key', monthKey)
    .maybeSingle();
  throwIfError(fetchErr, 'deleteGrocerySettlementPayment fetch');
  if (!settleRow) throw new Error('নিষ্পত্তি রেকর্ড পাওয়া যায়নি।');

  const s = mapGrocerySettlementRow(settleRow);
  const target = s.payments.find((p) => p.id === paymentId);
  if (!target) throw new Error('পেমেন্ট এন্ট্রি পাওয়া যায়নি।');

  const nextPayments = s.payments.filter((p) => p.id !== paymentId);
  const nextPaid = Math.max(0, s.paidPaisa - target.amountPaisa);
  const remaining = Math.max(0, s.totalGroceryPaisa + s.previousUnpaidPaisa - nextPaid);
  const status =
    s.totalGroceryPaisa + s.previousUnpaidPaisa > 0 && remaining === 0
      ? 'PAID'
      : nextPaid > 0
      ? 'PARTIALLY_PAID'
      : 'UNPAID';

  const { error: updErr } = await sb
    .from('grocery_settlements')
    .update({
      paid_paisa: nextPaid,
      remaining_due_paisa: remaining,
      status,
      payments: nextPayments,
      updated_at: new Date().toISOString(),
    })
    .eq('id', s.id);
  throwIfError(updErr, 'deleteGrocerySettlementPayment update');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: target.accountId,
    deltaPaisa: -target.amountPaisa,
    movementType: 'grocery_settlement_deleted',
    referenceModule: 'grocery_settlements',
    referenceId: s.id,
    occurredAt: getDhakaNowIso(),
    description: `ভুল নিষ্পত্তি পেমেন্ট বাতিল (${monthKey})`,
  });

  await writeAuditLog(
    actor,
    'DELETE_GROCERY_PAYMENT',
    'grocery',
    s.id,
    `ভুল বাজার পেমেন্ট বাতিল (${monthKey})`
  );
  emitLedgerChanged();
}

// ---------- SOHAG BHAI DIRECT FUNDS & SURPLUS RECOGNITION (REQ A) ----------

export async function createDirectFund(
  actor: ActorContext,
  input: {
    category: string;
    purpose: string;
    amountReceivedPaisa: number;
    receivingAccountId: string;
    receivedAt: string;
  }
): Promise<string> {
  if (input.amountReceivedPaisa <= 0) throw new Error('প্রাপ্ত অর্থ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const fundId = generateId('df');

  const { error } = await sb.from('direct_funds').insert({
    id: fundId,
    owner_id: actor.ownerId,
    category: input.category,
    purpose: input.purpose.trim(),
    amount_received_paisa: input.amountReceivedPaisa,
    amount_spent_paisa: 0,
    refunds_paisa: 0,
    remaining_paisa: input.amountReceivedPaisa,
    retained_surplus_paisa: 0,
    receiving_account_id: input.receivingAccountId,
    received_at: input.receivedAt,
    status: 'ACTIVE',
    expenses: [],
  });
  throwIfError(error, 'createDirectFund');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.receivingAccountId,
    deltaPaisa: input.amountReceivedPaisa,
    movementType: 'direct_fund_receipt',
    referenceModule: 'direct_funds',
    referenceId: fundId,
    occurredAt: input.receivedAt,
    description: `ডিরেক্ট ফান্ড প্রাপ্তি: ${input.purpose}`,
  });

  await writeAuditLog(actor, 'CREATE_DIRECT_FUND', 'direct_funds', fundId, `নতুন ডিরেক্ট ফান্ড: ${input.purpose}`);
  emitLedgerChanged();
  return fundId;
}

export async function addDirectFundExpense(
  actor: ActorContext,
  input: {
    fundId: string;
    amountPaisa: number;
    occurredAt: string;
    accountId: string;
    description: string;
    beneficiary?: string;
  }
): Promise<void> {
  if (input.amountPaisa <= 0) throw new Error('খরচের পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const expId = generateId('dfexp');

  const { data: fundRow, error: fetchErr } = await sb
    .from('direct_funds')
    .select('*')
    .eq('id', input.fundId)
    .eq('owner_id', actor.ownerId)
    .single();
  throwIfError(fetchErr, 'direct_fund fetch');
  if (!fundRow) throw new Error('ফান্ড পাওয়া যায়নি।');

  const fund = mapDirectFundRow(fundRow);
  if (fund.status !== 'ACTIVE') throw new Error('এই ফান্ড ইতিমধ্যেই নিষ্পত্তি হয়েছে।');
  if (input.amountPaisa > fund.remainingPaisa) {
    throw new Error('অবশিষ্ট ফান্ডের চেয়ে বেশি খরচ রেকর্ড করা যাবে না।');
  }

  const newSpent = fund.amountSpentPaisa + input.amountPaisa;
  const newRem = fund.amountReceivedPaisa - newSpent - fund.refundsPaisa;
  const expEntry: DirectFundExpenseItem = {
    id: expId,
    amountPaisa: input.amountPaisa,
    occurredAt: input.occurredAt,
    accountId: input.accountId,
    description: input.description.trim(),
    ...(input.beneficiary?.trim() ? { beneficiary: input.beneficiary.trim() } : {}),
  };

  const { error: updErr } = await sb
    .from('direct_funds')
    .update({
      amount_spent_paisa: newSpent,
      remaining_paisa: newRem,
      expenses: [...fund.expenses, expEntry],
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.fundId)
    .eq('owner_id', actor.ownerId)
    .eq('status', 'ACTIVE');
  throwIfError(updErr, 'direct_fund expense update');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.accountId,
    deltaPaisa: -input.amountPaisa,
    movementType: 'direct_fund_expense',
    referenceModule: 'direct_funds',
    referenceId: input.fundId,
    occurredAt: input.occurredAt,
    description: `ডিরেক্ট ফান্ড খরচ (${fund.purpose}): ${input.description}`,
  });

  await writeAuditLog(
    actor,
    'DIRECT_FUND_EXPENSE',
    'direct_funds',
    input.fundId,
    `ডিরেক্ট ফান্ড খরচ: ${input.description}`
  );
  emitLedgerChanged();
}

export async function settleDirectFundRetainSurplus(
  actor: ActorContext,
  fundId: string
): Promise<string> {
  const sb = requireSupabase();
  const surplusTxId = `df_surplus_${fundId}`;
  const settledAt = getDhakaNowIso();

  const { data: fundRow, error: fetchErr } = await sb
    .from('direct_funds')
    .select('*')
    .eq('id', fundId)
    .eq('owner_id', actor.ownerId)
    .single();
  throwIfError(fetchErr, 'direct_fund surplus fetch');
  if (!fundRow) throw new Error('ডিরেক্ট ফান্ড পাওয়া যায়নি।');
  const fund = mapDirectFundRow(fundRow);

  if (fund.status !== 'ACTIVE') {
    throw new Error('এই ফান্ড ইতিমধ্যেই নিষ্পত্তি হয়েছে।');
  }
  if (fund.surplusIncomeTxId) {
    throw new Error('এই ফান্ডের উদ্বৃত্ত ইতিমধ্যেই ব্যক্তিগত আয়ে যোগ করা হয়েছে।');
  }
  if (fund.remainingPaisa <= 0) {
    throw new Error('কোনো অবশিষ্ট উদ্বৃত্ত অর্থ নেই।');
  }

  const surplusAmount = fund.remainingPaisa;

  const { error: txErr } = await sb.from('personal_transactions').insert({
    id: surplusTxId,
    owner_id: actor.ownerId,
    type: 'income',
    amount_paisa: surplusAmount,
    occurred_at: settledAt,
    month_key: getDhakaMonthKey(settledAt),
    category_id: `${actor.ownerId.slice(0, 8)}_cat_inc_direct_surplus`,
    category_name: 'Direct Fund Surplus',
    account_id: fund.receivingAccountId,
    description: `ডিরেক্ট ফান্ড উদ্বৃত্ত — ${fund.purpose} (${fund.category})`,
    source_or_payer: 'Sohag Bhai (Direct Fund Surplus)',
    linked_direct_fund_id: fundId,
    is_reversal: false,
    idempotency_key: `surplus_${fundId}`,
  });
  throwIfError(txErr, 'direct fund surplus income insert');

  const { error: updErr } = await sb
    .from('direct_funds')
    .update({
      status: 'SETTLED_RETAINED',
      retained_surplus_paisa: surplusAmount,
      remaining_paisa: 0,
      settled_at: settledAt,
      surplus_income_tx_id: surplusTxId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', fundId)
    .eq('owner_id', actor.ownerId)
    .eq('status', 'ACTIVE');
  throwIfError(updErr, 'direct fund surplus settle update');

  await writeAuditLog(
    actor,
    'RETAIN_DIRECT_FUND_SURPLUS',
    'direct_funds',
    fundId,
    `ডিরেক্ট ফান্ড উদ্বৃত্ত ব্যক্তিগত আয়ে রূপান্তর: ${fund.purpose}`
  );
  emitLedgerChanged();
  return surplusTxId;
}

export async function settleDirectFundReturnToSohag(
  actor: ActorContext,
  input: { fundId: string; refundAccountId: string }
): Promise<void> {
  const sb = requireSupabase();
  const settledAt = getDhakaNowIso();

  const { data: fundRow, error: fetchErr } = await sb
    .from('direct_funds')
    .select('*')
    .eq('id', input.fundId)
    .eq('owner_id', actor.ownerId)
    .single();
  throwIfError(fetchErr, 'direct_fund return fetch');
  if (!fundRow) throw new Error('ডিরেক্ট ফান্ড পাওয়া যায়নি।');
  const fund = mapDirectFundRow(fundRow);

  if (fund.status !== 'ACTIVE') {
    throw new Error('এই ফান্ড ইতিমধ্যেই নিষ্পত্তি হয়েছে।');
  }

  const refundAmount = fund.remainingPaisa;
  if (refundAmount > 0) {
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: input.refundAccountId,
      deltaPaisa: -refundAmount,
      movementType: 'direct_fund_refund',
      referenceModule: 'direct_funds',
      referenceId: input.fundId,
      occurredAt: settledAt,
      description: `সোহাগ ভাইকে ফান্ড ফেরত: ${fund.purpose}`,
    });
  }

  const { error: updErr } = await sb
    .from('direct_funds')
    .update({
      status: 'SETTLED_RETURNED',
      refunds_paisa: fund.refundsPaisa + refundAmount,
      remaining_paisa: 0,
      settled_at: settledAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.fundId)
    .eq('owner_id', actor.ownerId)
    .eq('status', 'ACTIVE');
  throwIfError(updErr, 'direct_fund return update');

  await writeAuditLog(actor, 'RETURN_DIRECT_FUND', 'direct_funds', input.fundId, `ফান্ড ফেরত: ${fund.purpose}`);
  emitLedgerChanged();
}

export async function deleteDirectFund(actor: ActorContext, fund: DirectFund): Promise<void> {
  const sb = requireSupabase();

  // Reverse exact account movements recorded for this fund
  const { data: movRows, error: movErr } = await sb
    .from('account_movements')
    .select('account_id, direction, amount_paisa')
    .eq('owner_id', actor.ownerId)
    .eq('reference_module', 'direct_funds')
    .eq('reference_id', fund.id);
  throwIfError(movErr, 'deleteDirectFund movements fetch');

  const netByAcc = new Map<string, number>();
  for (const m of movRows ?? []) {
    const accId = String(m.account_id);
    const amt = Number(m.amount_paisa ?? 0);
    const signed = m.direction === 'credit' ? amt : -amt;
    netByAcc.set(accId, (netByAcc.get(accId) ?? 0) + signed);
  }

  if (fund.surplusIncomeTxId) {
    await sb
      .from('personal_transactions')
      .delete()
      .eq('id', fund.surplusIncomeTxId)
      .eq('owner_id', actor.ownerId);
  }

  const { error: delErr } = await sb
    .from('direct_funds')
    .delete()
    .eq('id', fund.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteDirectFund');

  for (const [accId, netDelta] of netByAcc.entries()) {
    if (netDelta !== 0) {
      await applyAccountDelta({
        ownerId: actor.ownerId,
        accountId: accId,
        deltaPaisa: -netDelta,
        movementType: 'direct_fund_deleted',
        referenceModule: 'direct_funds',
        referenceId: fund.id,
        occurredAt: getDhakaNowIso(),
        description: `ডিরেক্ট ফান্ড বাতিল: ${fund.purpose}`,
      });
    }
  }

  await writeAuditLog(actor, 'DELETE_DIRECT_FUND', 'direct_funds', fund.id, `ডিরেক্ট ফান্ড বাতিল: ${fund.purpose}`);
  emitLedgerChanged();
}

// ---------- SOHAG BHAI CUSTODIAL LEDGER (SECTION 8) ----------

export async function recordCustodialEntry(
  actor: ActorContext,
  input: {
    entryType: CustodialEntryType;
    amountPaisa: number;
    accountId: string;
    recipient?: string;
    paymentMethod?: string;
    reference?: string;
    occurredAt: string;
    notes?: string;
    affectAccountBalance?: boolean;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const entryId = generateId('cust');
  const isCredit = input.entryType === 'opening' || input.entryType === 'deposit';
  const shouldUpdateAccount = input.affectAccountBalance ?? true;

  const { error } = await sb.from('custodial_ledger').insert({
    id: entryId,
    owner_id: actor.ownerId,
    entry_type: input.entryType,
    amount_paisa: input.amountPaisa,
    account_id: input.accountId,
    recipient: input.recipient?.trim() || null,
    payment_method: input.paymentMethod?.trim() || null,
    reference: input.reference?.trim() || null,
    occurred_at: input.occurredAt,
    notes: input.notes?.trim() || null,
    idempotency_key: generateIdempotencyKey('cust'),
  });
  throwIfError(error, 'recordCustodialEntry');

  if (shouldUpdateAccount) {
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: input.accountId,
      deltaPaisa: isCredit ? input.amountPaisa : -input.amountPaisa,
      movementType: `custodial_${input.entryType}`,
      referenceModule: 'custodial_ledger',
      referenceId: entryId,
      occurredAt: input.occurredAt,
      description: `সোহাগ ভাই কাস্টোডিয়াল (${input.entryType})${input.recipient ? ` — ${input.recipient}` : ''}`,
    });
  }

  await writeAuditLog(actor, 'CUSTODIAL_ENTRY', 'custodial', entryId, `কাস্টোডিয়াল এন্ট্রি: ${input.entryType}`);
  emitLedgerChanged();
  return entryId;
}

export async function deleteCustodialEntry(
  actor: ActorContext,
  entry: CustodialEntry
): Promise<void> {
  const sb = requireSupabase();
  const { data: movRows, error: movErr } = await sb
    .from('account_movements')
    .select('account_id, direction, amount_paisa')
    .eq('owner_id', actor.ownerId)
    .eq('reference_module', 'custodial_ledger')
    .eq('reference_id', entry.id);
  throwIfError(movErr, 'deleteCustodialEntry movements fetch');

  const netByAcc = new Map<string, number>();
  for (const m of movRows ?? []) {
    const accId = String(m.account_id);
    const amt = Number(m.amount_paisa ?? 0);
    const signed = m.direction === 'credit' ? amt : -amt;
    netByAcc.set(accId, (netByAcc.get(accId) ?? 0) + signed);
  }

  const { error: delErr } = await sb
    .from('custodial_ledger')
    .delete()
    .eq('id', entry.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteCustodialEntry');

  for (const [accId, netDelta] of netByAcc.entries()) {
    if (netDelta !== 0) {
      await applyAccountDelta({
        ownerId: actor.ownerId,
        accountId: accId,
        deltaPaisa: -netDelta,
        movementType: 'custodial_entry_deleted',
        referenceModule: 'custodial_ledger',
        referenceId: entry.id,
        occurredAt: getDhakaNowIso(),
        description: `ভুল কাস্টোডিয়াল এন্ট্রি বাতিল`,
      });
    }
  }

  await writeAuditLog(actor, 'DELETE_CUSTODIAL_ENTRY', 'custodial', entry.id, `কাস্টোডিয়াল এন্ট্রি বাতিল`);
  emitLedgerChanged();
}

// ---------- BHABHI & SAKINA CASH EXCHANGE (SECTION 9) ----------

export async function recordCashExchange(
  actor: ActorContext,
  input: {
    personName: string;
    sourceAccountId: string;
    destinationAccountId: string;
    settlementAccountId?: string;
    amountPaisa: number;
    occurredAt: string;
    status: 'PENDING' | 'COMPLETED';
    reference?: string;
    notes?: string;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  if (input.sourceAccountId === input.destinationAccountId) {
    throw new Error('উৎস ও গন্তব্য অ্যাকাউন্ট ভিন্ন হতে হবে।');
  }
  const sb = requireSupabase();
  const exId = generateId('cex');

  const { error } = await sb.from('cash_exchanges').insert({
    id: exId,
    owner_id: actor.ownerId,
    person_name: input.personName.trim(),
    source_account_id: input.sourceAccountId,
    destination_account_id: input.destinationAccountId,
    settlement_account_id: input.settlementAccountId || null,
    amount_paisa: input.amountPaisa,
    occurred_at: input.occurredAt,
    status: input.status,
    reference: input.reference?.trim() || null,
    notes: input.notes?.trim() || null,
    idempotency_key: generateIdempotencyKey('cex'),
  });
  throwIfError(error, 'recordCashExchange');

  if (input.status === 'COMPLETED') {
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: input.sourceAccountId,
      deltaPaisa: input.amountPaisa,
      movementType: 'cash_exchange_in',
      referenceModule: 'cash_exchanges',
      referenceId: exId,
      occurredAt: input.occurredAt,
      description: `ক্যাশ এক্সচেঞ্জ (${input.personName}) +উৎস`,
    });
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: input.destinationAccountId,
      deltaPaisa: -input.amountPaisa,
      movementType: 'cash_exchange_out',
      referenceModule: 'cash_exchanges',
      referenceId: exId,
      occurredAt: input.occurredAt,
      description: `ক্যাশ এক্সচেঞ্জ (${input.personName}) -গন্তব্য`,
    });
  }

  await writeAuditLog(actor, 'CASH_EXCHANGE', 'cash_exchange', exId, `ক্যাশ এক্সচেঞ্জ (${input.personName})`);
  emitLedgerChanged();
  return exId;
}

export async function completePendingCashExchange(
  actor: ActorContext,
  exchange: CashExchange
): Promise<void> {
  if (exchange.status === 'COMPLETED') return;
  const sb = requireSupabase();
  const nowIso = getDhakaNowIso();

  const { error } = await sb
    .from('cash_exchanges')
    .update({ status: 'COMPLETED', updated_at: new Date().toISOString() })
    .eq('id', exchange.id)
    .eq('owner_id', actor.ownerId)
    .eq('status', 'PENDING');
  throwIfError(error, 'completePendingCashExchange');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: exchange.sourceAccountId,
    deltaPaisa: exchange.amountPaisa,
    movementType: 'cash_exchange_in',
    referenceModule: 'cash_exchanges',
    referenceId: exchange.id,
    occurredAt: nowIso,
    description: `ক্যাশ এক্সচেঞ্জ সম্পন্ন (${exchange.personName})`,
  });
  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: exchange.destinationAccountId,
    deltaPaisa: -exchange.amountPaisa,
    movementType: 'cash_exchange_out',
    referenceModule: 'cash_exchanges',
    referenceId: exchange.id,
    occurredAt: nowIso,
    description: `ক্যাশ এক্সচেঞ্জ সম্পন্ন (${exchange.personName})`,
  });

  await writeAuditLog(
    actor,
    'COMPLETE_CASH_EXCHANGE',
    'cash_exchange',
    exchange.id,
    `ক্যাশ এক্সচেঞ্জ সম্পন্ন: ${exchange.personName}`
  );
  emitLedgerChanged();
}

export async function deleteCashExchange(
  actor: ActorContext,
  exchange: CashExchange
): Promise<void> {
  const sb = requireSupabase();
  const { error: delErr } = await sb
    .from('cash_exchanges')
    .delete()
    .eq('id', exchange.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteCashExchange');

  if (exchange.status === 'COMPLETED') {
    const nowIso = getDhakaNowIso();
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: exchange.sourceAccountId,
      deltaPaisa: -exchange.amountPaisa,
      movementType: 'cash_exchange_deleted',
      referenceModule: 'cash_exchanges',
      referenceId: exchange.id,
      occurredAt: nowIso,
      description: `ভুল ক্যাশ এক্সচেঞ্জ বাতিল (${exchange.personName})`,
    });
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: exchange.destinationAccountId,
      deltaPaisa: exchange.amountPaisa,
      movementType: 'cash_exchange_deleted',
      referenceModule: 'cash_exchanges',
      referenceId: exchange.id,
      occurredAt: nowIso,
      description: `ভুল ক্যাশ এক্সচেঞ্জ বাতিল (${exchange.personName})`,
    });
  }

  await writeAuditLog(
    actor,
    'DELETE_CASH_EXCHANGE',
    'cash_exchange',
    exchange.id,
    `ক্যাশ এক্সচেঞ্জ বাতিল: ${exchange.personName}`
  );
  emitLedgerChanged();
}

// ---------- RECEIVABLES, PAYABLES & LOANS (SECTION 11) ----------

export async function createContactLedger(
  actor: ActorContext,
  input: {
    ledgerType: ContactLedgerType;
    personName: string;
    principalPaisa: number;
    startDate: string;
    dueDate?: string;
    accountId?: string;
    notes?: string;
    affectAccountBalance?: boolean;
  }
): Promise<string> {
  if (input.principalPaisa <= 0) throw new Error('মূল অর্থ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const ledgerId = generateId('cl');

  const { error } = await sb.from('contacts_ledger').insert({
    id: ledgerId,
    owner_id: actor.ownerId,
    ledger_type: input.ledgerType,
    person_name: input.personName.trim(),
    principal_paisa: input.principalPaisa,
    additional_borrowed_paisa: 0,
    interest_paisa: 0,
    paid_paisa: 0,
    remaining_paisa: input.principalPaisa,
    start_date: input.startDate,
    due_date: input.dueDate || null,
    account_id: input.accountId || null,
    notes: input.notes?.trim() || null,
    entries: [],
  });
  throwIfError(error, 'createContactLedger');

  if (input.affectAccountBalance && input.accountId) {
    const isCredit = input.ledgerType === 'payable' || input.ledgerType === 'loan_taken';
    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: input.accountId,
      deltaPaisa: isCredit ? input.principalPaisa : -input.principalPaisa,
      movementType: `contact_${input.ledgerType}`,
      referenceModule: 'contacts_ledger',
      referenceId: ledgerId,
      occurredAt: input.startDate,
      description: `${input.personName} (${input.ledgerType})`,
    });
  }

  await writeAuditLog(
    actor,
    'CREATE_CONTACT_LEDGER',
    'loans',
    ledgerId,
    `নতুন ${input.ledgerType}: ${input.personName}`
  );
  emitLedgerChanged();
  return ledgerId;
}

export async function addContactLedgerEntry(
  actor: ActorContext,
  input: {
    ledgerId: string;
    entryType: 'repayment' | 'additional_borrowing' | 'interest';
    amountPaisa: number;
    accountId?: string;
    occurredAt: string;
    notes?: string;
  }
): Promise<void> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const entryId = generateId('cle');

  const { data: row, error: fetchErr } = await sb
    .from('contacts_ledger')
    .select('*')
    .eq('id', input.ledgerId)
    .eq('owner_id', actor.ownerId)
    .single();
  throwIfError(fetchErr, 'contact ledger fetch');
  if (!row) throw new Error('খতিয়ান পাওয়া যায়নি।');
  const ledger = mapContactLedgerRow(row);

  let additional = ledger.additionalBorrowedPaisa;
  let interest = ledger.interestPaisa;
  let paid = ledger.paidPaisa;

  if (input.entryType === 'additional_borrowing') additional += input.amountPaisa;
  else if (input.entryType === 'interest') interest += input.amountPaisa;
  else paid += input.amountPaisa;

  const remaining = Math.max(0, ledger.principalPaisa + additional + interest - paid);
  const newEntry: ContactLedgerEntry = {
    id: entryId,
    entryType: input.entryType,
    amountPaisa: input.amountPaisa,
    ...(input.accountId ? { accountId: input.accountId } : {}),
    occurredAt: input.occurredAt,
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  };

  const { error: updErr } = await sb
    .from('contacts_ledger')
    .update({
      additional_borrowed_paisa: additional,
      interest_paisa: interest,
      paid_paisa: paid,
      remaining_paisa: remaining,
      entries: [...ledger.entries, newEntry],
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.ledgerId)
    .eq('owner_id', actor.ownerId);
  throwIfError(updErr, 'contact ledger update');

  if (input.entryType !== 'interest' && input.accountId) {
    const isIncomingToMe =
      ledger.ledgerType === 'receivable' || ledger.ledgerType === 'loan_given'
        ? input.entryType === 'repayment'
        : input.entryType === 'additional_borrowing';

    await applyAccountDelta({
      ownerId: actor.ownerId,
      accountId: input.accountId,
      deltaPaisa: isIncomingToMe ? input.amountPaisa : -input.amountPaisa,
      movementType: `loan_${input.entryType}`,
      referenceModule: 'contacts_ledger',
      referenceId: input.ledgerId,
      occurredAt: input.occurredAt,
      description: `${ledger.personName} (${input.entryType})`,
    });
  }

  await writeAuditLog(
    actor,
    'CONTACT_LEDGER_ENTRY',
    'loans',
    input.ledgerId,
    `${ledger.personName}: ${input.entryType}`
  );
  emitLedgerChanged();
}

export async function deleteContactLedger(
  actor: ActorContext,
  ledger: ContactLedger
): Promise<void> {
  const sb = requireSupabase();
  const { data: movRows, error: movErr } = await sb
    .from('account_movements')
    .select('account_id, direction, amount_paisa')
    .eq('owner_id', actor.ownerId)
    .eq('reference_module', 'contacts_ledger')
    .eq('reference_id', ledger.id);
  throwIfError(movErr, 'deleteContactLedger movements fetch');

  const netByAcc = new Map<string, number>();
  for (const m of movRows ?? []) {
    const accId = String(m.account_id);
    const amt = Number(m.amount_paisa ?? 0);
    const signed = m.direction === 'credit' ? amt : -amt;
    netByAcc.set(accId, (netByAcc.get(accId) ?? 0) + signed);
  }

  const { error: delErr } = await sb
    .from('contacts_ledger')
    .delete()
    .eq('id', ledger.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteContactLedger');

  for (const [accId, netDelta] of netByAcc.entries()) {
    if (netDelta !== 0) {
      await applyAccountDelta({
        ownerId: actor.ownerId,
        accountId: accId,
        deltaPaisa: -netDelta,
        movementType: 'contact_ledger_deleted',
        referenceModule: 'contacts_ledger',
        referenceId: ledger.id,
        occurredAt: getDhakaNowIso(),
        description: `পাওনা/দেনা খতিয়ান বাতিল (${ledger.personName})`,
      });
    }
  }

  await writeAuditLog(actor, 'DELETE_CONTACT_LEDGER', 'loans', ledger.id, `খতিয়ান বাতিল: ${ledger.personName}`);
  emitLedgerChanged();
}

// ---------- SPECIAL EXPENSES (SECTION 12) ----------

export async function recordSpecialExpense(
  actor: ActorContext,
  input: {
    year: number;
    category: string;
    title: string;
    amountPaisa: number;
    accountId: string;
    occurredAt: string;
    isRecurring: boolean;
    notes?: string;
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  const sb = requireSupabase();
  const expId = generateId('spex');

  const { error } = await sb.from('special_expenses').insert({
    id: expId,
    owner_id: actor.ownerId,
    year: input.year,
    category: input.category,
    title: input.title.trim(),
    amount_paisa: input.amountPaisa,
    account_id: input.accountId,
    occurred_at: input.occurredAt,
    is_recurring: input.isRecurring,
    notes: input.notes?.trim() || null,
  });
  throwIfError(error, 'recordSpecialExpense');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: input.accountId,
    deltaPaisa: -input.amountPaisa,
    movementType: 'special_expense',
    referenceModule: 'special_expenses',
    referenceId: expId,
    occurredAt: input.occurredAt,
    description: `বিশেষ খরচ (${input.category}): ${input.title}`,
  });

  await writeAuditLog(actor, 'SPECIAL_EXPENSE', 'special_expenses', expId, `বিশেষ খরচ: ${input.title}`);
  emitLedgerChanged();
  return expId;
}

export async function deleteSpecialExpense(
  actor: ActorContext,
  expense: SpecialExpense
): Promise<void> {
  const sb = requireSupabase();
  const { error: delErr } = await sb
    .from('special_expenses')
    .delete()
    .eq('id', expense.id)
    .eq('owner_id', actor.ownerId);
  throwIfError(delErr, 'deleteSpecialExpense');

  await applyAccountDelta({
    ownerId: actor.ownerId,
    accountId: expense.accountId,
    deltaPaisa: expense.amountPaisa,
    movementType: 'special_expense_deleted',
    referenceModule: 'special_expenses',
    referenceId: expense.id,
    occurredAt: getDhakaNowIso(),
    description: `ভুল বিশেষ খরচ বাতিল: ${expense.title}`,
  });

  await writeAuditLog(
    actor,
    'DELETE_SPECIAL_EXPENSE',
    'special_expenses',
    expense.id,
    `বিশেষ খরচ বাতিল: ${expense.title}`
  );
  emitLedgerChanged();
}

// ---------- SUPER ADMIN USER & PERMISSION MANAGEMENT (SECTION 16) ----------

export async function saveWorkspaceMember(
  actor: ActorContext,
  input: {
    username: string;
    email: string;
    role: RoleKey;
    isActive: boolean;
    permissions: PermissionMatrix;
  }
): Promise<string> {
  const sb = requireSupabase();
  const emailLower = input.email.trim().toLowerCase();
  const memberId = `${actor.ownerId}__${emailLower}`.replace(/[^a-zA-Z0-9_.\-@]/g, '_');

  const { error } = await sb.from('workspace_members').upsert(
    {
      id: memberId,
      owner_id: actor.ownerId,
      username: input.username.trim(),
      email: emailLower,
      role: input.role,
      is_active: input.isActive,
      permissions: input.permissions,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  throwIfError(error, 'saveWorkspaceMember');

  await writeAuditLog(
    actor,
    'SAVE_USER_PERMISSION',
    'admin',
    memberId,
    `ব্যবহারকারীর অনুমতি আপডেট: ${input.username} (${emailLower})`
  );
  emitLedgerChanged();
  return memberId;
}

export async function syncWorkspaceSharingToCollections(_ownerId: string): Promise<void> {
  // Supabase RLS reads directly from workspace_members dynamically; no document fan-out needed.
}

// ---------- REALISTIC TEST DATA SEEDER & BACKUP / RESTORE ----------

export async function loadRealisticSampleData(actor: ActorContext): Promise<void> {
  const sb = requireSupabase();
  const monthKey = getDhakaMonthKey();
  const today = getDhakaDateStr();

  const { data: accRows, error: accErr } = await sb
    .from('accounts')
    .select('*')
    .eq('owner_id', actor.ownerId);
  throwIfError(accErr, 'sample data accounts');
  const accounts = (accRows ?? []).map(mapAccountRow);

  const cashAcc = accounts.find((a) => a.accountType === 'cash') ?? accounts[0];
  const bkashAcc = accounts.find((a) => a.accountType === 'bkash') ?? accounts[0];
  const bankAcc = accounts.find((a) => a.accountType === 'bank') ?? accounts[0];
  if (!cashAcc || !bkashAcc || !bankAcc) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');

  if (bankAcc.currentBalancePaisa === 0) {
    await adjustAccountBalance(actor, {
      accountId: bankAcc.id,
      direction: 'credit',
      amountPaisa: 12000000,
      occurredAt: `${monthKey}-01T09:00:00+06:00`,
      notes: 'প্রারম্ভিক ব্যাংক ব্যালেন্স',
    });
  }
  if (cashAcc.currentBalancePaisa === 0) {
    await adjustAccountBalance(actor, {
      accountId: cashAcc.id,
      direction: 'credit',
      amountPaisa: 2500000,
      occurredAt: `${monthKey}-01T09:05:00+06:00`,
      notes: 'প্রারম্ভিক হাতে নগদ',
    });
  }
  if (bkashAcc.currentBalancePaisa === 0) {
    await adjustAccountBalance(actor, {
      accountId: bkashAcc.id,
      direction: 'credit',
      amountPaisa: 1500000,
      occurredAt: `${monthKey}-01T09:10:00+06:00`,
      notes: 'প্রারম্ভিক বিকাশ ব্যালেন্স',
    });
  }

  const prefix = actor.ownerId.slice(0, 8);

  await createPersonalTransaction(actor, {
    type: 'income',
    amountPaisa: 6500000,
    occurredAt: `${monthKey}-02T11:00:00+06:00`,
    categoryId: `${prefix}_cat_inc_freelancing`,
    categoryName: 'Freelancing',
    accountId: bankAcc.id,
    sourceOrPayer: 'International Client',
    description: 'ওয়েব আর্কিটেকচার কনসালটেন্সি ফি',
  });

  await createPersonalTransaction(actor, {
    type: 'expense',
    amountPaisa: 1850000,
    occurredAt: `${monthKey}-03T18:00:00+06:00`,
    categoryId: `${prefix}_cat_exp_house_rent`,
    categoryName: 'House Rent and Service Charge',
    accountId: bankAcc.id,
    location: 'ঢাকা',
    description: 'মাসিক বাসা ভাড়া ও সার্ভিস চার্জ',
  });

  await createPersonalTransaction(actor, {
    type: 'expense',
    amountPaisa: 125000,
    occurredAt: `${monthKey}-05T17:30:00+06:00`,
    categoryId: `${prefix}_cat_exp_wlc`,
    categoryName: 'World Literature Centre',
    subcategoryName: 'WLC Tea & Snacks',
    accountId: cashAcc.id,
    location: 'বাংলামোটর, ঢাকা',
    description: 'বিশ্বসাহিত্য কেন্দ্রে আড্ডা ও বই পড়া',
  });

  await recordGroceryPurchase(actor, {
    purchasedAt: `${monthKey}-04T10:30:00+06:00`,
    vendorName: 'কারওয়ান বাজার পাইকারি',
    accountId: cashAcc.id,
    notes: 'সাপ্তাহিক ডিম ও তেল বাজার',
    items: [
      {
        productId: `${prefix}_prod_eggs`,
        productName: 'Eggs',
        productNameBn: 'ডিম (ফার্ম)',
        category: 'Eggs',
        quantity: 150,
        unit: 'Piece',
        unitPricePaisa: 1200,
      },
      {
        productId: `${prefix}_prod_soybean_oil`,
        productName: 'Soybean Oil',
        productNameBn: 'সয়াবিন তেল',
        category: 'Oil and Spices',
        quantity: 5,
        unit: 'Liter',
        unitPricePaisa: 17200,
      },
      {
        productId: `${prefix}_prod_cardamom`,
        productName: 'Cardamom',
        productNameBn: 'এলাচ',
        category: 'Oil and Spices',
        quantity: 100,
        unit: 'Gram',
        unitPricePaisa: 420,
      },
    ],
  });

  await recordGroceryPurchase(actor, {
    purchasedAt: `${monthKey}-14T11:15:00+06:00`,
    vendorName: 'স্বপ্ন সুপারশপ',
    accountId: bkashAcc.id,
    notes: 'দ্বিতীয় দফা ডিম ও আলু',
    items: [
      {
        productId: `${prefix}_prod_eggs`,
        productName: 'Eggs',
        productNameBn: 'ডিম (ফার্ম)',
        category: 'Eggs',
        quantity: 120,
        unit: 'Piece',
        unitPricePaisa: 1250,
      },
      {
        productId: `${prefix}_prod_potato`,
        productName: 'Potatoes',
        productNameBn: 'আলু',
        category: 'Vegetables',
        quantity: 6,
        unit: 'KG',
        unitPricePaisa: 5500,
      },
    ],
  });

  const fundId = await createDirectFund(actor, {
    category: 'ফাইয়াজ — ডায়াপার, ফল, ওষুধ ও ডাক্তার',
    purpose: 'ফাইয়াজের ফল বাজেট',
    amountReceivedPaisa: 100000,
    receivingAccountId: cashAcc.id,
    receivedAt: `${monthKey}-06T12:00:00+06:00`,
  });
  await addDirectFundExpense(actor, {
    fundId,
    amountPaisa: 80000,
    occurredAt: `${monthKey}-07T16:00:00+06:00`,
    accountId: cashAcc.id,
    description: 'মাল্টা, আপেল ও কলা ক্রয়',
    beneficiary: 'ফাইয়াজ',
  });
  await settleDirectFundRetainSurplus(actor, fundId);

  await recordCustodialEntry(actor, {
    entryType: 'deposit',
    amountPaisa: 5000000,
    accountId: bankAcc.id,
    paymentMethod: 'Bank Transfer',
    reference: 'SB-CUST-01',
    occurredAt: `${monthKey}-08T14:00:00+06:00`,
    notes: 'সোহাগ ভাইয়ের ব্যক্তিগত আমানত (আমার আয় নয়)',
  });

  await recordCashExchange(actor, {
    personName: 'ভাবি (Bhabhi)',
    sourceAccountId: bkashAcc.id,
    destinationAccountId: cashAcc.id,
    amountPaisa: 500000,
    occurredAt: `${monthKey}-10T15:20:00+06:00`,
    status: 'COMPLETED',
    reference: 'BK981244',
    notes: 'বিকাশে ৳৫,০০০ পাঠিয়ে নগদ নিয়েছেন',
  });

  await createContactLedger(actor, {
    ledgerType: 'receivable',
    personName: 'রাশেদ করিম',
    principalPaisa: 1000000,
    startDate: today,
    accountId: bkashAcc.id,
    notes: 'জরুরি ধার প্রদান',
    affectAccountBalance: true,
  });

  await recordSpecialExpense(actor, {
    year: Number(monthKey.slice(0, 4)),
    category: 'ঈদ খরচ (Eid)',
    title: 'পরিবারের সবার জন্য ঈদ উপহার',
    amountPaisa: 750000,
    accountId: bankAcc.id,
    occurredAt: `${monthKey}-12T19:00:00+06:00`,
    isRecurring: true,
    notes: 'বার্ষিক ঈদ বাজেট',
  });
}

export async function buildWorkspaceBackupJson(ownerId: string): Promise<string> {
  const sb = requireSupabase();
  const tables = [
    'accounts',
    'account_movements',
    'account_transfers',
    'monthly_closings',
    'categories',
    'personal_transactions',
    'trips',
    'trip_expenses',
    'grocery_products',
    'grocery_purchases',
    'grocery_settlements',
    'direct_funds',
    'custodial_ledger',
    'cash_exchanges',
    'contacts_ledger',
    'special_expenses',
  ];

  const payload: Record<string, unknown[]> = {};
  for (const tbl of tables) {
    const { data, error } = await sb.from(tbl).select('*').eq('owner_id', ownerId);
    throwIfError(error, `backup ${tbl}`);
    payload[tbl] = data ?? [];
  }

  return JSON.stringify(
    {
      app: 'HISABNAMA',
      exportedAt: getDhakaNowIso(),
      ownerId,
      collections: payload,
    },
    null,
    2
  );
}

/**
 * Clears all demo / transactional data while preserving accounts (resetting balances to 0),
 * personal categories, and grocery product catalog.
 */
export async function clearWorkspaceTransactionalData(actor: ActorContext): Promise<void> {
  const sb = requireSupabase();
  const deleteOrder = [
    'trip_expenses',
    'trips',
    'personal_transactions',
    'grocery_purchases',
    'grocery_settlements',
    'direct_funds',
    'custodial_ledger',
    'cash_exchanges',
    'contacts_ledger',
    'special_expenses',
    'account_transfers',
    'monthly_closings',
    'account_movements',
  ];

  for (const tbl of deleteOrder) {
    const { error } = await sb.from(tbl).delete().eq('owner_id', actor.ownerId);
    throwIfError(error, `clear ${tbl}`);
  }

  const { error: resetAccErr } = await sb
    .from('accounts')
    .update({
      opening_balance_paisa: 0,
      current_balance_paisa: 0,
      updated_at: new Date().toISOString(),
    })
    .eq('owner_id', actor.ownerId);
  throwIfError(resetAccErr, 'clear reset accounts');

  await writeAuditLog(
    actor,
    'CLEAR_WORKSPACE_DATA',
    'admin',
    actor.ownerId,
    'ডেমো ও সকল লেনদেনের হিসাব ক্লিয়ার করে অ্যাকাউন্ট ব্যালেন্স ৳০ তে রিসেট করা হয়েছে'
  );
  emitLedgerChanged();
}
