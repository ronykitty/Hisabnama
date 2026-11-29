import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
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
  AccountType,
  CashExchange,
  ContactLedger,
  ContactLedgerEntry,
  ContactLedgerType,
  CustodialEntry,
  CustodialEntryType,
  DirectFund,
  DirectFundExpenseItem,
  FinancialAccount,
  GroceryProduct,
  GroceryPurchase,
  GroceryPurchaseItem,
  GrocerySettlement,
  GrocerySettlementPayment,
  MonthlyClosingSnapshot,
  PermissionMatrix,
  PersonalTransaction,
  RoleKey,
  SpecialExpense,
  TransactionCategory,
  Trip,
  TripExpenseCategory,
  UserProfile,
  WorkspaceMember,
} from '../types/accounting.ts';

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export interface ActorContext {
  uid: string;
  email: string;
  ownerId: string;
  viewerEmails?: string[];
  editorEmails?: string[];
}

function buildAuditDoc(
  actor: ActorContext,
  action: string,
  module: string,
  entityId: string,
  summary: string
) {
  return {
    ownerId: actor.ownerId,
    actorUid: actor.uid,
    actorEmail: actor.email,
    action,
    module,
    entityId,
    summary: summary.slice(0, 390),
    occurredAt: getDhakaNowIso(),
    viewerEmails: [],
    createdAt: serverTimestamp(),
  };
}

