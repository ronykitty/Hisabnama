import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { ConfirmActionModal } from './ConfirmActionModal.tsx';
import {
  bdtToPaisa,
  formatBDT,
  formatDateBn,
  formatDateTimeBn,
  getDhakaDateStr,
  getDhakaNowIso,
  toBengaliDigits,
} from '../lib/money.ts';
import {
  addContactLedgerEntry,
  createContactLedger,
  deleteContactLedger,
  deleteSpecialExpense,
  recordSpecialExpense,
} from '../lib/ledgerService.ts';
import { SPECIAL_EXPENSE_CATEGORIES } from '../lib/seedData.ts';
import type { ContactLedger, ContactLedgerType, SpecialExpense } from '../types/accounting.ts';

const CONTACT_ENTRY_TYPE_BN: Record<'repayment' | 'additional_borrowing' | 'interest', string> = {
  repayment: 'কিস্তি / পরিশোধ',
  additional_borrowing: 'অতিরিক্ত গ্রহণ/প্রদান',
  interest: 'সুদ / মুনাফা',
};

export function LoansSpecialView({ initialTab = 'loans' }: { initialTab?: 'loans' | 'special' }) {
  const {
    firebaseUser,
    profile,
    accounts,
    contacts,
    specialExpenses,
    useBengaliDigits,
    canView,
    canAdd,
    canDelete,
  } = useHisab();

  const [tab, setTab] = useState<'loans' | 'special'>(initialTab);

  // Contact / Loan form
  const [ledgerType, setLedgerType] = useState<ContactLedgerType>('receivable');
  const [personName, setPersonName] = useState('');
  const [principal, setPrincipal] = useState('');
  const [startDate, setStartDate] = useState(() => getDhakaDateStr());
  const [dueDate, setDueDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [affectAccount, setAffectAccount] = useState(true);
  const [notes, setNotes] = useState('');

  // Loan entry inline
  const [activeLedgerId, setActiveLedgerId] = useState('');
  const [entryType, setEntryType] = useState<'repayment' | 'additional_borrowing' | 'interest'>('repayment');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryAccountId, setEntryAccountId] = useState('');
  const [entryDate, setEntryDate] = useState(() => getDhakaNowIso().slice(0, 16));
  const [entryNotes, setEntryNotes] = useState('');

  // Special Expense
  const [spCat, setSpCat] = useState(SPECIAL_EXPENSE_CATEGORIES[0]);
  const [spCustomCat, setSpCustomCat] = useState('');
  const [spTitle, setSpTitle] = useState('');
  const [spAmount, setSpAmount] = useState('');
  const [spAccountId, setSpAccountId] = useState('');
  const [spDate, setSpDate] = useState(() => getDhakaNowIso().slice(0, 16));
  const [spRecurring, setSpRecurring] = useState(false);
  const [spNotes, setSpNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'contact'; ledger: ContactLedger } | { kind: 'special'; expense: SpecialExpense } | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const yearTotals = useMemo(() => {
    const map = new Map<number, number>();
    for (const sp of specialExpenses) {
      map.set(sp.year, (map.get(sp.year) ?? 0) + sp.amountPaisa);
    }
    return Array.from(map.entries()).sort((a, b) => b[0] - a[0]);
  }, [specialExpenses]);

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await createContactLedger(actor, {
        ledgerType,
        personName,
        principalPaisa: bdtToPaisa(principal),
        startDate,
        dueDate: dueDate || undefined,
        accountId: accountId || accounts[0]?.id,
        notes,
        affectAccountBalance: affectAccount,
      });
      setPersonName('');
      setPrincipal('');
      setDueDate('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleAddEntry = async (e: React.FormEvent, ledgerId: string) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await addContactLedgerEntry(actor, {
        ledgerId,
        entryType,
        amountPaisa: bdtToPaisa(entryAmount),
        accountId: entryType === 'interest' ? undefined : entryAccountId || accounts[0]?.id,
        occurredAt: entryDate.length === 16 ? `${entryDate}:00+06:00` : entryDate,
        notes: entryNotes,
      });
      setEntryAmount('');
      setEntryNotes('');
      setActiveLedgerId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'এন্ট্রি ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSpecial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      const iso = spDate.length === 16 ? `${spDate}:00+06:00` : spDate;
      await recordSpecialExpense(actor, {
        year: Number(iso.slice(0, 4)),
        category: spCat === '__custom__' ? spCustomCat.trim() || 'কাস্টম' : spCat,
        title: spTitle,
        amountPaisa: bdtToPaisa(spAmount),
        accountId: spAccountId || accounts[0]?.id || '',
        occurredAt: iso,
        isRecurring: spRecurring,
        notes: spNotes,
      });
      setSpTitle('');
      setSpAmount('');
      setSpNotes('');
      setSpCustomCat('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!actor || !deleteTarget) return;
    setDeleteBusy(true);
    setError('');
    try {
      if (deleteTarget.kind === 'contact') {
        await deleteContactLedger(actor, deleteTarget.ledger);
      } else {
        await deleteSpecialExpense(actor, deleteTarget.expense);
      }
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const typeLabel: Record<ContactLedgerType, string> = {
    receivable: 'পাওনা',
    payable: 'দেনা',
    loan_taken: 'গৃহীত ঋণ',
    loan_given: 'প্রদত্ত ঋণ',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">পাওনা, দেনা, ঋণ ও বিশেষ পারিবারিক খরচ</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            ব্যক্তিভিত্তিক ঋণ, কিস্তি ও সুদ হিসাব এবং কুরবানি, ঈদ ও বাবার সফরের বার্ষিক বিবরণী
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar">
          {canView('loans') && (
            <button
              onClick={() => setTab('loans')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'loans' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              পাওনা, দেনা ও ঋণ
            </button>
          )}
          {canView('special_expenses') && (
            <button
              onClick={() => setTab('special')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'special' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              বিশেষ পারিবারিক খরচ
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab === 'loans' && canView('loans') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canAdd('loans') && (
            <form
              onSubmit={handleCreateContact}
              className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
            >
              <h2 className="text-sm font-bold">নতুন খতিয়ান / ঋণ যোগ করুন</h2>
              <select
                value={ledgerType}
                onChange={(e) => setLedgerType(e.target.value as ContactLedgerType)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                <option value="receivable">পাওনা — মানুষ আমার কাছে দেনা</option>
                <option value="payable">দেনা — আমি মানুষের কাছে দেনা</option>
                <option value="loan_taken">গৃহীত ঋণ (Existing/New Loan)</option>
                <option value="loan_given">প্রদত্ত ঋণ</option>
              </select>
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="ব্যক্তি বা প্রতিষ্ঠানের নাম"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                placeholder="মূল পরিমাণ (BDT ৳)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-stone-500">শুরুর তারিখ</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-stone-500">পরিশোধের সম্ভাব্য তারিখ</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                </div>
              </div>
              <select
                value={accountId || accounts[0]?.id || ''}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={affectAccount}
                  onChange={(e) => setAffectAccount(e.target.checked)}
                />
                বর্তমান অ্যাকাউন্ট ব্যালেন্সে সমন্বয় করুন (পুরনো ঋণ হলে আনচেক রাখুন)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="নোট"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#0B5D4B] text-white text-sm font-semibold"
              >
                খতিয়ান তৈরি করুন
              </button>
            </form>
          )}

          <div className={`${canAdd('loans') ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
            {contacts.length === 0 ? (
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-10 text-center text-sm text-stone-400">
                কোনো পাওনা, দেনা বা ঋণের হিসাব নেই।
              </div>
            ) : (
              contacts.map((c) => (
                <div
                  key={c.id}
                  className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-stone-500">
                        {typeLabel[c.ledgerType]} · শুরু: {formatDateBn(c.startDate)}
                        {c.dueDate ? ` · নির্ধারিত: ${formatDateBn(c.dueDate)}` : ''}
                      </div>
                      <h3 className="text-base font-bold">{c.personName}</h3>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-xs text-stone-500">অবশিষ্ট ব্যালেন্স</div>
                        <div className="text-lg font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                          {formatBDT(c.remainingPaisa, useBengaliDigits)}
                        </div>
                      </div>
                      {canDelete('loans') && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'contact', ledger: c })}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-red-600"
                          title="ভুল খতিয়ান মুছুন"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411]">
                    <div>
                      মূল: <strong className="font-numeric">{formatBDT(c.principalPaisa, useBengaliDigits)}</strong>
                    </div>
                    <div>
                      অতিরিক্ত: <strong className="font-numeric">{formatBDT(c.additionalBorrowedPaisa, useBengaliDigits)}</strong>
                    </div>
                    <div>
                      সুদ/চার্জ: <strong className="font-numeric">{formatBDT(c.interestPaisa, useBengaliDigits)}</strong>
                    </div>
                    <div>
                      পরিশোধ: <strong className="font-numeric text-emerald-700">{formatBDT(c.paidPaisa, useBengaliDigits)}</strong>
                    </div>
                  </div>

                  {c.entries.length > 0 && (
                    <div className="space-y-1 text-xs">
                      {c.entries.map((en) => (
                        <div key={en.id} className="flex justify-between py-1 border-b border-stone-100 dark:border-[#182E27]">
                          <span>
                            {formatDateTimeBn(en.occurredAt, useBengaliDigits)} · {CONTACT_ENTRY_TYPE_BN[en.entryType] ?? en.entryType}{' '}
                            {en.notes ? `— ${en.notes}` : ''}
                          </span>
                          <span className="font-numeric font-semibold">
                            {formatBDT(en.amountPaisa, useBengaliDigits)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {canAdd('loans') && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setActiveLedgerId(activeLedgerId === c.id ? '' : c.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400"
                      >
                        <Plus className="w-3.5 h-3.5" /> কিস্তি / পরিশোধ / অতিরিক্ত ঋণ যোগ করুন
                      </button>

                      {activeLedgerId === c.id && (
                        <form
                          onSubmit={(e) => handleAddEntry(e, c.id)}
                          className="grid grid-cols-1 sm:grid-cols-6 gap-2 mt-3"
                        >
                          <select
                            value={entryType}
                            onChange={(e) => setEntryType(e.target.value as typeof entryType)}
                            className="px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                          >
                            <option value="repayment">কিস্তি / পরিশোধ</option>
                            <option value="additional_borrowing">অতিরিক্ত গ্রহণ/প্রদান</option>
                            <option value="interest">সুদ / মুনাফা যোগ</option>
                          </select>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={entryAmount}
                            onChange={(e) => setEntryAmount(e.target.value)}
                            placeholder="পরিমাণ ৳"
                            className="px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                          />
                          {entryType !== 'interest' && (
                            <select
                              value={entryAccountId || accounts[0]?.id || ''}
                              onChange={(e) => setEntryAccountId(e.target.value)}
                              className="px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                            >
                              {accounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                          )}
                          <input
                            type="datetime-local"
                            value={entryDate}
                            onChange={(e) => setEntryDate(e.target.value)}
                            className="px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                          />
                          <input
                            type="text"
                            value={entryNotes}
                            onChange={(e) => setEntryNotes(e.target.value)}
                            placeholder="নোট"
                            className="px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="py-2 px-3 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold"
                          >
                            সংরক্ষণ
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'special' && canView('special_expenses') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canAdd('special_expenses') && (
            <form
              onSubmit={handleAddSpecial}
              className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
            >
              <h2 className="text-sm font-bold">বিশেষ পারিবারিক খরচ যোগ করুন</h2>
              <select
                value={spCat}
                onChange={(e) => setSpCat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {SPECIAL_EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__custom__">কাস্টম ক্যাটাগরি...</option>
              </select>
              {spCat === '__custom__' && (
                <input
                  type="text"
                  required
                  value={spCustomCat}
                  onChange={(e) => setSpCustomCat(e.target.value)}
                  placeholder="কাস্টম ক্যাটাগরি"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
              )}
              <input
                type="text"
                required
                value={spTitle}
                onChange={(e) => setSpTitle(e.target.value)}
                placeholder="শিরোনাম (যেমন: কুরবানির গরু ও আনুষঙ্গিক)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={spAmount}
                onChange={(e) => setSpAmount(e.target.value)}
                placeholder="পরিমাণ (BDT ৳)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
              />
              <select
                value={spAccountId || accounts[0]?.id || ''}
                onChange={(e) => setSpAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={spDate}
                onChange={(e) => setSpDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={spRecurring}
                  onChange={(e) => setSpRecurring(e.target.checked)}
                />
                নিয়মিত বার্ষিক খরচ
              </label>
              <input
                type="text"
                value={spNotes}
                onChange={(e) => setSpNotes(e.target.value)}
                placeholder="বিস্তারিত নোট"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#0B5D4B] text-white text-sm font-semibold"
              >
                বিশেষ খরচ সংরক্ষণ করুন
              </button>
            </form>
          )}

          <div className={`${canAdd('special_expenses') ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
            {yearTotals.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {yearTotals.map(([yr, total]) => (
                  <div
                    key={yr}
                    className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-xl p-3"
                  >
                    <div className="text-xs text-stone-500">
                      {useBengaliDigits ? toBengaliDigits(yr) : yr} সাল মোট
                    </div>
                    <div className="text-base font-bold font-numeric mt-0.5">
                      {formatBDT(total, useBengaliDigits)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold">বিশেষ খরচের তালিকা</h3>
              {specialExpenses.length === 0 ? (
                <p className="text-xs text-stone-400 py-8 text-center">কোনো বিশেষ খরচ রেকর্ড করা হয়নি।</p>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-[#182E27] text-xs sm:text-sm">
                  {[...specialExpenses]
                    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
                    .map((sp) => (
                      <div key={sp.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold">
                            {sp.title} · <span className="text-xs font-normal text-stone-500">{sp.category}</span>
                          </div>
                          <div className="text-xs text-stone-500">
                            {formatDateTimeBn(sp.occurredAt, useBengaliDigits)} {sp.notes ? `· ${sp.notes}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-numeric font-bold text-rose-700 dark:text-rose-400">
                            {formatBDT(sp.amountPaisa, useBengaliDigits)}
                          </span>
                          {canDelete('special_expenses') && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: 'special', expense: sp })}
                              className="p-1 text-stone-400 hover:text-red-600"
                              title="ভুল খরচ মুছুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'contact'
            ? 'পাওনা/দেনা খতিয়ানটি মুছে ফেলবেন?'
            : 'বিশেষ খরচের এন্ট্রিটি মুছে ফেলবেন?'
        }
        description={
          deleteTarget?.kind === 'contact'
            ? 'খতিয়ানটি মুছে ফেললে সংশ্লিষ্ট অ্যাকাউন্টের সকল লেনদেন সমন্বয় হয়ে আগের অবস্থায় ফিরবে।'
            : 'খরচটি মুছে ফেললে টাকা সংশ্লিষ্ট অ্যাকাউন্টে ফেরত যোগ হবে।'
        }
        details={
          deleteTarget?.kind === 'contact'
            ? `${deleteTarget.ledger.personName} · অবশিষ্ট ${formatBDT(
                deleteTarget.ledger.remainingPaisa,
                useBengaliDigits
              )}`
            : deleteTarget?.kind === 'special'
            ? `${deleteTarget.expense.title} · ${formatBDT(
                deleteTarget.expense.amountPaisa,
                useBengaliDigits
              )}`
            : undefined
        }
        busy={deleteBusy}
        onConfirm={handleConfirmDelete}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
      />
    </div>
  );
}
