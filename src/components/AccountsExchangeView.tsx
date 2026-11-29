import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Lock, Pencil, RefreshCw, Trash2, Wallet } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { ConfirmActionModal } from './ConfirmActionModal.tsx';
import {
  bdtToPaisa,
  computeAccountReconciliation,
  formatBDT,
  formatDateTimeBn,
  formatMonthLabelBn,
  getDhakaNowIso,
  paisaToBdtNumber,
  toBengaliDigits,
} from '../lib/money.ts';
import {
  adjustAccountBalance,
  closeMonthSnapshot,
  completePendingCashExchange,
  createFinancialAccount,
  deleteCashExchange,
  recordCashExchange,
  transferBetweenAccounts,
  updateAccountOpeningBalance,
} from '../lib/ledgerService.ts';
import type { AccountType, CashExchange } from '../types/accounting.ts';

const ACCOUNT_TYPE_BN: Record<AccountType, string> = {
  bank: 'ব্যাংক / বাংলা QR',
  cash: 'হাতে নগদ',
  bkash: 'বিকাশ',
  nagad: 'নগদ',
  rocket: 'রকেট',
  custom: 'কাস্টম',
};

export function AccountsExchangeView({ initialTab = 'accounts' }: { initialTab?: 'accounts' | 'exchange' }) {
  const {
    firebaseUser,
    profile,
    accounts,
    movements,
    monthlyClosings,
    cashExchanges,
    summaries,
    selectedMonthKey,
    useBengaliDigits,
    canView,
    canAdd,
    canDelete,
  } = useHisab();

  const [tab, setTab] = useState<'accounts' | 'exchange'>(initialTab);

  // New Account
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('bank');
  const [bankName, setBankName] = useState('');
  const [accOpening, setAccOpening] = useState('0');

  // Opening balance editor
  const [showOpeningSetup, setShowOpeningSetup] = useState(false);
  const [openingDrafts, setOpeningDrafts] = useState<Record<string, string>>({});
  const [openingSavedMsg, setOpeningSavedMsg] = useState('');

  // Transfer
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [trfAmount, setTrfAmount] = useState('');
  const [trfDate, setTrfDate] = useState(() => getDhakaNowIso().slice(0, 16));
  const [trfNotes, setTrfNotes] = useState('');

  // Adjustment
  const [adjAccId, setAdjAccId] = useState('');
  const [adjDir, setAdjDir] = useState<'credit' | 'debit'>('credit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDate, setAdjDate] = useState(() => getDhakaNowIso().slice(0, 16));
  const [adjNotes, setAdjNotes] = useState('');

  // Cash Exchange
  const [personName, setPersonName] = useState('ভাবি (Bhabhi)');
  const [srcAccId, setSrcAccId] = useState('');
  const [dstAccId, setDstAccId] = useState('');
  const [exAmount, setExAmount] = useState('');
  const [exStatus, setExStatus] = useState<'COMPLETED' | 'PENDING'>('COMPLETED');
  const [exRef, setExRef] = useState('');
  const [exNotes, setExNotes] = useState('');
  const [exDate, setExDate] = useState(() => getDhakaNowIso().slice(0, 16));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteExchangeTarget, setDeleteExchangeTarget] = useState<CashExchange | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const sortedExchanges = useMemo(
    () => [...cashExchanges].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [cashExchanges]
  );

  const sortedMovements = useMemo(
    () => [...movements].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 30),
    [movements]
  );

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await createFinancialAccount(actor, {
        name: accName,
        accountType: accType,
        bankName,
        openingBalancePaisa: bdtToPaisa(accOpening || 0),
      });
      setAccName('');
      setBankName('');
      setAccOpening('0');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অ্যাকাউন্ট তৈরি ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const openOpeningBalancePanel = () => {
    const initialDrafts: Record<string, string> = {};
    for (const acc of accounts) {
      initialDrafts[acc.id] = String(paisaToBdtNumber(acc.openingBalancePaisa));
    }
    setOpeningDrafts(initialDrafts);
    setOpeningSavedMsg('');
    setShowOpeningSetup(true);
  };

  const handleSaveOpeningBalances = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setOpeningSavedMsg('');
    setBusy(true);
    try {
      let updatedCount = 0;
      for (const acc of accounts) {
        const raw = openingDrafts[acc.id];
        if (raw === undefined) continue;
        const nextOpeningPaisa = bdtToPaisa(raw || '0');
        if (nextOpeningPaisa !== acc.openingBalancePaisa) {
          await updateAccountOpeningBalance(actor, {
            accountId: acc.id,
            openingBalancePaisa: nextOpeningPaisa,
          });
          updatedCount += 1;
        }
      }
      setOpeningSavedMsg(
        updatedCount > 0
          ? 'প্রারম্ভিক ব্যালেন্স সফলভাবে সংরক্ষিত হয়েছে ও রিকনসিলিয়েশন সঠিক আছে।'
          : 'কোনো পরিবর্তন করা হয়নি।'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'প্রারম্ভিক ব্যালেন্স সংরক্ষণ ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await transferBetweenAccounts(actor, {
        fromAccountId: fromId || accounts[0]?.id || '',
        toAccountId: toId || accounts[1]?.id || '',
        amountPaisa: bdtToPaisa(trfAmount),
        occurredAt: trfDate.length === 16 ? `${trfDate}:00+06:00` : trfDate,
        notes: trfNotes,
      });
      setTrfAmount('');
      setTrfNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ট্রান্সফার ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await adjustAccountBalance(actor, {
        accountId: adjAccId || accounts[0]?.id || '',
        direction: adjDir,
        amountPaisa: bdtToPaisa(adjAmount),
        occurredAt: adjDate.length === 16 ? `${adjDate}:00+06:00` : adjDate,
        notes: adjNotes || 'সমন্বয়',
      });
      setAdjAmount('');
      setAdjNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সমন্বয় ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleMonthClose = async () => {
    if (!actor) return;
    setBusy(true);
    try {
      await closeMonthSnapshot(actor, {
        monthKey: selectedMonthKey,
        accounts,
        totalPersonalAssetsPaisa: summaries.totalPersonalAssetsPaisa,
        totalCustodialPaisa: summaries.custodialBalancePaisa,
        notes: 'মাসিক ক্লোজিং স্ন্যাপশট',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      const bkashDefault = accounts.find((a) => a.accountType === 'bkash')?.id ?? accounts[0]?.id ?? '';
      const cashDefault = accounts.find((a) => a.accountType === 'cash')?.id ?? accounts[1]?.id ?? '';
      await recordCashExchange(actor, {
        personName,
        sourceAccountId: srcAccId || bkashDefault,
        destinationAccountId: dstAccId || cashDefault,
        amountPaisa: bdtToPaisa(exAmount),
        occurredAt: exDate.length === 16 ? `${exDate}:00+06:00` : exDate,
        status: exStatus,
        reference: exRef,
        notes: exNotes,
      });
      setExAmount('');
      setExRef('');
      setExNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'এক্সচেঞ্জ ব্যর্থ।');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExchange = async () => {
    if (!actor || !deleteExchangeTarget) return;
    setDeleteBusy(true);
    setError('');
    try {
      await deleteCashExchange(actor, deleteExchangeTarget);
      setDeleteExchangeTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অ্যাকাউন্ট';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">ব্যাংক, ক্যাশ, এমএফএস ও ক্যাশ এক্সচেঞ্জ</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            অ্যাটমিক ট্রান্সফার, রিকনসিলিয়েশন, মাসিক ক্লোজিং এবং ভাবি-সাকিনা অভ্যন্তরীণ বিনিময়
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar">
          {canView('accounts') && (
            <button
              onClick={() => setTab('accounts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'accounts' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              অ্যাকাউন্ট ও ট্রান্সফার
            </button>
          )}
          {canView('cash_exchange') && (
            <button
              onClick={() => setTab('exchange')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'exchange' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              ভাবি ও সাকিনা এক্সচেঞ্জ
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'accounts' && canView('accounts') && (
        <div className="space-y-6">
          {/* Quick Opening Balance Setup Banner */}
          {canAdd('accounts') && (
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#0B5D4B] dark:text-emerald-400">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold">শুরুর প্রারম্ভিক ব্যালেন্স এন্ট্রি (কোথায় কত টাকা আছে)</h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      হিসাব শুরু করার সময় হাতে নগদ, ব্যাংক, বিকাশ, নগদ বা রকেটে কত টাকা ছিল তা এখান থেকে সরাসরি নির্ধারণ করুন
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    showOpeningSetup ? setShowOpeningSetup(false) : openOpeningBalancePanel()
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold shrink-0 w-fit"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {showOpeningSetup ? 'বন্ধ করুন' : 'প্রারম্ভিক ব্যালেন্স সেট / আপডেট করুন'}
                </button>
              </div>

              {showOpeningSetup && (
                <form onSubmit={handleSaveOpeningBalances} className="space-y-3 pt-3 border-t border-stone-100 dark:border-[#1E3A32]">
                  {openingSavedMsg && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
                      {openingSavedMsg}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {accounts.map((acc) => (
                      <div key={acc.id} className="p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32] space-y-1.5">
                        <label className="block text-xs font-semibold">
                          {acc.name}{' '}
                          <span className="font-normal text-stone-500">
                            ({ACCOUNT_TYPE_BN[acc.accountType] ?? acc.accountType})
                          </span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={openingDrafts[acc.id] ?? String(paisaToBdtNumber(acc.openingBalancePaisa))}
                          onChange={(e) =>
                            setOpeningDrafts((prev) => ({ ...prev, [acc.id]: e.target.value }))
                          }
                          placeholder="0.00"
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-sm font-numeric"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowOpeningSetup(false)}
                      className="px-4 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold"
                    >
                      বাতিল
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {busy ? 'সংরক্ষণ হচ্ছে...' : 'প্রারম্ভিক ব্যালেন্স সংরক্ষণ করুন'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Account Cards + Reconciliation Check */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {accounts.map((acc) => {
              const rec = computeAccountReconciliation(acc, movements);
              return (
                <div
                  key={acc.id}
                  className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span>{ACCOUNT_TYPE_BN[acc.accountType] ?? acc.accountType}</span>
                    {rec.isReconciled ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> হিসাব সঠিক
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold">অমিল</span>
                    )}
                  </div>
                  <div className="font-bold text-base">{acc.name}</div>
                  <div className="text-2xl font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                    {formatBDT(acc.currentBalancePaisa, useBengaliDigits)}
                  </div>
                  <div className="text-xs text-stone-500 flex justify-between pt-1 border-t border-stone-100 dark:border-[#1E3A32]">
                    <span>প্রারম্ভিক: {formatBDT(acc.openingBalancePaisa, useBengaliDigits)}</span>
                    <span>
                      লেনদেন: {useBengaliDigits ? toBengaliDigits(rec.movementCount) : rec.movementCount}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {canAdd('accounts') && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Transfer */}
              <form
                onSubmit={handleTransfer}
                className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3"
              >
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-[#0B5D4B]" />
                  অ্যাকাউন্ট ট্রান্সফার (আয়-ব্যয় প্রভাবহীন)
                </h3>
                <select
                  value={fromId || accounts[0]?.id || ''}
                  onChange={(e) => setFromId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      উৎস: {a.name}
                    </option>
                  ))}
                </select>
                <select
                  value={toId || accounts[1]?.id || ''}
                  onChange={(e) => setToId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      গন্তব্য: {a.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={trfAmount}
                  onChange={(e) => setTrfAmount(e.target.value)}
                  placeholder="পরিমাণ ৳"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
                />
                <input
                  type="datetime-local"
                  value={trfDate}
                  onChange={(e) => setTrfDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
                <input
                  type="text"
                  value={trfNotes}
                  onChange={(e) => setTrfNotes(e.target.value)}
                  placeholder="নোট (যেমন: ব্যাংক থেকে বিকাশ ক্যাশ-ইন)"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold"
                >
                  ট্রান্সফার সম্পন্ন করুন
                </button>
              </form>

              {/* Balance Adjustment */}
              <form
                onSubmit={handleAdjust}
                className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3"
              >
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-[#0B5D4B]" />
                  অ্যাকাউন্ট ব্যালেন্স সমন্বয়
                </h3>
                <select
                  value={adjAccId || accounts[0]?.id || ''}
                  onChange={(e) => setAdjAccId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={adjDir}
                    onChange={(e) => setAdjDir(e.target.value as 'credit' | 'debit')}
                    className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  >
                    <option value="credit">যোগ (+ Credit)</option>
                    <option value="debit">বিয়োগ (- Debit)</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    placeholder="পরিমাণ ৳"
                    className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                  />
                </div>
                <input
                  type="datetime-local"
                  value={adjDate}
                  onChange={(e) => setAdjDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
                <input
                  type="text"
                  required
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                  placeholder="কারণ (যেমন: ব্যাংক চার্জ বা সমন্বয়)"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 rounded-xl border border-[#0B5D4B] text-[#0B5D4B] dark:text-emerald-400 text-xs font-semibold"
                >
                  সমন্বয় সংরক্ষণ করুন
                </button>
              </form>

              {/* New Custom Account + Month Closing */}
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4">
                <form onSubmit={handleCreateAccount} className="space-y-2.5">
                  <h3 className="text-sm font-bold">নতুন ব্যাংক / কাস্টম অ্যাকাউন্ট</h3>
                  <input
                    type="text"
                    required
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    placeholder="অ্যাকাউন্টের নাম (যেমন: BRAC Bank)"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={accType}
                      onChange={(e) => setAccType(e.target.value as AccountType)}
                      className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                    >
                      <option value="bank">ব্যাংক / বাংলা QR (Bank)</option>
                      <option value="cash">হাতে নগদ (Cash)</option>
                      <option value="bkash">বিকাশ (bKash)</option>
                      <option value="nagad">নগদ (Nagad)</option>
                      <option value="rocket">রকেট (Rocket)</option>
                      <option value="custom">কাস্টম (Custom)</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={accOpening}
                      onChange={(e) => setAccOpening(e.target.value)}
                      placeholder="প্রারম্ভিক ৳"
                      className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-xl bg-stone-900 dark:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    অ্যাকাউন্ট যোগ করুন
                  </button>
                </form>

                <div className="pt-3 border-t border-stone-100 dark:border-[#1E3A32] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">মাস সমাপ্তি (Month Closing)</span>
                    <span className="text-stone-500">{formatMonthLabelBn(selectedMonthKey)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleMonthClose}
                    disabled={busy}
                    className="w-full py-2 rounded-xl border border-stone-300 dark:border-[#1E3A32] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" /> {formatMonthLabelBn(selectedMonthKey)} ক্লোজিং স্ন্যাপশট সংরক্ষণ
                  </button>
                  {monthlyClosings.length > 0 && (
                    <div className="text-xs text-stone-500">
                      সর্বশেষ ক্লোজিং: {monthlyClosings[monthlyClosings.length - 1].monthKey}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Recent Account Movements */}
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold">সাম্প্রতিক অ্যাকাউন্ট লেনদেন ও অডিট তালিকা</h3>
            {sortedMovements.length === 0 ? (
              <p className="text-xs text-stone-400 py-4">কোনো অ্যাকাউন্ট লেনদেন নেই।</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-stone-500">
                      <th className="py-2">তারিখ ও সময়</th>
                      <th className="py-2">অ্যাকাউন্ট</th>
                      <th className="py-2">বিবরণ</th>
                      <th className="py-2 text-right">পরিমাণ</th>
                      <th className="py-2 text-right">পরবর্তী স্থিতি</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                    {sortedMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 text-stone-500 whitespace-nowrap">
                          {formatDateTimeBn(m.occurredAt, useBengaliDigits)}
                        </td>
                        <td className="py-2 font-semibold">{getAccountName(m.accountId)}</td>
                        <td className="py-2">{m.description}</td>
                        <td
                          className={`py-2 text-right font-numeric font-bold ${
                            m.direction === 'credit'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {m.direction === 'credit' ? '+' : '-'}
                          {formatBDT(m.amountPaisa, useBengaliDigits)}
                        </td>
                        <td className="py-2 text-right font-numeric">
                          {formatBDT(m.balanceAfterPaisa, useBengaliDigits)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'exchange' && canView('cash_exchange') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canAdd('cash_exchange') && (
            <form
              onSubmit={handleRecordExchange}
              className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
            >
              <h2 className="text-sm font-bold">ভাবি ও সাকিনা ক্যাশ এক্সচেঞ্জ</h2>
              <p className="text-xs text-stone-500">
                উদাহরণ: বিকাশে +৳৫,০০০ প্রাপ্ত এবং নগদ -৳৫,০০০ প্রদান। এটি আয় বা ব্যয় নয়।
              </p>
              <input
                type="text"
                required
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                placeholder="ব্যক্তির নাম (ভাবি / সাকিনা)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <div>
                <label className="block text-xs text-stone-500 mb-1">যে অ্যাকাউন্টে টাকা এসেছে (+ Credit)</label>
                <select
                  value={srcAccId || accounts.find((a) => a.accountType === 'bkash')?.id || accounts[0]?.id || ''}
                  onChange={(e) => setSrcAccId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">যে অ্যাকাউন্ট থেকে নগদ দিয়েছেন (- Debit)</label>
                <select
                  value={dstAccId || accounts.find((a) => a.accountType === 'cash')?.id || accounts[1]?.id || ''}
                  onChange={(e) => setDstAccId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={exAmount}
                onChange={(e) => setExAmount(e.target.value)}
                placeholder="পরিমাণ (BDT ৳)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={exStatus}
                  onChange={(e) => setExStatus(e.target.value as 'COMPLETED' | 'PENDING')}
                  className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  <option value="COMPLETED">সম্পন্ন (Completed)</option>
                  <option value="PENDING">বকেয়া (Pending)</option>
                </select>
                <input
                  type="text"
                  value={exRef}
                  onChange={(e) => setExRef(e.target.value)}
                  placeholder="রেফারেন্স"
                  className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
              </div>
              <input
                type="datetime-local"
                value={exDate}
                onChange={(e) => setExDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
              />
              <input
                type="text"
                value={exNotes}
                onChange={(e) => setExNotes(e.target.value)}
                placeholder="নোট"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#0B5D4B] text-white text-sm font-semibold"
              >
                এক্সচেঞ্জ সংরক্ষণ
              </button>
            </form>
          )}

          <div className={`${canAdd('cash_exchange') ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3`}>
            <h3 className="text-sm font-bold">ক্যাশ এক্সচেঞ্জ ইতিহাস</h3>
            {sortedExchanges.length === 0 ? (
              <p className="text-xs text-stone-400 py-8 text-center">কোনো ক্যাশ এক্সচেঞ্জ রেকর্ড নেই।</p>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-[#182E27] text-xs sm:text-sm">
                {sortedExchanges.map((ex) => (
                  <div key={ex.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">
                        {ex.personName} · {formatDateTimeBn(ex.occurredAt, useBengaliDigits)}
                      </div>
                      <div className="text-xs text-stone-500">
                        +{getAccountName(ex.sourceAccountId)} / -{getAccountName(ex.destinationAccountId)}
                        {ex.reference ? ` · রেফ: ${ex.reference}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-numeric font-bold text-[#0B5D4B] dark:text-emerald-400">
                        {formatBDT(ex.amountPaisa, useBengaliDigits)}
                      </span>
                      {ex.status === 'COMPLETED' ? (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          সম্পন্ন
                        </span>
                      ) : (
                        <button
                          onClick={() => actor && completePendingCashExchange(actor, ex)}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                        >
                          নিষ্পত্তি করুন
                        </button>
                      )}
                      {canDelete('cash_exchange') && (
                        <button
                          type="button"
                          onClick={() => setDeleteExchangeTarget(ex)}
                          className="p-1 text-stone-400 hover:text-red-600"
                          title="ভুল ক্যাশ এক্সচেঞ্জ মুছুন"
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
      )}

      <ConfirmActionModal
        open={Boolean(deleteExchangeTarget)}
        title="ক্যাশ এক্সচেঞ্জ এন্ট্রিটি মুছে ফেলবেন?"
        description="এটি মুছে ফেললে সংশ্লিষ্ট উভয় অ্যাকাউন্টের ব্যালেন্স স্বয়ংক্রিয়ভাবে আগের অবস্থায় ফিরে আসবে।"
        details={
          deleteExchangeTarget
            ? `${deleteExchangeTarget.personName} · ${formatDateTimeBn(
                deleteExchangeTarget.occurredAt,
                useBengaliDigits
              )} · ${formatBDT(deleteExchangeTarget.amountPaisa, useBengaliDigits)}`
            : undefined
        }
        busy={deleteBusy}
        onConfirm={handleDeleteExchange}
        onClose={() => !deleteBusy && setDeleteExchangeTarget(null)}
      />
    </div>
  );
}