export async function bootstrapUserAndWorkspace(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const { uid, email, displayName } = params;
  const userRef = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(userRef);
    const isPrimarySuperAdmin = email.toLowerCase() === 'calyxordusk@gmail.com';

    if (isPrimarySuperAdmin) {
      await setDoc(
        doc(db, 'admins', uid),
        { uid, email, grantedAt: serverTimestamp() },
        { merge: true }
      );
    }

    if (existingSnap.exists()) {
      const existing = existingSnap.data() as UserProfile;
      // Check if super admin updated their role in workspace_members
      if (!isPrimarySuperAdmin) {
        const memQ = query(
          collection(db, 'workspace_members'),
          where('viewerEmails', 'array-contains', email)
        );
        const memSnap = await getDocs(memQ);
        if (!memSnap.empty) {
          const member = memSnap.docs[0].data() as WorkspaceMember;
          const synced: UserProfile = {
            ...existing,
            id: uid,
            role: member.role,
            workspaceOwnerUid: member.ownerId,
            isActive: member.isActive,
            permissions: member.permissions,
          };
          return synced;
        }
      }
      return { ...existing, id: uid };
    }

    // Check if invited via workspace_members
    let role: RoleKey = isPrimarySuperAdmin ? 'super_admin' : 'super_admin';
    let workspaceOwnerUid = uid;
    let permissions = createRolePermissions(role);

    if (!isPrimarySuperAdmin) {
      const memQ = query(
        collection(db, 'workspace_members'),
        where('viewerEmails', 'array-contains', email)
      );
      const memSnap = await getDocs(memQ);
      if (!memSnap.empty) {
        const member = memSnap.docs[0].data() as WorkspaceMember;
        role = member.role;
        workspaceOwnerUid = member.ownerId;
        permissions = member.permissions;
      } else {
        // Standalone user gets their own personal Super Admin workspace
        role = 'super_admin';
        workspaceOwnerUid = uid;
        permissions = createRolePermissions('super_admin');
      }
    }

    const profilePayload = {
      uid,
      email,
      displayName: displayName || email.split('@')[0] || 'User',
      role,
      workspaceOwnerUid,
      isActive: true,
      permissions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, profilePayload);

    // Seed defaults ONLY if this user owns their own workspace
    if (workspaceOwnerUid === uid) {
      await seedDefaultsIfEmpty({ uid, email, ownerId: uid });
    }

    return {
      id: uid,
      uid,
      email,
      displayName: profilePayload.displayName,
      role,
      workspaceOwnerUid,
      isActive: true,
      permissions,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function seedDefaultsIfEmpty(actor: ActorContext): Promise<void> {
  try {
    const [accSnap, catSnap, prodSnap] = await Promise.all([
      getDocs(query(collection(db, 'accounts'), where('ownerId', '==', actor.ownerId))),
      getDocs(query(collection(db, 'categories'), where('ownerId', '==', actor.ownerId))),
      getDocs(query(collection(db, 'grocery_products'), where('ownerId', '==', actor.ownerId))),
    ]);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (accSnap.empty) {
      for (const acc of DEFAULT_ACCOUNTS) {
        const docId = `${actor.ownerId.slice(0, 8)}_${acc.id}`;
        batch.set(
          doc(db, 'accounts', docId),
          stripUndefined({
            ownerId: actor.ownerId,
            name: acc.name,
            accountType: acc.accountType,
            bankName: acc.bankName,
            openingBalancePaisa: 0,
            currentBalancePaisa: 0,
            isActive: true,
            viewerEmails: [],
            editorEmails: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        hasWrites = true;
      }
    }

    if (catSnap.empty) {
      for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
        const parentDocId = `${actor.ownerId.slice(0, 8)}_${cat.id}`;
        batch.set(doc(db, 'categories', parentDocId), {
          ownerId: actor.ownerId,
          kind: 'expense',
          name: cat.name,
          nameBn: cat.nameBn,
          isSystem: true,
          isActive: true,
          viewerEmails: [],
          editorEmails: [],
          createdAt: serverTimestamp(),
        });
        if (cat.subcategories) {
          for (const sub of cat.subcategories) {
            const subDocId = `${actor.ownerId.slice(0, 8)}_${sub.id}`;
            batch.set(doc(db, 'categories', subDocId), {
              ownerId: actor.ownerId,
              kind: 'expense',
              name: sub.name,
              nameBn: sub.nameBn,
              parentId: parentDocId,
              isSystem: true,
              isActive: true,
              viewerEmails: [],
              editorEmails: [],
              createdAt: serverTimestamp(),
            });
          }
        }
        hasWrites = true;
      }

      for (const cat of DEFAULT_INCOME_CATEGORIES) {
        const docId = `${actor.ownerId.slice(0, 8)}_${cat.id}`;
        batch.set(doc(db, 'categories', docId), {
          ownerId: actor.ownerId,
          kind: 'income',
          name: cat.name,
          nameBn: cat.nameBn,
          isSystem: true,
          isActive: true,
          viewerEmails: [],
          editorEmails: [],
          createdAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    if (prodSnap.empty) {
      for (const prod of DEFAULT_GROCERY_PRODUCTS) {
        const docId = `${actor.ownerId.slice(0, 8)}_${prod.id}`;
        batch.set(doc(db, 'grocery_products', docId), {
          ownerId: actor.ownerId,
          name: prod.name,
          nameBn: prod.nameBn,
          parentCategory: prod.parentCategory,
          defaultUnit: prod.defaultUnit,
          defaultUnitPricePaisa: prod.defaultUnitPricePaisa,
          isActive: true,
          isCustom: false,
          viewerEmails: [],
          editorEmails: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedDefaultsIfEmpty');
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
  const accountId = generateId('acc');
  const auditId = generateId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'accounts', accountId),
      stripUndefined({
        ownerId: actor.ownerId,
        name: input.name.trim(),
        accountType: input.accountType,
        bankName: input.bankName?.trim() || undefined,
        accountNumberMasked: input.accountNumberMasked?.trim() || undefined,
        openingBalancePaisa: input.openingBalancePaisa,
        currentBalancePaisa: input.openingBalancePaisa,
        isActive: true,
        viewerEmails: actor.viewerEmails ?? [],
        editorEmails: actor.editorEmails ?? [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.set(
      doc(db, 'audit_logs', auditId),
      buildAuditDoc(
        actor,
        'CREATE_ACCOUNT',
        'accounts',
        accountId,
        `নতুন অ্যাকাউন্ট তৈরি: ${input.name}`
      )
    );
    await batch.commit();
    return accountId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${accountId}`);
  }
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

  const transferId = generateId('trf');
  const movOutId = generateId('mov');
  const movInId = generateId('mov');
  const auditId = generateId('aud');
  const idempotencyKey = input.idempotencyKey ?? generateIdempotencyKey('transfer');

  try {
    await runTransaction(db, async (tx) => {
      const fromRef = doc(db, 'accounts', input.fromAccountId);
      const toRef = doc(db, 'accounts', input.toAccountId);
      const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);

      if (!fromSnap.exists() || !toSnap.exists()) {
        throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
      }

      const fromAcc = fromSnap.data() as FinancialAccount;
      const toAcc = toSnap.data() as FinancialAccount;
      const newFromBal = fromAcc.currentBalancePaisa - input.amountPaisa;
      const newToBal = toAcc.currentBalancePaisa + input.amountPaisa;

      tx.update(fromRef, { currentBalancePaisa: newFromBal, updatedAt: serverTimestamp() });
      tx.update(toRef, { currentBalancePaisa: newToBal, updatedAt: serverTimestamp() });

      tx.set(
        doc(db, 'account_transfers', transferId),
        stripUndefined({
          ownerId: actor.ownerId,
          fromAccountId: input.fromAccountId,
          toAccountId: input.toAccountId,
          amountPaisa: input.amountPaisa,
          transferType: 'transfer',
          occurredAt: input.occurredAt,
          notes: input.notes?.trim() || undefined,
          idempotencyKey,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        })
      );

      tx.set(doc(db, 'account_movements', movOutId), {
        ownerId: actor.ownerId,
        accountId: input.fromAccountId,
        movementType: 'internal_transfer_out',
        direction: 'debit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newFromBal,
        referenceModule: 'account_transfers',
        referenceId: transferId,
        occurredAt: input.occurredAt,
        description: `ট্রান্সফার → ${toAcc.name}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'account_movements', movInId), {
        ownerId: actor.ownerId,
        accountId: input.toAccountId,
        movementType: 'internal_transfer_in',
        direction: 'credit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newToBal,
        referenceModule: 'account_transfers',
        referenceId: transferId,
        occurredAt: input.occurredAt,
        description: `ট্রান্সফার ← ${fromAcc.name}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(
          actor,
          'ACCOUNT_TRANSFER',
          'accounts',
          transferId,
          `অ্যাকাউন্ট ট্রান্সফার: ${fromAcc.name} → ${toAcc.name}`
        )
      );
    });

    return transferId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `account_transfers/${transferId}`);
  }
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
  const transferId = generateId('adj');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      const newBal =
        input.direction === 'credit'
          ? acc.currentBalancePaisa + input.amountPaisa
          : acc.currentBalancePaisa - input.amountPaisa;

      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });
      tx.set(doc(db, 'account_transfers', transferId), {
        ownerId: actor.ownerId,
        fromAccountId: input.accountId,
        toAccountId: input.accountId,
        amountPaisa: input.amountPaisa,
        transferType: 'adjustment',
        occurredAt: input.occurredAt,
        notes: input.notes.trim(),
        idempotencyKey: generateIdempotencyKey('adj'),
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: 'balance_adjustment',
        direction: input.direction,
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'account_transfers',
        referenceId: transferId,
        occurredAt: input.occurredAt,
        description: `সমন্বয়: ${input.notes.trim()}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });
      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'ADJUST_BALANCE', 'accounts', transferId, `ব্যালেন্স সমন্বয়: ${acc.name}`)
      );
    });
    return transferId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accounts/${input.accountId}`);
  }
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
  const closingId = `${actor.ownerId.slice(0, 8)}_${input.monthKey.replace('-', '_')}`;
  const auditId = generateId('aud');
  const snapshots: MonthlyClosingSnapshot[] = input.accounts.map((a) => ({
    accountId: a.id,
    accountName: a.name,
    balancePaisa: a.currentBalancePaisa,
  }));
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'monthly_closings', closingId),
      stripUndefined({
        ownerId: actor.ownerId,
        monthKey: input.monthKey,
        totalPersonalAssetsPaisa: input.totalPersonalAssetsPaisa,
        totalCustodialPaisa: input.totalCustodialPaisa,
        accountSnapshots: snapshots,
        notes: input.notes?.trim() || undefined,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      })
    );
    batch.set(
      doc(db, 'audit_logs', auditId),
      buildAuditDoc(actor, 'MONTH_CLOSING', 'accounts', closingId, `মাস ক্লোজিং: ${input.monthKey}`)
    );
    await batch.commit();
    return closingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `monthly_closings/${closingId}`);
  }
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
  const categoryId = generateId('cat');
  const auditId = generateId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'categories', categoryId),
      stripUndefined({
        ownerId: actor.ownerId,
        kind: input.kind,
        name: input.name.trim(),
        nameBn: input.nameBn.trim() || input.name.trim(),
        parentId: input.parentId || undefined,
        isSystem: false,
        isActive: true,
        viewerEmails: actor.viewerEmails ?? [],
        editorEmails: actor.editorEmails ?? [],
        createdAt: serverTimestamp(),
      })
    );
    batch.set(
      doc(db, 'audit_logs', auditId),
      buildAuditDoc(
        actor,
        'CREATE_CATEGORY',
        'personal',
        categoryId,
        `নতুন ${input.kind === 'income' ? 'আয়' : 'ব্যয়'} ক্যাটাগরি: ${input.nameBn}`
      )
    );
    await batch.commit();
    return categoryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${categoryId}`);
  }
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
  const txId = generateId('ptx');
  const movId = generateId('mov');
  const auditId = generateId('aud');
  const monthKey = getDhakaMonthKey(input.occurredAt);
  const idempotencyKey = input.idempotencyKey ?? generateIdempotencyKey('ptx');

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      const delta = input.type === 'income' ? input.amountPaisa : -input.amountPaisa;
      const newBal = acc.currentBalancePaisa + delta;

      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      tx.set(
        doc(db, 'personal_transactions', txId),
        stripUndefined({
          ownerId: actor.ownerId,
          type: input.type,
          amountPaisa: input.amountPaisa,
          occurredAt: input.occurredAt,
          monthKey,
          categoryId: input.categoryId,
          categoryName: input.categoryName,
          subcategoryId: input.subcategoryId || undefined,
          subcategoryName: input.subcategoryName || undefined,
          accountId: input.accountId,
          description: input.description.trim(),
          sourceOrPayer: input.sourceOrPayer?.trim() || undefined,
          location: input.location?.trim() || undefined,
          beneficiary: input.beneficiary?.trim() || undefined,
          attachmentName: input.attachmentName?.trim() || undefined,
          tripId: input.tripId || undefined,
          isReversal: false,
          idempotencyKey,
          viewerEmails: actor.viewerEmails ?? [],
          editorEmails: actor.editorEmails ?? [],
          createdAt: serverTimestamp(),
        })
      );

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: input.type === 'income' ? 'personal_income' : 'personal_expense',
        direction: input.type === 'income' ? 'credit' : 'debit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'personal_transactions',
        referenceId: txId,
        occurredAt: input.occurredAt,
        description: `${input.categoryName}: ${input.description || 'ব্যক্তিগত লেনদেন'}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(
          actor,
          input.type === 'income' ? 'CREATE_INCOME' : 'CREATE_EXPENSE',
          'personal',
          txId,
          `${input.type === 'income' ? 'ব্যক্তিগত আয়' : 'ব্যক্তিগত খরচ'} (${input.categoryName})`
        )
      );
    });
    return txId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `personal_transactions/${txId}`);
  }
}

/**
 * Reverses an existing personal transaction without silently deleting it (Section 18 Rule 6-7).
 */
export async function reversePersonalTransaction(
  actor: ActorContext,
  original: PersonalTransaction,
  reason: string
): Promise<string> {
  if (original.isReversal) {
    throw new Error('রিভার্সাল এন্ট্রি পুনরায় রিভার্স করা যাবে না।');
  }
  const revId = generateId('rev');
  const movId = generateId('mov');
  const auditId = generateId('aud');
  const nowIso = getDhakaNowIso();

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', original.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      // Reversal restores the opposite balance effect
      const delta = original.type === 'income' ? -original.amountPaisa : original.amountPaisa;
      const newBal = acc.currentBalancePaisa + delta;

      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      tx.set(
        doc(db, 'personal_transactions', revId),
        stripUndefined({
          ownerId: actor.ownerId,
          type: original.type,
          amountPaisa: original.amountPaisa,
          occurredAt: nowIso,
          monthKey: original.monthKey,
          categoryId: original.categoryId,
          categoryName: original.categoryName,
          subcategoryId: original.subcategoryId,
          subcategoryName: original.subcategoryName,
          accountId: original.accountId,
          description: `রিভার্সাল (${original.description}): ${reason}`,
          isReversal: true,
          reversesTransactionId: original.id,
          idempotencyKey: `rev_${original.id}`,
          viewerEmails: actor.viewerEmails ?? [],
          editorEmails: actor.editorEmails ?? [],
          createdAt: serverTimestamp(),
        })
      );

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: original.accountId,
        movementType: 'personal_reversal',
        direction: delta >= 0 ? 'credit' : 'debit',
        amountPaisa: original.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'personal_transactions',
        referenceId: revId,
        occurredAt: nowIso,
        description: `রিভার্সাল: ${original.categoryName}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'REVERSE_TRANSACTION', 'personal', revId, `লেনদেন রিভার্সাল: ${original.id}`)
      );
    });
    return revId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `personal_transactions/${revId}`);
  }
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
  const tripId = generateId('trp');
  const auditId = generateId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'trips', tripId),
      stripUndefined({
        ownerId: actor.ownerId,
        name: input.name.trim(),
        destination: input.destination.trim(),
        country: input.country.trim(),
        city: input.city.trim(),
        startDate: input.startDate,
        endDate: input.endDate,
        transportType: input.transportType,
        totalExpensePaisa: 0,
        notes: input.notes?.trim() || undefined,
        viewerEmails: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.set(
      doc(db, 'audit_logs', auditId),
      buildAuditDoc(actor, 'CREATE_TRIP', 'trips', tripId, `নতুন ট্রিপ: ${input.name}`)
    );
    await batch.commit();
    return tripId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `trips/${tripId}`);
  }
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
  const expId = generateId('texp');
  const ptxId = generateId('ptx');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const tripRef = doc(db, 'trips', input.tripId);
      const accRef = doc(db, 'accounts', input.accountId);
      const [tripSnap, accSnap] = await Promise.all([tx.get(tripRef), tx.get(accRef)]);
      if (!tripSnap.exists() || !accSnap.exists()) throw new Error('ট্রিপ বা অ্যাকাউন্ট পাওয়া যায়নি।');
      const trip = tripSnap.data() as Trip;
      const acc = accSnap.data() as FinancialAccount;

      const newTripTotal = trip.totalExpensePaisa + input.amountPaisa;
      const newBal = acc.currentBalancePaisa - input.amountPaisa;

      tx.update(tripRef, { totalExpensePaisa: newTripTotal, updatedAt: serverTimestamp() });
      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      const travelCategoryId =
        trip.country.toLowerCase() === 'bangladesh' || trip.country === 'বাংলাদেশ'
          ? 'cat_exp_domestic_travel'
          : 'cat_exp_intl_travel';

      tx.set(doc(db, 'trip_expenses', expId), {
        ownerId: actor.ownerId,
        tripId: input.tripId,
        category: input.category,
        amountPaisa: input.amountPaisa,
        accountId: input.accountId,
        occurredAt: input.occurredAt,
        description: input.description.trim(),
        linkedPersonalTxId: ptxId,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'personal_transactions', ptxId), {
        ownerId: actor.ownerId,
        type: 'expense',
        amountPaisa: input.amountPaisa,
        occurredAt: input.occurredAt,
        monthKey: getDhakaMonthKey(input.occurredAt),
        categoryId: travelCategoryId,
        categoryName: `${trip.name} (${input.category})`,
        accountId: input.accountId,
        description: input.description.trim() || `${trip.destination} — ${input.category}`,
        location: `${trip.city}, ${trip.country}`,
        tripId: input.tripId,
        isReversal: false,
        idempotencyKey: `trip_${expId}`,
        viewerEmails: [],
        editorEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: 'trip_expense',
        direction: 'debit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'trips',
        referenceId: expId,
        occurredAt: input.occurredAt,
        description: `ভ্রমণ খরচ (${trip.name}): ${input.category}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'ADD_TRIP_EXPENSE', 'trips', expId, `ট্রিপ খরচ: ${trip.name}`)
      );
    });
    return expId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trip_expenses/${expId}`);
  }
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
  const prodId = generateId('prod');
  const auditId = generateId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'grocery_products', prodId),
      stripUndefined({
        ownerId: actor.ownerId,
        name: input.name.trim(),
        nameBn: input.nameBn.trim() || input.name.trim(),
        parentCategory: input.parentCategory,
        defaultUnit: input.defaultUnit,
        defaultUnitPricePaisa: input.defaultUnitPricePaisa ?? 0,
        isActive: true,
        isCustom: true,
        viewerEmails: actor.viewerEmails ?? [],
        editorEmails: actor.editorEmails ?? [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    batch.set(
      doc(db, 'audit_logs', auditId),
      buildAuditDoc(actor, 'CREATE_PRODUCT', 'grocery', prodId, `নতুন বাজার পণ্য: ${input.nameBn}`)
    );
    await batch.commit();
    return prodId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `grocery_products/${prodId}`);
  }
}

