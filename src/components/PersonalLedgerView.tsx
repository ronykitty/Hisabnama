import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, FolderPlus, CheckCircle2, Trash2 } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { ConfirmActionModal } from './ConfirmActionModal.tsx';
import {
  bdtToPaisa,
  computeIncomeVsExpenseSummary,
  formatBDT,
  formatDateTimeBn,
  getDhakaNowIso,
} from '../lib/money.ts';
import {
  createCustomCategory,
  createPersonalTransaction,
  deletePersonalTransaction,
  reversePersonalTransaction,
} from '../lib/ledgerService.ts';
import type { PersonalTransaction } from '../types/accounting.ts';

export function PersonalLedgerView() {
  const {
    firebaseUser,
    profile,
    accounts,
    categories,
    personalTransactions,
    selectedMonthKey,
    useBengaliDigits,
    canAdd,
    canDelete,
  } = useHisab();

  const [tab, setTab] = useState<'all' | 'income' | 'expense'>('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>(selectedMonthKey);
  const [showAllMonths, setShowAllMonths] = useState(false);

  // Entry form
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [amount, setAmount] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => getDhakaNowIso().slice(0, 16));
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [sourceOrPayer, setSourceOrPayer] = useState('');
  const [location, setLocation] = useState('');
  const [beneficiary, setBeneficiary] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Custom Category Modal inline
  const [showCatForm, setShowCatForm] = useState(false);
  const [newCatKind, setNewCatKind] = useState<'expense' | 'income'>('income');
  const [newCatName, setNewCatName] = useState('');
  const [newCatNameBn, setNewCatNameBn] = useState('');
  const [newCatParentId, setNewCatParentId] = useState('');

  // Confirm delete / reverse modal
  const [confirmAction, setConfirmAction] = useState<{
    mode: 'delete' | 'reverse';
    tx: PersonalTransaction;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const parentCategories = useMemo(
    () => categories.filter((c) => c.kind === entryType && !c.parentId && c.isActive),
    [categories, entryType]
  );

  const subCategories = useMemo(
    () => categories.filter((c) => c.parentId === (categoryId || parentCategories[0]?.id) && c.isActive),
    [categories, categoryId, parentCategories]
  );

  const allExpenseParents = useMemo(
    () => categories.filter((c) => c.kind === 'expense' && !c.parentId && c.isActive),
    [categories]
  );

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return personalTransactions
      .filter((t) => {
        if (tab !== 'all' && t.type !== tab) return false;
        if (!showAllMonths && t.monthKey !== monthFilter) return false;
        if (!q) return true;
        return (
          t.categoryName.toLowerCase().includes(q) ||
          (t.subcategoryName ?? '').toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.sourceOrPayer ?? '').toLowerCase().includes(q) ||
          (t.location ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [personalTransactions, tab, showAllMonths, monthFilter, search]);

  const summary = useMemo(
    () =>
      computeIncomeVsExpenseSummary(
        personalTransactions,
        showAllMonths ? undefined : monthFilter
      ),
    [personalTransactions, showAllMonths, monthFilter]
  );

  const reversedIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of personalTransactions) {
      if (t.isReversal && t.reversesTransactionId) {
        set.add(t.reversesTransactionId);
      }
    }
    return set;
  }, [personalTransactions]);

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('personal')) return;
    setError('');
    setSubmitting(true);
    try {
      const amountPaisa = bdtToPaisa(amount);
      if (amountPaisa <= 0) throw new Error('সঠিক পরিমাণ লিখুন।');
      const chosenCat = parentCategories.find((c) => c.id === categoryId) ?? parentCategories[0];
      if (!chosenCat) throw new Error('ক্যাটাগরি নির্বাচন করুন।');
      const chosenSub = subCategories.find((s) => s.id === subcategoryId);
      const acctId = accountId || accounts[0]?.id || '';
      if (!acctId) throw new Error('অ্যাকাউন্ট নির্বাচন করুন।');
      const iso = occurredAt.length === 16 ? `${occurredAt}:00+06:00` : occurredAt;

      await createPersonalTransaction(actor, {
        type: entryType,
        amountPaisa,
        occurredAt: iso,
        categoryId: chosenCat.id,
        categoryName: chosenCat.nameBn || chosenCat.name,
        subcategoryId: chosenSub?.id,
        subcategoryName: chosenSub?.nameBn || chosenSub?.name,
        accountId: acctId,
        description: description.trim() || chosenCat.nameBn,
        sourceOrPayer: entryType === 'income' ? sourceOrPayer : undefined,
        location: entryType === 'expense' ? location : undefined,
        beneficiary: entryType === 'expense' ? beneficiary : undefined,
        attachmentName: attachmentName.trim() || undefined,
      });

      setAmount('');
      setDescription('');
      setSourceOrPayer('');
      setLocation('');
      setBeneficiary('');
      setAttachmentName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !newCatName.trim()) return;
    setSubmitting(true);
    try {
      await createCustomCategory(actor, {
        kind: newCatKind,
        name: newCatName.trim(),
        nameBn: newCatNameBn.trim() || newCatName.trim(),
        parentId: newCatKind === 'expense' && newCatParentId ? newCatParentId : undefined,
      });
      setNewCatName('');
      setNewCatNameBn('');
      setNewCatParentId('');
      setShowCatForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAction = async (reason?: string) => {
    if (!actor || !confirmAction) return;
    setConfirmBusy(true);
    setError('');
    try {
      if (confirmAction.mode === 'delete') {
        await deletePersonalTransaction(actor, confirmAction.tx);
      } else {
        await reversePersonalTransaction(
          actor,
          confirmAction.tx,
          reason || 'ব্যবহারকারী কর্তৃক সংশোধনী রিভার্সাল'
        );
      }
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অজানা অ্যাকাউন্ট';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">ব্যক্তিগত আয় ও ব্যয় লেজার</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            কাস্টম ক্যাটাগরি স্থায়ীভাবে সংরক্ষিত হয় · ডিরেক্ট ফান্ড উদ্বৃত্ত সবুজ সূচকসহ প্রদর্শিত
          </p>
        </div>
        {canAdd('personal') && (
          <button
            onClick={() => setShowCatForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-[#172D26]"
          >
            <FolderPlus className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
            নতুন কাস্টম ক্যাটাগরি
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400">মোট ব্যক্তিগত আয়</div>
          <div className="text-xl font-bold font-numeric text-emerald-700 dark:text-emerald-400 mt-1">
            {formatBDT(summary.totalIncomePaisa, useBengaliDigits)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400">মোট ব্যক্তিগত ব্যয়</div>
          <div className="text-xl font-bold font-numeric text-rose-700 dark:text-rose-400 mt-1">
            {formatBDT(summary.totalExpensePaisa, useBengaliDigits)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500 dark:text-stone-400">নিট ব্যালেন্স (আয় − ব্যয়)</div>
          <div
            className={`text-xl font-bold font-numeric mt-1 ${
              summary.status === 'surplus'
                ? 'text-emerald-700 dark:text-emerald-400'
                : summary.status === 'deficit'
                ? 'text-red-700 dark:text-red-400'
                : 'text-stone-700 dark:text-stone-300'
            }`}
          >
            {formatBDT(summary.netBalancePaisa, useBengaliDigits)} ·{' '}
            <span className="text-xs font-medium">
              {summary.status === 'surplus' ? 'উদ্বৃত্ত' : summary.status === 'deficit' ? 'ঘাটতি' : 'সমান'}
            </span>
          </div>
        </div>
      </div>

      {/* Custom Category Form */}
      {showCatForm && (
        <form
          onSubmit={handleCreateCategory}
          className="bg-white dark:bg-[#10211C] border border-[#0B5D4B]/40 rounded-2xl p-5 space-y-4"
        >
          <h3 className="text-sm font-bold">নতুন কাস্টম ক্যাটাগরি বা সাব-ক্যাটাগরি যোগ করুন</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={newCatKind}
              onChange={(e) => setNewCatKind(e.target.value as 'income' | 'expense')}
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            >
              <option value="income">আয় ক্যাটাগরি (Income)</option>
              <option value="expense">ব্যয় ক্যাটাগরি (Expense)</option>
            </select>
            <input
              type="text"
              required
              value={newCatNameBn}
              onChange={(e) => setNewCatNameBn(e.target.value)}
              placeholder="বাংলা নাম (যেমন: রয়্যালটি আয়)"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="English Name (e.g. Royalty Income)"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
            {newCatKind === 'expense' && (
              <select
                value={newCatParentId}
                onChange={(e) => setNewCatParentId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                <option value="">মূল ক্যাটাগরি হিসেবে তৈরি করুন</option>
                {allExpenseParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    সাব-ক্যাটাগরি: {p.nameBn}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCatForm(false)}
              className="px-3 py-1.5 rounded-lg text-xs border border-stone-200 dark:border-[#1E3A32]"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#0B5D4B] text-white"
            >
              স্থায়ীভাবে সংরক্ষণ করুন
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Add Transaction Form */}
        {canAdd('personal') && (
          <form
            onSubmit={handleAddTransaction}
            className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4 h-fit"
          >
            <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-[#0B1411] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setEntryType('expense');
                  setCategoryId('');
                  setSubcategoryId('');
                }}
                className={`py-2 rounded-lg text-xs font-semibold ${
                  entryType === 'expense'
                    ? 'bg-rose-700 text-white'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                ব্যক্তিগত ব্যয়
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryType('income');
                  setCategoryId('');
                  setSubcategoryId('');
                }}
                className={`py-2 rounded-lg text-xs font-semibold ${
                  entryType === 'income'
                    ? 'bg-[#0B5D4B] text-white'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                ব্যক্তিগত আয়
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">পরিমাণ (BDT ৳) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">তারিখ ও সময় *</label>
              <input
                type="datetime-local"
                required
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">ক্যাটাগরি *</label>
              <select
                value={categoryId || parentCategories[0]?.id || ''}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubcategoryId('');
                }}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {parentCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameBn} ({c.name})
                  </option>
                ))}
              </select>
            </div>

            {subCategories.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1">সাব-ক্যাটাগরি</label>
                <select
                  value={subcategoryId}
                  onChange={(e) => setSubcategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                >
                  <option value="">নির্বাচন করুন (ঐচ্ছিক)</option>
                  {subCategories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameBn}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">অ্যাকাউন্ট *</label>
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
            </div>

            {entryType === 'income' ? (
              <div>
                <label className="block text-xs font-medium mb-1">আয়ের উৎস / প্রদানকারী</label>
                <input
                  type="text"
                  value={sourceOrPayer}
                  onChange={(e) => setSourceOrPayer(e.target.value)}
                  placeholder="যেমন: আপওয়ার্ক / ক্লায়েন্ট / কোম্পানি"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">অবস্থান (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="রমনা / ঢাকা"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">যার জন্য খরচ / প্রাপক</label>
                  <input
                    type="text"
                    value={beneficiary}
                    onChange={(e) => setBeneficiary(e.target.value)}
                    placeholder="যেমন: ভাই / নিজের"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">বিবরণ</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="লেনদেনের বিস্তারিত"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">রসিদ রেফারেন্স (ঐচ্ছিক)</label>
              <input
                type="text"
                value={attachmentName}
                onChange={(e) => setAttachmentName(e.target.value)}
                placeholder="ভাউচার নং বা ফাইলের নাম"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'লেনদেন সংরক্ষণ করুন'}
            </button>
          </form>
        )}

        {/* Right: Ledger Table */}
        <div
          className={`${
            canAdd('personal') ? 'lg:col-span-8' : 'lg:col-span-12'
          } bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#0B1411] rounded-xl w-fit">
              {[
                { id: 'all', label: 'সকল' },
                { id: 'income', label: 'আয়' },
                { id: 'expense', label: 'ব্যয়' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    tab === t.id
                      ? 'bg-white dark:bg-[#0B5D4B] text-[#10211C] dark:text-white'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="খুঁজুন..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
              </div>
              <input
                type="month"
                value={monthFilter}
                disabled={showAllMonths}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs disabled:opacity-40"
              />
              <button
                onClick={() => setShowAllMonths((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs border ${
                  showAllMonths
                    ? 'bg-[#0B5D4B] text-white border-[#0B5D4B]'
                    : 'border-stone-200 dark:border-[#1E3A32]'
                }`}
              >
                সব মাস
              </button>
            </div>
          </div>

          {filteredTx.length === 0 ? (
            <div className="py-12 text-center text-sm text-stone-400">
              নির্বাচিত ফিল্টারে কোনো ব্যক্তিগত আয় বা ব্যয় পাওয়া যায়নি।
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-xs text-stone-500 dark:text-stone-400">
                    <th className="py-2.5 px-2 font-medium">তারিখ ও সময়</th>
                    <th className="py-2.5 px-2 font-medium">খাত ও বিবরণ</th>
                    <th className="py-2.5 px-2 font-medium">অ্যাকাউন্ট</th>
                    <th className="py-2.5 px-2 font-medium text-right">পরিমাণ</th>
                    <th className="py-2.5 px-2 font-medium text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-[#182E27] text-sm">
                  {filteredTx.map((tx) => {
                    const isDirectSurplus = Boolean(tx.linkedDirectFundId);
                    const isReversed = reversedIds.has(tx.id);
                    return (
                      <tr key={tx.id} className="hover:bg-stone-50/70 dark:hover:bg-[#142922]">
                        <td className="py-3 px-2 text-xs text-stone-500 dark:text-stone-400 whitespace-nowrap">
                          {formatDateTimeBn(tx.occurredAt, useBengaliDigits)}
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-xs sm:text-sm">
                              {tx.categoryName}
                              {tx.subcategoryName ? ` · ${tx.subcategoryName}` : ''}
                            </span>
                            {isDirectSurplus && (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" /> ডিরেক্ট ফান্ড উদ্বৃত্ত
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-stone-500 dark:text-stone-400">
                            {tx.description}
                            {tx.sourceOrPayer ? ` · উৎস: ${tx.sourceOrPayer}` : ''}
                            {tx.location ? ` · স্থান: ${tx.location}` : ''}
                            {tx.beneficiary ? ` · প্রাপক: ${tx.beneficiary}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-xs text-stone-600 dark:text-stone-300">
                          {getAccountName(tx.accountId)}
                        </td>
                        <td
                          className={`py-3 px-2 text-right font-numeric font-bold whitespace-nowrap ${
                            tx.isReversal
                              ? 'text-stone-400 line-through'
                              : tx.type === 'income'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatBDT(tx.amountPaisa, useBengaliDigits)}
                        </td>
                        <td className="py-3 px-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {!tx.isReversal && !isReversed && canAdd('personal') && (
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ mode: 'reverse', tx })}
                                title="সংশোধনী রিভার্সাল"
                                className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-amber-700 dark:hover:text-[#F2A93B]"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> রিভার্স
                              </button>
                            )}
                            {isReversed && <span className="text-xs text-stone-400">সংশোধিত</span>}
                            {canDelete('personal') && !isDirectSurplus && !isReversed && (
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ mode: 'delete', tx })}
                                title="ভুল এন্ট্রি মুছুন"
                                className="inline-flex items-center gap-1 text-xs text-stone-400 hover:text-red-600 p-1 rounded-lg"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmActionModal
        open={Boolean(confirmAction)}
        tone={confirmAction?.mode === 'reverse' ? 'warning' : 'danger'}
        requireReason={confirmAction?.mode === 'reverse'}
        reasonPlaceholder="সংশোধনের সংক্ষিপ্ত কারণ লিখুন (যেমন: ভুল পরিমাণ)"
        title={
          confirmAction?.mode === 'reverse'
            ? 'সংশোধনী রিভার্সাল নিশ্চিত করুন'
            : 'ভুল লেনদেনটি মুছে ফেলবেন?'
        }
        description={
          confirmAction?.mode === 'reverse'
            ? 'এতে মূল হিসাব অক্ষুণ্ণ রেখে বিপরীত একটি সংশোধনী এন্ট্রি যোগ হবে এবং অ্যাকাউন্টের স্থিতি সমন্বয় হবে।'
            : 'এন্ট্রিটি মুছে ফেললে সংশ্লিষ্ট অ্যাকাউন্টের স্থিতি স্বয়ংক্রিয়ভাবে আগের অবস্থায় ফিরে আসবে এবং অডিট লগে সংরক্ষিত থাকবে।'
        }
        details={
          confirmAction
            ? `${formatDateTimeBn(confirmAction.tx.occurredAt, useBengaliDigits)} · ${confirmAction.tx.categoryName} · ${formatBDT(
                confirmAction.tx.amountPaisa,
                useBengaliDigits
              )} (${getAccountName(confirmAction.tx.accountId)})`
            : undefined
        }
        confirmLabel={
          confirmAction?.mode === 'reverse' ? 'হ্যাঁ, রিভার্স করুন' : 'হ্যাঁ, মুছে ফেলুন'
        }
        busy={confirmBusy}
        onConfirm={handleConfirmAction}
        onClose={() => !confirmBusy && setConfirmAction(null)}
      />
    </div>
  );
}
