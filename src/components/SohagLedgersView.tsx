import React, { useMemo, useState } from 'react';
import { CheckCircle2, CornerUpLeft, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { ConfirmActionModal } from './ConfirmActionModal.tsx';
import {
  bdtToPaisa,
  computeCustodialSummary,
  formatBDT,
  formatDateTimeBn,
  getDhakaNowIso,
} from '../lib/money.ts';
import {
  addDirectFundExpense,
  createDirectFund,
  deleteCustodialEntry,
  deleteDirectFund,
  recordCustodialEntry,
  settleDirectFundRetainSurplus,
  settleDirectFundReturnToSohag,
} from '../lib/ledgerService.ts';
import { DIRECT_FUND_CATEGORIES } from '../lib/seedData.ts';
import type { CustodialEntry, CustodialEntryType, DirectFund } from '../types/accounting.ts';

const CUSTODIAL_TYPE_BN: Record<CustodialEntryType, string> = {
  opening: 'প্রারম্ভিক ব্যালেন্স',
  deposit: 'আমানত জমা (ব্যাংক +)',
  withdrawal: 'উত্তোলন / ফেরত (ব্যাংক -)',
  payment_on_behalf: 'তাঁর পক্ষে পেমেন্ট (ব্যাংক -)',
  transfer: 'বাইরে পাঠানো / ট্রান্সফার (ব্যাংক -)',
};

export function SohagLedgersView() {
  const {
    firebaseUser,
    profile,
    accounts,
    directFunds,
    custodialEntries,
    useBengaliDigits,
    canView,
    canAdd,
    canDelete,
  } = useHisab();

  const [tab, setTab] = useState<'direct' | 'custodial'>(
    canView('direct_funds') ? 'direct' : 'custodial'
  );

  // Direct Fund creation
  const [dfCategory, setDfCategory] = useState(DIRECT_FUND_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [dfPurpose, setDfPurpose] = useState('');
  const [dfAmount, setDfAmount] = useState('');
  const [dfAccountId, setDfAccountId] = useState('');
  const [dfDate, setDfDate] = useState(() => getDhakaNowIso().slice(0, 16));

  // Direct Fund Expense inline
  const [activeFundId, setActiveFundId] = useState<string>('');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAccountId, setExpAccountId] = useState('');
  const [expDate, setExpDate] = useState(() => getDhakaNowIso().slice(0, 16));

  // Custodial entry
  const [custType, setCustType] = useState<CustodialEntryType>('deposit');
  const [custAmount, setCustAmount] = useState('');
  const [custAccountId, setCustAccountId] = useState('');
  const [custAffectAccount, setCustAffectAccount] = useState(true);
  const [custRecipient, setCustRecipient] = useState('');
  const [custMethod, setCustMethod] = useState('Bank Transfer');
  const [custRef, setCustRef] = useState('');
  const [custDate, setCustDate] = useState(() => getDhakaNowIso().slice(0, 16));
  const [custNotes, setCustNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'fund'; fund: DirectFund } | { kind: 'custodial'; entry: CustodialEntry } | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const custodialSummary = useMemo(
    () => computeCustodialSummary(custodialEntries),
    [custodialEntries]
  );

  const sortedFunds = useMemo(
    () => [...directFunds].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
    [directFunds]
  );

  const sortedCustodial = useMemo(
    () => [...custodialEntries].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [custodialEntries]
  );

  const handleCreateFund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('direct_funds')) return;
    setError('');
    setBusy(true);
    try {
      const cat = dfCategory === '__custom__' ? customCategory.trim() : dfCategory;
      await createDirectFund(actor, {
        category: cat || 'অন্যান্য',
        purpose: dfPurpose,
        amountReceivedPaisa: bdtToPaisa(dfAmount),
        receivingAccountId: dfAccountId || accounts[0]?.id || '',
        receivedAt: dfDate.length === 16 ? `${dfDate}:00+06:00` : dfDate,
      });
      setDfPurpose('');
      setDfAmount('');
      setCustomCategory('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ত্রুটি ঘটেছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFundExpense = async (e: React.FormEvent, fundId: string) => {
    e.preventDefault();
    if (!actor || !canAdd('direct_funds')) return;
    setError('');
    setBusy(true);
    try {
      await addDirectFundExpense(actor, {
        fundId,
        amountPaisa: bdtToPaisa(expAmount),
        occurredAt: expDate.length === 16 ? `${expDate}:00+06:00` : expDate,
        accountId: expAccountId || accounts[0]?.id || '',
        description: expDesc,
      });
      setExpAmount('');
      setExpDesc('');
      setActiveFundId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'খরচ যোগ ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleRetainSurplus = async (fundId: string) => {
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await settleDirectFundRetainSurplus(actor, fundId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'উদ্বৃত্ত সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleReturnFund = async (fundId: string, defaultAccId: string) => {
    if (!actor) return;
    setError('');
    setBusy(true);
    try {
      await settleDirectFundReturnToSohag(actor, {
        fundId,
        refundAccountId: defaultAccId || accounts[0]?.id || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ফেরত প্রদান ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCustodial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('custodial')) return;
    setError('');
    setBusy(true);
    try {
      await recordCustodialEntry(actor, {
        entryType: custType,
        amountPaisa: bdtToPaisa(custAmount),
        accountId: custAccountId || accounts.find((a) => a.accountType === 'bank')?.id || accounts[0]?.id || '',
        recipient: custRecipient,
        paymentMethod: custMethod,
        reference: custRef,
        occurredAt: custDate.length === 16 ? `${custDate}:00+06:00` : custDate,
        notes: custNotes,
        affectAccountBalance: custType === 'opening' ? custAffectAccount : true,
      });
      setCustAmount('');
      setCustRecipient('');
      setCustRef('');
      setCustNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'কাস্টোডিয়াল এন্ট্রি ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!actor || !deleteTarget) return;
    setDeleteBusy(true);
    setError('');
    try {
      if (deleteTarget.kind === 'fund') {
        await deleteDirectFund(actor, deleteTarget.fund);
      } else {
        await deleteCustodialEntry(actor, deleteTarget.entry);
      }
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অ্যাকাউন্ট';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">সোহাগ ভাই ডিরেক্ট ফান্ড ও কাস্টোডিয়াল ব্যালেন্স</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            বাজার বিল ও ব্যক্তিগত আয় থেকে সম্পূর্ণ আলাদা · ডিরেক্ট ফান্ডের উদ্বৃত্ত রাখলে স্বয়ংক্রিয়ভাবে ব্যক্তিগত আয় হিসেবে নথিভুক্ত হয়
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar">
          {canView('direct_funds') && (
            <button
              onClick={() => setTab('direct')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'direct' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              ডিরেক্ট ফান্ড
            </button>
          )}
          {canView('custodial') && (
            <button
              onClick={() => setTab('custodial')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'custodial' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              কাস্টোডিয়াল ব্যালেন্স
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* TAB 1: DIRECT FUNDS */}
      {tab === 'direct' && canView('direct_funds') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canAdd('direct_funds') && (
            <form
              onSubmit={handleCreateFund}
              className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
            >
              <h2 className="text-sm font-bold">নতুন ডিরেক্ট ফান্ড গ্রহণ</h2>
              <p className="text-xs text-stone-500">
                প্রাপ্ত ফান্ড সরাসরি ব্যক্তিগত আয় হিসেবে গণ্য হয় না; নিষ্পত্তির পর উদ্বৃত্ত রেখে দিলে আয় হিসেবে যোগ হয়।
              </p>
              <select
                value={dfCategory}
                onChange={(e) => setDfCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {DIRECT_FUND_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__custom__">কাস্টম ক্যাটাগরি...</option>
              </select>
              {dfCategory === '__custom__' && (
                <input
                  type="text"
                  required
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="কাস্টম ক্যাটাগরির নাম"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
              )}
              <input
                type="text"
                required
                value={dfPurpose}
                onChange={(e) => setDfPurpose(e.target.value)}
                placeholder="উদ্দেশ্য (যেমন: ফাইয়াজের ফল বাজেট)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={dfAmount}
                onChange={(e) => setDfAmount(e.target.value)}
                placeholder="প্রাপ্ত অর্থ (BDT ৳)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
              />
              <select
                value={dfAccountId || accounts[0]?.id || ''}
                onChange={(e) => setDfAccountId(e.target.value)}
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
                value={dfDate}
                onChange={(e) => setDfDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#0B5D4B] text-white text-sm font-semibold"
              >
                ফান্ড রেকর্ড করুন
              </button>
            </form>
          )}

          <div className={`${canAdd('direct_funds') ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
            {sortedFunds.length === 0 ? (
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-10 text-center text-sm text-stone-400">
                এখনো কোনো ডিরেক্ট ফান্ড তৈরি করা হয়নি।
              </div>
            ) : (
              sortedFunds.map((f) => (
                <div
                  key={f.id}
                  className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-stone-500">
                        {f.category} · {formatDateTimeBn(f.receivedAt, useBengaliDigits)} · {getAccountName(f.receivingAccountId)}
                      </div>
                      <h3 className="text-base font-bold">{f.purpose}</h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-bold">
                      {f.status === 'ACTIVE' && (
                        <span className="text-amber-700 dark:text-[#F2A93B]">সক্রিয়</span>
                      )}
                      {f.status === 'SETTLED_RETAINED' && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          উদ্বৃত্ত ব্যক্তিগত আয়ে যুক্ত ({formatBDT(f.retainedSurplusPaisa, useBengaliDigits)})
                        </span>
                      )}
                      {f.status === 'SETTLED_RETURNED' && (
                        <span className="text-stone-500">ফেরত প্রদান সম্পন্ন</span>
                      )}
                      {canDelete('direct_funds') && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ kind: 'fund', fund: f })}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-red-600"
                          title="ভুল ডিরেক্ট ফান্ড মুছুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411]">
                    <div>
                      <div className="text-stone-500">প্রাপ্ত বাজেট</div>
                      <div className="font-numeric font-bold text-sm">
                        {formatBDT(f.amountReceivedPaisa, useBengaliDigits)}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-500">মোট খরচ</div>
                      <div className="font-numeric font-bold text-sm text-rose-700 dark:text-rose-400">
                        {formatBDT(f.amountSpentPaisa, useBengaliDigits)}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-500">ফেরত</div>
                      <div className="font-numeric font-bold text-sm">
                        {formatBDT(f.refundsPaisa, useBengaliDigits)}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-500">অবশিষ্ট</div>
                      <div className="font-numeric font-bold text-sm text-[#0B5D4B] dark:text-emerald-400">
                        {formatBDT(f.remainingPaisa, useBengaliDigits)}
                      </div>
                    </div>
                  </div>

                  {f.expenses.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-stone-500">খরচের বিবরণ</div>
                      {f.expenses.map((ex) => (
                        <div key={ex.id} className="flex justify-between text-xs border-b border-stone-100 dark:border-[#182E27] py-1">
                          <span>
                            {formatDateTimeBn(ex.occurredAt, useBengaliDigits)} — {ex.description}
                          </span>
                          <span className="font-numeric font-semibold">
                            {formatBDT(ex.amountPaisa, useBengaliDigits)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {f.status === 'ACTIVE' && canAdd('direct_funds') && (
                    <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-[#1E3A32]">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveFundId(activeFundId === f.id ? '' : f.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold"
                        >
                          <Plus className="w-3.5 h-3.5" /> খরচ যোগ করুন
                        </button>
                        {f.remainingPaisa > 0 && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRetainSurplus(f.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              কাজ শেষ — অবশিষ্ট {formatBDT(f.remainingPaisa, useBengaliDigits)} নিজের আয় হিসেবে রাখুন
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleReturnFund(f.id, f.receivingAccountId)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-600 text-amber-700 dark:text-[#F2A93B] text-xs font-semibold"
                            >
                              <CornerUpLeft className="w-3.5 h-3.5" />
                              সোহাগ ভাইকে ফেরত দিন
                            </button>
                          </>
                        )}
                      </div>

                      {activeFundId === f.id && (
                        <form
                          onSubmit={(e) => handleAddFundExpense(e, f.id)}
                          className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2"
                        >
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={expAmount}
                            onChange={(e) => setExpAmount(e.target.value)}
                            placeholder="খরচ ৳"
                            className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                          />
                          <input
                            type="text"
                            required
                            value={expDesc}
                            onChange={(e) => setExpDesc(e.target.value)}
                            placeholder="বিবরণ (যেমন: ফল ক্রয়)"
                            className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                          />
                          <select
                            value={expAccountId || f.receivingAccountId}
                            onChange={(e) => setExpAccountId(e.target.value)}
                            className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                          >
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="datetime-local"
                            value={expDate}
                            onChange={(e) => setExpDate(e.target.value)}
                            className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="py-2 px-3 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold"
                          >
                            খরচ সংরক্ষণ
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

      {/* TAB 2: CUSTODIAL BALANCE */}
      {tab === 'custodial' && canView('custodial') && (
        <div className="space-y-6">
          <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-2xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-[#F2A93B] shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-bold">কাস্টোডিয়াল ব্যালেন্স পৃথকীকরণ নীতি</div>
              <p>
                সোহাগ ভাইয়ের ব্যালেন্সে যা যুক্ত হবে বা বের হবে তা একান্তই ভাইয়ের হিসাব (আপনার ব্যক্তিগত আয় বা নিট সম্পদ নয়)। তবে টাকা আপনার ব্যাংক বা নির্বাচিত অ্যাকাউন্টেই জমা/সমন্বিত থাকবে এবং নিচের টেবিলে ভাইয়ের গচ্ছিত ও আপনার নিজস্ব অর্থ আলাদাভাবে দেখাবে।
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {canAdd('custodial') && (
              <form
                onSubmit={handleAddCustodial}
                className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
              >
                <h2 className="text-sm font-bold">কাস্টোডিয়াল লেনদেন এন্ট্রি</h2>
                <select
                  value={custType}
                  onChange={(e) => setCustType(e.target.value as CustodialEntryType)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                >
                  <option value="deposit">নতুন আমানত জমা (ব্যাংকে জমা +)</option>
                  <option value="opening">প্রারম্ভিক ব্যালেন্স (শুরুর গচ্ছিত)</option>
                  <option value="withdrawal">উত্তোলন / ফেরত (ব্যাংক থেকে বাদ -)</option>
                  <option value="payment_on_behalf">তাঁর পক্ষে পেমেন্ট (ব্যাংক থেকে বাদ -)</option>
                  <option value="transfer">বাইরে পাঠানো / ট্রান্সফার (ব্যাংক থেকে বাদ -)</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={custAmount}
                  onChange={(e) => setCustAmount(e.target.value)}
                  placeholder="পরিমাণ (BDT ৳)"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
                />
                <select
                  value={custAccountId || accounts.find((a) => a.accountType === 'bank')?.id || accounts[0]?.id || ''}
                  onChange={(e) => setCustAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                {custType === 'opening' && (
                  <label className="flex items-start gap-2 text-xs text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-[#0B1411] p-2.5 rounded-lg border border-stone-200 dark:border-[#1E3A32]">
                    <input
                      type="checkbox"
                      checked={custAffectAccount}
                      onChange={(e) => setCustAffectAccount(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      ব্যাংক/অ্যাকাউন্টের বর্তমান ব্যালেন্সেও যোগ করুন (ব্যাংকের শুরুর ব্যালেন্সে ভাইয়ের টাকা আগে থেকেই ধরা থাকলে আনচেক রাখুন)
                    </span>
                  </label>
                )}
                <input
                  type="text"
                  value={custRecipient}
                  onChange={(e) => setCustRecipient(e.target.value)}
                  placeholder="প্রাপক (যদি তাঁর পক্ষে পেমেন্ট হয়)"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={custMethod}
                    onChange={(e) => setCustMethod(e.target.value)}
                    placeholder="পেমেন্ট মাধ্যম"
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                  <input
                    type="text"
                    value={custRef}
                    onChange={(e) => setCustRef(e.target.value)}
                    placeholder="রেফারেন্স"
                    className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                </div>
                <input
                  type="datetime-local"
                  value={custDate}
                  onChange={(e) => setCustDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
                <input
                  type="text"
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  placeholder="বিস্তারিত নোট"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-[#0B5D4B] text-white text-sm font-semibold"
                >
                  কাস্টোডিয়াল এন্ট্রি সংরক্ষণ
                </button>
              </form>
            )}

            <div className={`${canAdd('custodial') ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">ব্যাংক ও অ্যাকাউন্ট রিকনসিলিয়েশন (সোহাগ ভাই বনাম নিজস্ব)</h3>
                  <div className="font-numeric font-bold text-amber-700 dark:text-[#F2A93B]">
                    মোট কাস্টোডিয়াল: {formatBDT(custodialSummary.totalCustodialPaisa, useBengaliDigits)}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-xs text-stone-500">
                        <th className="py-2">অ্যাকাউন্ট</th>
                        <th className="py-2 text-right">মোট স্থিতি</th>
                        <th className="py-2 text-right">সোহাগ ভাইয়ের গচ্ছিত</th>
                        <th className="py-2 text-right">নিজস্ব অর্থ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                      {accounts.map((acc) => {
                        const custBal = custodialSummary.byAccountPaisa[acc.id] ?? 0;
                        const ownBal = acc.currentBalancePaisa - custBal;
                        return (
                          <tr key={acc.id}>
                            <td className="py-2.5 font-semibold">{acc.name}</td>
                            <td className="py-2.5 text-right font-numeric">
                              {formatBDT(acc.currentBalancePaisa, useBengaliDigits)}
                            </td>
                            <td className="py-2.5 text-right font-numeric text-amber-700 dark:text-[#F2A93B]">
                              {formatBDT(custBal, useBengaliDigits)}
                            </td>
                            <td className="py-2.5 text-right font-numeric font-bold text-emerald-700 dark:text-emerald-400">
                              {formatBDT(ownBal, useBengaliDigits)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold">কাস্টোডিয়াল খতিয়ান তালিকা</h3>
                {sortedCustodial.length === 0 ? (
                  <p className="text-xs text-stone-400 py-6 text-center">কোনো কাস্টোডিয়াল লেনদেন নেই।</p>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-[#182E27] text-xs sm:text-sm">
                    {sortedCustodial.map((e) => {
                      const isCredit = e.entryType === 'opening' || e.entryType === 'deposit';
                      return (
                        <div key={e.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold">
                              {formatDateTimeBn(e.occurredAt, useBengaliDigits)} · {CUSTODIAL_TYPE_BN[e.entryType] ?? e.entryType} ·{' '}
                              {getAccountName(e.accountId)}
                            </div>
                            <div className="text-xs text-stone-500 truncate">
                              {e.recipient ? `প্রাপক: ${e.recipient} · ` : ''}
                              {e.reference ? `রেফ: ${e.reference} · ` : ''}
                              {e.notes}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-numeric font-bold ${
                                isCredit ? 'text-amber-700 dark:text-[#F2A93B]' : 'text-stone-700 dark:text-stone-300'
                              }`}
                            >
                              {isCredit ? '+' : '-'}
                              {formatBDT(e.amountPaisa, useBengaliDigits)}
                            </span>
                            {canDelete('custodial') && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'custodial', entry: e })}
                                className="p-1 text-stone-400 hover:text-red-600"
                                title="ভুল এন্ট্রি মুছুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'fund'
            ? 'ডিরেক্ট ফান্ডটি স্থায়ীভাবে মুছবেন?'
            : 'কাস্টোডিয়াল এন্ট্রিটি মুছে ফেলবেন?'
        }
        description={
          deleteTarget?.kind === 'fund'
            ? 'এই ফান্ডের সকল অ্যাকাউন্ট লেনদেন (ও উদ্বৃত্ত আয়ে যুক্ত থাকলে সেটিও) সমন্বয় করে পূর্বের অবস্থায় ফিরিয়ে নেওয়া হবে।'
            : 'এন্ট্রিটি মুছে ফেললে সংশ্লিষ্ট ব্যাংক/অ্যাকাউন্ট ব্যালেন্স স্বয়ংক্রিয়ভাবে সমন্বয় হবে।'
        }
        details={
          deleteTarget?.kind === 'fund'
            ? `${deleteTarget.fund.purpose} · প্রাপ্ত ${formatBDT(
                deleteTarget.fund.amountReceivedPaisa,
                useBengaliDigits
              )}`
            : deleteTarget?.kind === 'custodial'
            ? `${formatDateTimeBn(deleteTarget.entry.occurredAt, useBengaliDigits)} · ${
                CUSTODIAL_TYPE_BN[deleteTarget.entry.entryType]
              } · ${formatBDT(deleteTarget.entry.amountPaisa, useBengaliDigits)}`
            : undefined
        }
        busy={deleteBusy}
        onConfirm={handleConfirmDelete}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
      />
    </div>
  );
}