export async function toggleGroceryProductStatus(
  product: GroceryProduct,
  isActive: boolean
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'grocery_products', product.id),
      { isActive, updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `grocery_products/${product.id}`);
  }
}

export async function recordGroceryPurchase(
  actor: ActorContext,
  input: {
    purchasedAt: string;
    vendorName: string;
    accountId: string;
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

  const purchaseId = generateId('gp');
  const movId = generateId('mov');
  const auditId = generateId('aud');
  const monthKey = getDhakaMonthKey(input.purchasedAt);
  const settlementId = `${actor.ownerId.slice(0, 8)}_settle_${monthKey.replace('-', '_')}`;

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.accountId);
      const settleRef = doc(db, 'grocery_settlements', settlementId);
      const [accSnap, settleSnap] = await Promise.all([tx.get(accRef), tx.get(settleRef)]);
      if (!accSnap.exists()) throw new Error('পেমেন্ট অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      const newBal = acc.currentBalancePaisa - totalAmountPaisa;

      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      tx.set(
        doc(db, 'grocery_purchases', purchaseId),
        stripUndefined({
          ownerId: actor.ownerId,
          monthKey,
          purchasedAt: input.purchasedAt,
          vendorName: input.vendorName.trim() || 'স্থানীয় বাজার',
          accountId: input.accountId,
          notes: input.notes?.trim() || undefined,
          receiptName: input.receiptName?.trim() || undefined,
          totalAmountPaisa,
          items: computedItems,
          idempotencyKey: input.idempotencyKey ?? generateIdempotencyKey('gp'),
          viewerEmails: actor.viewerEmails ?? [],
          editorEmails: actor.editorEmails ?? [],
          createdAt: serverTimestamp(),
        })
      );

      // Update or initialize monthly grocery settlement ledger
      if (settleSnap.exists()) {
        const s = settleSnap.data() as GrocerySettlement;
        const newTotal = s.totalGroceryPaisa + totalAmountPaisa;
        const remaining = Math.max(0, newTotal + s.previousUnpaidPaisa - s.paidPaisa);
        const status =
          remaining === 0 ? 'PAID' : s.paidPaisa > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
        tx.update(settleRef, {
          totalGroceryPaisa: newTotal,
          remainingDuePaisa: remaining,
          status,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(settleRef, {
          ownerId: actor.ownerId,
          monthKey,
          totalGroceryPaisa: totalAmountPaisa,
          previousUnpaidPaisa: 0,
          paidPaisa: 0,
          remainingDuePaisa: totalAmountPaisa,
          status: 'UNPAID',
          payments: [],
          viewerEmails: actor.viewerEmails ?? [],
          editorEmails: actor.editorEmails ?? [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: 'grocery_purchase',
        direction: 'debit',
        amountPaisa: totalAmountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'grocery_purchases',
        referenceId: purchaseId,
        occurredAt: input.purchasedAt,
        description: `মাসিক বাজার (${input.vendorName || 'বাজার'})`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(
          actor,
          'RECORD_GROCERY',
          'grocery',
          purchaseId,
          `বাজার ক্রয় (${monthKey}): ${computedItems.length}টি পণ্য`
        )
      );
    });
    return purchaseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `grocery_purchases/${purchaseId}`);
  }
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
  const settlementId = `${actor.ownerId.slice(0, 8)}_settle_${input.monthKey.replace('-', '_')}`;
  const paymentId = generateId('gpay');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.accountId);
      const settleRef = doc(db, 'grocery_settlements', settlementId);
      const [accSnap, settleSnap] = await Promise.all([tx.get(accRef), tx.get(settleRef)]);
      if (!accSnap.exists()) throw new Error('গ্রহণকারী অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      const newBal = acc.currentBalancePaisa + input.amountPaisa;
      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      const paymentEntry: GrocerySettlementPayment = stripUndefined({
        id: paymentId,
        amountPaisa: input.amountPaisa,
        paidAt: input.paidAt,
        accountId: input.accountId,
        method: input.method,
        reference: input.reference.trim() || 'Sohag Bhai Settlement',
        notes: input.notes?.trim() || undefined,
      });

      if (settleSnap.exists()) {
        const s = settleSnap.data() as GrocerySettlement;
        const totalGrocery = Math.max(s.totalGroceryPaisa, input.totalGroceryPaisaForMonth);
        const prevUnpaid = input.previousUnpaidPaisa ?? s.previousUnpaidPaisa;
        const newPaid = s.paidPaisa + input.amountPaisa;
        const remaining = Math.max(0, totalGrocery + prevUnpaid - newPaid);
        const status = remaining === 0 ? 'PAID' : newPaid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
        tx.update(settleRef, {
          totalGroceryPaisa: totalGrocery,
          previousUnpaidPaisa: prevUnpaid,
          paidPaisa: newPaid,
          remainingDuePaisa: remaining,
          status,
          payments: [...s.payments, paymentEntry],
          updatedAt: serverTimestamp(),
        });
      } else {
        const prevUnpaid = input.previousUnpaidPaisa ?? 0;
        const remaining = Math.max(
          0,
          input.totalGroceryPaisaForMonth + prevUnpaid - input.amountPaisa
        );
        const status = remaining === 0 ? 'PAID' : 'PARTIALLY_PAID';
        tx.set(settleRef, {
          ownerId: actor.ownerId,
          monthKey: input.monthKey,
          totalGroceryPaisa: input.totalGroceryPaisaForMonth,
          previousUnpaidPaisa: prevUnpaid,
          paidPaisa: input.amountPaisa,
          remainingDuePaisa: remaining,
          status,
          payments: [paymentEntry],
          viewerEmails: actor.viewerEmails ?? [],
          editorEmails: actor.editorEmails ?? [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Note: Receiving grocery settlement NEVER creates personal income or alters Direct Funds
      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: 'grocery_settlement_received',
        direction: 'credit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'grocery_settlements',
        referenceId: settlementId,
        occurredAt: input.paidAt,
        description: `সোহাগ ভাই বাজার নিষ্পত্তি (${input.monthKey})`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(
          actor,
          'GROCERY_PAYMENT',
          'grocery',
          settlementId,
          `বাজার বিল পরিশোধ প্রাপ্তি (${input.monthKey})`
        )
      );
    });
    return settlementId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `grocery_settlements/${settlementId}`);
  }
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
  const fundId = generateId('df');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.receivingAccountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('গ্রহণকারী অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      const newBal = acc.currentBalancePaisa + input.amountReceivedPaisa;
      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      tx.set(doc(db, 'direct_funds', fundId), {
        ownerId: actor.ownerId,
        category: input.category,
        purpose: input.purpose.trim(),
        amountReceivedPaisa: input.amountReceivedPaisa,
        amountSpentPaisa: 0,
        refundsPaisa: 0,
        remainingPaisa: input.amountReceivedPaisa,
        retainedSurplusPaisa: 0,
        receivingAccountId: input.receivingAccountId,
        receivedAt: input.receivedAt,
        status: 'ACTIVE',
        expenses: [],
        viewerEmails: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Receiving a Direct Fund is NOT Personal Income!
      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.receivingAccountId,
        movementType: 'direct_fund_receipt',
        direction: 'credit',
        amountPaisa: input.amountReceivedPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'direct_funds',
        referenceId: fundId,
        occurredAt: input.receivedAt,
        description: `ডিরেক্ট ফান্ড প্রাপ্তি: ${input.purpose}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'CREATE_DIRECT_FUND', 'direct_funds', fundId, `নতুন ডিরেক্ট ফান্ড: ${input.purpose}`)
      );
    });
    return fundId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `direct_funds/${fundId}`);
  }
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
  const expId = generateId('dfexp');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const fundRef = doc(db, 'direct_funds', input.fundId);
      const accRef = doc(db, 'accounts', input.accountId);
      const [fundSnap, accSnap] = await Promise.all([tx.get(fundRef), tx.get(accRef)]);
      if (!fundSnap.exists() || !accSnap.exists()) throw new Error('ফান্ড বা অ্যাকাউন্ট পাওয়া যায়নি।');
      const fund = fundSnap.data() as DirectFund;
      if (fund.status !== 'ACTIVE') throw new Error('এই ফান্ড ইতিমধ্যেই নিষ্পত্তি হয়েছে।');
      if (input.amountPaisa > fund.remainingPaisa) {
        throw new Error('অবশিষ্ট ফান্ডের চেয়ে বেশি খরচ রেকর্ড করা যাবে না।');
      }

      const acc = accSnap.data() as FinancialAccount;
      const newBal = acc.currentBalancePaisa - input.amountPaisa;
      const newSpent = fund.amountSpentPaisa + input.amountPaisa;
      const newRem = fund.amountReceivedPaisa - newSpent - fund.refundsPaisa;

      const expEntry: DirectFundExpenseItem = stripUndefined({
        id: expId,
        amountPaisa: input.amountPaisa,
        occurredAt: input.occurredAt,
        accountId: input.accountId,
        description: input.description.trim(),
        beneficiary: input.beneficiary?.trim() || undefined,
      });

      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });
      tx.update(fundRef, {
        amountSpentPaisa: newSpent,
        remainingPaisa: newRem,
        expenses: [...fund.expenses, expEntry],
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: 'direct_fund_expense',
        direction: 'debit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'direct_funds',
        referenceId: input.fundId,
        occurredAt: input.occurredAt,
        description: `ডিরেক্ট ফান্ড খরচ (${fund.purpose}): ${input.description}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'DIRECT_FUND_EXPENSE', 'direct_funds', input.fundId, `ডিরেক্ট ফান্ড খরচ: ${input.description}`)
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `direct_funds/${input.fundId}`);
  }
}

/**
 * Requirement A: Retain remaining Direct Fund surplus -> automatically creates ONE linked
 * Personal Income transaction ("Direct Fund Surplus"), preventing duplicates.
 */
export async function settleDirectFundRetainSurplus(
  actor: ActorContext,
  fundId: string
): Promise<string> {
  const surplusTxId = `df_surplus_${fundId}`;
  const auditId = generateId('aud');
  const settledAt = getDhakaNowIso();

  try {
    await runTransaction(db, async (tx) => {
      const fundRef = doc(db, 'direct_funds', fundId);
      const surplusTxRef = doc(db, 'personal_transactions', surplusTxId);
      const [fundSnap, existingSurplusSnap] = await Promise.all([
        tx.get(fundRef),
        tx.get(surplusTxRef),
      ]);

      if (!fundSnap.exists()) throw new Error('ডিরেক্ট ফান্ড পাওয়া যায়নি।');
      const fund = fundSnap.data() as DirectFund;

      if (fund.status !== 'ACTIVE') {
        throw new Error('এই ফান্ড ইতিমধ্যেই নিষ্পত্তি হয়েছে।');
      }
      if (fund.surplusIncomeTxId || existingSurplusSnap.exists()) {
        throw new Error('এই ফান্ডের উদ্বৃত্ত ইতিমধ্যেই ব্যক্তিগত আয়ে যোগ করা হয়েছে।');
      }
      if (fund.remainingPaisa <= 0) {
        throw new Error('কোনো অবশিষ্ট উদ্বৃত্ত অর্থ নেই।');
      }

      const surplusAmount = fund.remainingPaisa;

      // Mark Direct Fund as SETTLED_RETAINED and link the surplus income transaction
      tx.update(fundRef, {
        status: 'SETTLED_RETAINED',
        retainedSurplusPaisa: surplusAmount,
        remainingPaisa: 0,
        settledAt,
        surplusIncomeTxId: surplusTxId,
        updatedAt: serverTimestamp(),
      });

      // Create linked Personal Income record (cash is already inside receivingAccountId from initial fund receipt)
      tx.set(surplusTxRef, {
        ownerId: actor.ownerId,
        type: 'income',
        amountPaisa: surplusAmount,
        occurredAt: settledAt,
        monthKey: getDhakaMonthKey(settledAt),
        categoryId: `${actor.ownerId.slice(0, 8)}_cat_inc_direct_surplus`,
        categoryName: 'Direct Fund Surplus',
        accountId: fund.receivingAccountId,
        description: `ডিরেক্ট ফান্ড উদ্বৃত্ত — ${fund.purpose} (${fund.category})`,
        sourceOrPayer: 'Sohag Bhai (Direct Fund Surplus)',
        linkedDirectFundId: fundId,
        isReversal: false,
        idempotencyKey: `surplus_${fundId}`,
        viewerEmails: [],
        editorEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(
          actor,
          'RETAIN_DIRECT_FUND_SURPLUS',
          'direct_funds',
          fundId,
          `ডিরেক্ট ফান্ড উদ্বৃত্ত ব্যক্তিগত আয়ে রূপান্তর: ${fund.purpose}`
        )
      );
    });
    return surplusTxId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `direct_funds/${fundId}`);
  }
}

/**
 * Requirement A Rule 6: Return remaining balance to Sohag Bhai -> NOT classified as personal income.
 */
export async function settleDirectFundReturnToSohag(
  actor: ActorContext,
  input: { fundId: string; refundAccountId: string }
): Promise<void> {
  const movId = generateId('mov');
  const auditId = generateId('aud');
  const settledAt = getDhakaNowIso();

  try {
    await runTransaction(db, async (tx) => {
      const fundRef = doc(db, 'direct_funds', input.fundId);
      const accRef = doc(db, 'accounts', input.refundAccountId);
      const [fundSnap, accSnap] = await Promise.all([tx.get(fundRef), tx.get(accRef)]);
      if (!fundSnap.exists() || !accSnap.exists()) throw new Error('ফান্ড বা অ্যাকাউন্ট পাওয়া যায়নি।');
      const fund = fundSnap.data() as DirectFund;
      if (fund.status !== 'ACTIVE') throw new Error('এই ফান্ড ইতিমধ্যেই নিষ্পত্তি হয়েছে।');

      const refundAmount = fund.remainingPaisa;
      const acc = accSnap.data() as FinancialAccount;
      const newBal = acc.currentBalancePaisa - refundAmount;

      if (refundAmount > 0) {
        tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'account_movements', movId), {
          ownerId: actor.ownerId,
          accountId: input.refundAccountId,
          movementType: 'direct_fund_refund',
          direction: 'debit',
          amountPaisa: refundAmount,
          balanceAfterPaisa: newBal,
          referenceModule: 'direct_funds',
          referenceId: input.fundId,
          occurredAt: settledAt,
          description: `সোহাগ ভাইকে ফান্ড ফেরত: ${fund.purpose}`,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        });
      }

      tx.update(fundRef, {
        status: 'SETTLED_RETURNED',
        refundsPaisa: fund.refundsPaisa + refundAmount,
        remainingPaisa: 0,
        settledAt,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'RETURN_DIRECT_FUND', 'direct_funds', input.fundId, `ফান্ড ফেরত: ${fund.purpose}`)
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `direct_funds/${input.fundId}`);
  }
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
  }
): Promise<string> {
  if (input.amountPaisa <= 0) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে।');
  const entryId = generateId('cust');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('ব্যাংক/অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;

      const isCredit = input.entryType === 'opening' || input.entryType === 'deposit';
      const newBal = isCredit
        ? acc.currentBalancePaisa + input.amountPaisa
        : acc.currentBalancePaisa - input.amountPaisa;

      // Note: For 'opening' custodial balance, if bank account already includes it, user can adjust or deposit
      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      tx.set(
        doc(db, 'custodial_ledger', entryId),
        stripUndefined({
          ownerId: actor.ownerId,
          entryType: input.entryType,
          amountPaisa: input.amountPaisa,
          accountId: input.accountId,
          recipient: input.recipient?.trim() || undefined,
          paymentMethod: input.paymentMethod?.trim() || undefined,
          reference: input.reference?.trim() || undefined,
          occurredAt: input.occurredAt,
          notes: input.notes?.trim() || undefined,
          idempotencyKey: generateIdempotencyKey('cust'),
          viewerEmails: [],
          createdAt: serverTimestamp(),
        })
      );

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: `custodial_${input.entryType}`,
        direction: isCredit ? 'credit' : 'debit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'custodial_ledger',
        referenceId: entryId,
        occurredAt: input.occurredAt,
        description: `সোহাগ ভাই কাস্টোডিয়াল (${input.entryType})${input.recipient ? ` — ${input.recipient}` : ''}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'CUSTODIAL_ENTRY', 'custodial', entryId, `কাস্টোডিয়াল এন্ট্রি: ${input.entryType}`)
      );
    });
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `custodial_ledger/${entryId}`);
  }
}

// ---------- BHABHI & SAKINA CASH EXCHANGE (SECTION 9) ----------

export async function recordCashExchange(
  actor: ActorContext,
  input: {
    personName: string;
    sourceAccountId: string; // e.g., bKash (where they sent money to me)
    destinationAccountId: string; // e.g., Cash (what I gave them)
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
  const exId = generateId('cex');
  const movInId = generateId('mov');
  const movOutId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const srcRef = doc(db, 'accounts', input.sourceAccountId);
      const dstRef = doc(db, 'accounts', input.destinationAccountId);
      const [srcSnap, dstSnap] = await Promise.all([tx.get(srcRef), tx.get(dstRef)]);
      if (!srcSnap.exists() || !dstSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
      const srcAcc = srcSnap.data() as FinancialAccount;
      const dstAcc = dstSnap.data() as FinancialAccount;

      if (input.status === 'COMPLETED') {
        const newSrcBal = srcAcc.currentBalancePaisa + input.amountPaisa;
        const newDstBal = dstAcc.currentBalancePaisa - input.amountPaisa;
        tx.update(srcRef, { currentBalancePaisa: newSrcBal, updatedAt: serverTimestamp() });
        tx.update(dstRef, { currentBalancePaisa: newDstBal, updatedAt: serverTimestamp() });

        tx.set(doc(db, 'account_movements', movInId), {
          ownerId: actor.ownerId,
          accountId: input.sourceAccountId,
          movementType: 'cash_exchange_in',
          direction: 'credit',
          amountPaisa: input.amountPaisa,
          balanceAfterPaisa: newSrcBal,
          referenceModule: 'cash_exchanges',
          referenceId: exId,
          occurredAt: input.occurredAt,
          description: `ক্যাশ এক্সচেঞ্জ (${input.personName}) +${srcAcc.name}`,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'account_movements', movOutId), {
          ownerId: actor.ownerId,
          accountId: input.destinationAccountId,
          movementType: 'cash_exchange_out',
          direction: 'debit',
          amountPaisa: input.amountPaisa,
          balanceAfterPaisa: newDstBal,
          referenceModule: 'cash_exchanges',
          referenceId: exId,
          occurredAt: input.occurredAt,
          description: `ক্যাশ এক্সচেঞ্জ (${input.personName}) -${dstAcc.name}`,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'cash_exchanges', exId),
        stripUndefined({
          ownerId: actor.ownerId,
          personName: input.personName.trim(),
          sourceAccountId: input.sourceAccountId,
          destinationAccountId: input.destinationAccountId,
          settlementAccountId: input.settlementAccountId || undefined,
          amountPaisa: input.amountPaisa,
          occurredAt: input.occurredAt,
          status: input.status,
          reference: input.reference?.trim() || undefined,
          notes: input.notes?.trim() || undefined,
          idempotencyKey: generateIdempotencyKey('cex'),
          viewerEmails: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'CASH_EXCHANGE', 'cash_exchange', exId, `ক্যাশ এক্সচেঞ্জ (${input.personName})`)
      );
    });
    return exId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cash_exchanges/${exId}`);
  }
}

export async function completePendingCashExchange(
  actor: ActorContext,
  exchange: CashExchange
): Promise<void> {
  if (exchange.status === 'COMPLETED') return;
  const movInId = generateId('mov');
  const movOutId = generateId('mov');
  const auditId = generateId('aud');
  const nowIso = getDhakaNowIso();

  try {
    await runTransaction(db, async (tx) => {
      const exRef = doc(db, 'cash_exchanges', exchange.id);
      const srcRef = doc(db, 'accounts', exchange.sourceAccountId);
      const dstRef = doc(db, 'accounts', exchange.destinationAccountId);
      const [exSnap, srcSnap, dstSnap] = await Promise.all([
        tx.get(exRef),
        tx.get(srcRef),
        tx.get(dstRef),
      ]);
      if (!exSnap.exists() || !srcSnap.exists() || !dstSnap.exists()) {
        throw new Error('এক্সচেঞ্জ বা অ্যাকাউন্ট পাওয়া যায়নি।');
      }
      const exData = exSnap.data() as CashExchange;
      if (exData.status === 'COMPLETED') return;

      const srcAcc = srcSnap.data() as FinancialAccount;
      const dstAcc = dstSnap.data() as FinancialAccount;
      const newSrcBal = srcAcc.currentBalancePaisa + exData.amountPaisa;
      const newDstBal = dstAcc.currentBalancePaisa - exData.amountPaisa;

      tx.update(srcRef, { currentBalancePaisa: newSrcBal, updatedAt: serverTimestamp() });
      tx.update(dstRef, { currentBalancePaisa: newDstBal, updatedAt: serverTimestamp() });
      tx.update(exRef, { status: 'COMPLETED', updatedAt: serverTimestamp() });

      tx.set(doc(db, 'account_movements', movInId), {
        ownerId: actor.ownerId,
        accountId: exchange.sourceAccountId,
        movementType: 'cash_exchange_in',
        direction: 'credit',
        amountPaisa: exData.amountPaisa,
        balanceAfterPaisa: newSrcBal,
        referenceModule: 'cash_exchanges',
        referenceId: exchange.id,
        occurredAt: nowIso,
        description: `ক্যাশ এক্সচেঞ্জ সম্পন্ন (${exData.personName})`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'account_movements', movOutId), {
        ownerId: actor.ownerId,
        accountId: exchange.destinationAccountId,
        movementType: 'cash_exchange_out',
        direction: 'debit',
        amountPaisa: exData.amountPaisa,
        balanceAfterPaisa: newDstBal,
        referenceModule: 'cash_exchanges',
        referenceId: exchange.id,
        occurredAt: nowIso,
        description: `ক্যাশ এক্সচেঞ্জ সম্পন্ন (${exData.personName})`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });
      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'COMPLETE_CASH_EXCHANGE', 'cash_exchange', exchange.id, `ক্যাশ এক্সচেঞ্জ সম্পন্ন: ${exData.personName}`)
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cash_exchanges/${exchange.id}`);
  }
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
  const ledgerId = generateId('cl');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      if (input.affectAccountBalance && input.accountId) {
        const accRef = doc(db, 'accounts', input.accountId);
        const accSnap = await tx.get(accRef);
        if (!accSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
        const acc = accSnap.data() as FinancialAccount;
        const isCredit = input.ledgerType === 'payable' || input.ledgerType === 'loan_taken';
        const newBal = isCredit
          ? acc.currentBalancePaisa + input.principalPaisa
          : acc.currentBalancePaisa - input.principalPaisa;
        tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'account_movements', movId), {
          ownerId: actor.ownerId,
          accountId: input.accountId,
          movementType: `contact_${input.ledgerType}`,
          direction: isCredit ? 'credit' : 'debit',
          amountPaisa: input.principalPaisa,
          balanceAfterPaisa: newBal,
          referenceModule: 'contacts_ledger',
          referenceId: ledgerId,
          occurredAt: input.startDate,
          description: `${input.personName} (${input.ledgerType})`,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        doc(db, 'contacts_ledger', ledgerId),
        stripUndefined({
          ownerId: actor.ownerId,
          ledgerType: input.ledgerType,
          personName: input.personName.trim(),
          principalPaisa: input.principalPaisa,
          additionalBorrowedPaisa: 0,
          interestPaisa: 0,
          paidPaisa: 0,
          remainingPaisa: input.principalPaisa,
          startDate: input.startDate,
          dueDate: input.dueDate || undefined,
          accountId: input.accountId || undefined,
          notes: input.notes?.trim() || undefined,
          entries: [],
          viewerEmails: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'CREATE_CONTACT_LEDGER', 'loans', ledgerId, `নতুন ${input.ledgerType}: ${input.personName}`)
      );
    });
    return ledgerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `contacts_ledger/${ledgerId}`);
  }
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
  const entryId = generateId('cle');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'contacts_ledger', input.ledgerId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('খতিয়ান পাওয়া যায়নি।');
      const ledger = snap.data() as ContactLedger;

      let additional = ledger.additionalBorrowedPaisa;
      let interest = ledger.interestPaisa;
      let paid = ledger.paidPaisa;

      if (input.entryType === 'additional_borrowing') additional += input.amountPaisa;
      else if (input.entryType === 'interest') interest += input.amountPaisa;
      else paid += input.amountPaisa;

      const remaining = Math.max(0, ledger.principalPaisa + additional + interest - paid);

      if (input.entryType !== 'interest' && input.accountId) {
        const accRef = doc(db, 'accounts', input.accountId);
        const accSnap = await tx.get(accRef);
        if (!accSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
        const acc = accSnap.data() as FinancialAccount;

        // For receivable / loan_given: repayment INCREASES my account; additional_borrowing DECREASES my account
        // For payable / loan_taken: repayment DECREASES my account; additional_borrowing INCREASES my account
        const isIncomingToMe =
          (ledger.ledgerType === 'receivable' || ledger.ledgerType === 'loan_given')
            ? input.entryType === 'repayment'
            : input.entryType === 'additional_borrowing';

        const newBal = isIncomingToMe
          ? acc.currentBalancePaisa + input.amountPaisa
          : acc.currentBalancePaisa - input.amountPaisa;

        tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'account_movements', movId), {
          ownerId: actor.ownerId,
          accountId: input.accountId,
          movementType: `loan_${input.entryType}`,
          direction: isIncomingToMe ? 'credit' : 'debit',
          amountPaisa: input.amountPaisa,
          balanceAfterPaisa: newBal,
          referenceModule: 'contacts_ledger',
          referenceId: input.ledgerId,
          occurredAt: input.occurredAt,
          description: `${ledger.personName} (${input.entryType})`,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        });
      }

      const newEntry: ContactLedgerEntry = stripUndefined({
        id: entryId,
        entryType: input.entryType,
        amountPaisa: input.amountPaisa,
        accountId: input.accountId || undefined,
        occurredAt: input.occurredAt,
        notes: input.notes?.trim() || undefined,
      });

      tx.update(ref, {
        additionalBorrowedPaisa: additional,
        interestPaisa: interest,
        paidPaisa: paid,
        remainingPaisa: remaining,
        entries: [...ledger.entries, newEntry],
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'CONTACT_LEDGER_ENTRY', 'loans', input.ledgerId, `${ledger.personName}: ${input.entryType}`)
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `contacts_ledger/${input.ledgerId}`);
  }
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
  const expId = generateId('spex');
  const movId = generateId('mov');
  const auditId = generateId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const accRef = doc(db, 'accounts', input.accountId);
      const accSnap = await tx.get(accRef);
      if (!accSnap.exists()) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');
      const acc = accSnap.data() as FinancialAccount;
      const newBal = acc.currentBalancePaisa - input.amountPaisa;
      tx.update(accRef, { currentBalancePaisa: newBal, updatedAt: serverTimestamp() });

      tx.set(
        doc(db, 'special_expenses', expId),
        stripUndefined({
          ownerId: actor.ownerId,
          year: input.year,
          category: input.category,
          title: input.title.trim(),
          amountPaisa: input.amountPaisa,
          accountId: input.accountId,
          occurredAt: input.occurredAt,
          isRecurring: input.isRecurring,
          notes: input.notes?.trim() || undefined,
          viewerEmails: [],
          createdAt: serverTimestamp(),
        })
      );

      tx.set(doc(db, 'account_movements', movId), {
        ownerId: actor.ownerId,
        accountId: input.accountId,
        movementType: 'special_expense',
        direction: 'debit',
        amountPaisa: input.amountPaisa,
        balanceAfterPaisa: newBal,
        referenceModule: 'special_expenses',
        referenceId: expId,
        occurredAt: input.occurredAt,
        description: `বিশেষ খরচ (${input.category}): ${input.title}`,
        viewerEmails: [],
        createdAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'audit_logs', auditId),
        buildAuditDoc(actor, 'SPECIAL_EXPENSE', 'special_expenses', expId, `বিশেষ খরচ: ${input.title}`)
      );
    });
    return expId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `special_expenses/${expId}`);
  }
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
  const emailLower = input.email.trim().toLowerCase();
  const memberId = `${actor.ownerId}__${emailLower}`.replace(/[^a-zA-Z0-9_.\-@]/g, '_');
  const auditId = generateId('aud');

  try {
    await setDoc(doc(db, 'workspace_members', memberId), {
      ownerId: actor.ownerId,
      username: input.username.trim(),
      email: emailLower,
      role: input.role,
      isActive: input.isActive,
      permissions: input.permissions,
      viewerEmails: [emailLower],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Propagate module-scoped viewerEmails & editorEmails to Firestore documents so RLS enforces isolation!
    await syncWorkspaceSharingToCollections(actor.ownerId);

    await setDoc(
      doc(db, 'audit_logs', auditId),
      buildAuditDoc(
        actor,
        'SAVE_USER_PERMISSION',
        'admin',
        memberId,
        `ব্যবহারকারীর অনুমতি আপডেট: ${input.username} (${emailLower})`
      )
    );

    return memberId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspace_members/${memberId}`);
  }
}

export async function syncWorkspaceSharingToCollections(ownerId: string): Promise<void> {
  const memSnap = await getDocs(
    query(collection(db, 'workspace_members'), where('ownerId', '==', ownerId))
  );
  const members = memSnap.docs
    .map((d) => d.data() as WorkspaceMember)
    .filter((m) => m.isActive);

  const emailsFor = (mod: keyof PermissionMatrix, kind: 'view' | 'edit') =>
    members
      .filter((m) => (kind === 'view' ? m.permissions[mod]?.view : m.permissions[mod]?.add || m.permissions[mod]?.edit))
      .map((m) => m.email)
      .slice(0, 10);

  const moduleCollections: { col: string; mod: keyof PermissionMatrix; hasEditor: boolean }[] = [
    { col: 'grocery_products', mod: 'grocery', hasEditor: true },
    { col: 'grocery_purchases', mod: 'grocery', hasEditor: true },
    { col: 'grocery_settlements', mod: 'grocery', hasEditor: true },
    { col: 'personal_transactions', mod: 'personal', hasEditor: true },
    { col: 'categories', mod: 'personal', hasEditor: true },
    { col: 'accounts', mod: 'accounts', hasEditor: true },
  ];

  const batch = writeBatch(db);
  for (const cfg of moduleCollections) {
    const snap = await getDocs(query(collection(db, cfg.col), where('ownerId', '==', ownerId)));
    const viewers = emailsFor(cfg.mod, 'view');
    const editors = emailsFor(cfg.mod, 'edit');
    for (const d of snap.docs) {
      batch.update(
        d.ref,
        cfg.hasEditor
          ? { viewerEmails: viewers, editorEmails: editors }
          : { viewerEmails: viewers }
      );
    }
  }
  await batch.commit();
}

// ---------- REALISTIC TEST DATA SEEDER & BACKUP / RESTORE ----------

export async function loadRealisticSampleData(actor: ActorContext): Promise<void> {
  const monthKey = getDhakaMonthKey();
  const today = getDhakaDateStr();
  const accountsSnap = await getDocs(
    query(collection(db, 'accounts'), where('ownerId', '==', actor.ownerId))
  );
  const accounts = accountsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinancialAccount, 'id'>) }));
  const cashAcc = accounts.find((a) => a.accountType === 'cash') ?? accounts[0];
  const bkashAcc = accounts.find((a) => a.accountType === 'bkash') ?? accounts[0];
  const bankAcc = accounts.find((a) => a.accountType === 'bank') ?? accounts[0];
  if (!cashAcc || !bkashAcc || !bankAcc) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি।');

  // 1. Opening balances via adjustment if zero
  if (bankAcc.currentBalancePaisa === 0) {
    await adjustAccountBalance(actor, {
      accountId: bankAcc.id,
      direction: 'credit',
      amountPaisa: 12000000, // ৳1,20,000
      occurredAt: `${monthKey}-01T09:00:00+06:00`,
      notes: 'প্রারম্ভিক ব্যাংক ব্যালেন্স',
    });
  }
  if (cashAcc.currentBalancePaisa === 0) {
    await adjustAccountBalance(actor, {
      accountId: cashAcc.id,
      direction: 'credit',
      amountPaisa: 2500000, // ৳25,000
      occurredAt: `${monthKey}-01T09:05:00+06:00`,
      notes: 'প্রারম্ভিক হাতে নগদ',
    });
  }
  if (bkashAcc.currentBalancePaisa === 0) {
    await adjustAccountBalance(actor, {
      accountId: bkashAcc.id,
      direction: 'credit',
      amountPaisa: 1500000, // ৳15,000
      occurredAt: `${monthKey}-01T09:10:00+06:00`,
      notes: 'প্রারম্ভিক বিকাশ ব্যালেন্স',
    });
  }

  // 2. Personal Income & Expenses
  await createPersonalTransaction(actor, {
    type: 'income',
    amountPaisa: 6500000, // ৳65,000
    occurredAt: `${monthKey}-02T11:00:00+06:00`,
    categoryId: `${actor.ownerId.slice(0, 8)}_cat_inc_freelancing`,
    categoryName: 'Freelancing',
    accountId: bankAcc.id,
    sourceOrPayer: 'International Client',
    description: 'ওয়েব আর্কিটেকচার কনসালটেন্সি ফি',
  });

  await createPersonalTransaction(actor, {
    type: 'expense',
    amountPaisa: 1850000, // ৳18,500
    occurredAt: `${monthKey}-03T18:00:00+06:00`,
    categoryId: `${actor.ownerId.slice(0, 8)}_cat_exp_house_rent`,
    categoryName: 'House Rent and Service Charge',
    accountId: bankAcc.id,
    location: 'ঢাকা',
    description: 'মাসিক বাসা ভাড়া ও সার্ভিস চার্জ',
  });

  await createPersonalTransaction(actor, {
    type: 'expense',
    amountPaisa: 125000, // ৳1,250
    occurredAt: `${monthKey}-05T17:30:00+06:00`,
    categoryId: `${actor.ownerId.slice(0, 8)}_cat_exp_wlc`,
    categoryName: 'World Literature Centre',
    subcategoryName: 'WLC Tea & Snacks',
    accountId: cashAcc.id,
    location: 'বাংলামোটর, ঢাকা',
    description: 'বিশ্বসাহিত্য কেন্দ্রে আড্ডা ও বই পড়া',
  });

  // 3. Household Grocery Purchases (270 eggs + Soybean Oil + Cardamom + Potatoes -> unused Broccoli excluded!)
  const prefix = actor.ownerId.slice(0, 8);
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
        unitPricePaisa: 1200, // ৳12/piece -> ৳1,800
      },
      {
        productId: `${prefix}_prod_soybean_oil`,
        productName: 'Soybean Oil',
        productNameBn: 'সয়াবিন তেল',
        category: 'Oil and Spices',
        quantity: 5,
        unit: 'Liter',
        unitPricePaisa: 17200, // ৳172/L -> ৳860
      },
      {
        productId: `${prefix}_prod_cardamom`,
        productName: 'Cardamom',
        productNameBn: 'এলাচ',
        category: 'Oil and Spices',
        quantity: 100,
        unit: 'Gram',
        unitPricePaisa: 420, // ৳4.20/g -> ৳420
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
        unitPricePaisa: 1250, // Total Eggs = 270 pieces!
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

  // 4. Direct Fund (Faiyaz's fruit budget ৳1,000 -> ৳800 spent -> ৳200 retained as Direct Fund Surplus!)
  const fundId = await createDirectFund(actor, {
    category: 'ফাইয়াজ — ডায়াপার, ফল, ওষুধ ও ডাক্তার',
    purpose: 'ফাইয়াজের ফল বাজেট',
    amountReceivedPaisa: 100000, // ৳1,000
    receivingAccountId: cashAcc.id,
    receivedAt: `${monthKey}-06T12:00:00+06:00`,
  });
  await addDirectFundExpense(actor, {
    fundId,
    amountPaisa: 80000, // ৳800
    occurredAt: `${monthKey}-07T16:00:00+06:00`,
    accountId: cashAcc.id,
    description: 'মাল্টা, আপেল ও কলা ক্রয়',
    beneficiary: 'ফাইয়াজ',
  });
  await settleDirectFundRetainSurplus(actor, fundId);

  // 5. Sohag Bhai Custodial Balance
  await recordCustodialEntry(actor, {
    entryType: 'deposit',
    amountPaisa: 5000000, // ৳50,000
    accountId: bankAcc.id,
    paymentMethod: 'Bank Transfer',
    reference: 'SB-CUST-01',
    occurredAt: `${monthKey}-08T14:00:00+06:00`,
    notes: 'সোহাগ ভাইয়ের ব্যক্তিগত আমানত (আমার আয় নয়)',
  });

  // 6. Bhabhi Cash Exchange (bKash +৳5,000 / Cash -৳5,000)
  await recordCashExchange(actor, {
    personName: 'ভাবি (Bhabhi)',
    sourceAccountId: bkashAcc.id,
    destinationAccountId: cashAcc.id,
    amountPaisa: 500000, // ৳5,000
    occurredAt: `${monthKey}-10T15:20:00+06:00`,
    status: 'COMPLETED',
    reference: 'BK981244',
    notes: 'বিকাশে ৳৫,০০০ পাঠিয়ে নগদ নিয়েছেন',
  });

  // 7. Receivable & Special Expense
  await createContactLedger(actor, {
    ledgerType: 'receivable',
    personName: 'রাশেদ করিম',
    principalPaisa: 1000000, // ৳10,000
    startDate: today,
    accountId: bkashAcc.id,
    notes: 'জরুরি ধার প্রদান',
    affectAccountBalance: true,
  });

  await recordSpecialExpense(actor, {
    year: Number(monthKey.slice(0, 4)),
    category: 'ঈদ খরচ (Eid)',
    title: 'পরিবারের সবার জন্য ঈদ উপহার',
    amountPaisa: 750000, // ৳7,500
    accountId: bankAcc.id,
    occurredAt: `${monthKey}-12T19:00:00+06:00`,
    isRecurring: true,
    notes: 'বার্ষিক ঈদ বাজেট',
  });
}

export async function buildWorkspaceBackupJson(ownerId: string): Promise<string> {
  const collections = [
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
  for (const colName of collections) {
    const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', ownerId)));
    payload[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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
