import React, { useMemo, useState } from 'react';
import { X, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import {
  bdtToPaisa,
  formatBDT,
  generateIdempotencyKey,
  getDhakaNowIso,
} from '../lib/money.ts';
import {
  createPersonalTransaction,
  recordGroceryPurchase,
  transferBetweenAccounts,
} from '../lib/ledgerService.ts';

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'expense' | 'income' | 'grocery' | 'transfer';
}

export function QuickAddModal({ open, onClose, initialMode = 'expense' }: QuickAddModalProps) {
  const {
    firebaseUser,
    profile,
    accounts,
    categories,
    groceryProducts,
    useBengaliDigits,
    canAdd,
  } = useHisab();

  const [mode, setMode] = useState<'expense' | 'income' | 'grocery' | 'transfer'>(initialMode);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(accounts[1]?.id ?? accounts[0]?.id ?? '');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [sourceOrPayer, setSourceOrPayer] = useState('');
  const [location, setLocation] = useState('');
  const [beneficiary, setBeneficiary] = useState('');
  const [vendorName, setVendorName] = useState('স্থানীয় বাজার');
  const [occurredAt, setOccurredAt] = useState(() => getDhakaNowIso().slice(0, 16));
  const [groceryLines, setGroceryLines] = useState<
    { productId: string; quantity: string; unit: string; unitPrice: string }[]
  >([{ productId: '', quantity: '1', unit: 'KG', unitPrice: '' }]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const parentCategories = useMemo(
    () => categories.filter((c) => c.kind === (mode === 'income' ? 'income' : 'expense') && !c.parentId && c.isActive),
    [categories, mode]
  );

  const subCategories = useMemo(
    () => categories.filter((c) => c.parentId === categoryId && c.isActive),
    [categories, categoryId]
  );

  const activeProducts = useMemo(
    () => groceryProducts.filter((p) => p.isActive).sort((a, b) => a.nameBn.localeCompare(b.nameBn)),
    [groceryProducts]
  );

  if (!open || !firebaseUser || !profile) return null;

  const actor = {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  };

  const effectiveAccountId = accountId || accounts[0]?.id || '';
  const effectiveToAccountId = toAccountId || accounts[1]?.id || accounts[0]?.id || '';

  const handleProductSelect = (idx: number, prodId: string) => {
    const prod = activeProducts.find((p) => p.id === prodId);
    setGroceryLines((prev) =>
      prev.map((line, i) =>
        i === idx
          ? {
              ...line,
              productId: prodId,
              unit: prod?.defaultUnit ?? line.unit,
              unitPrice:
                prod?.defaultUnitPricePaisa && prod.defaultUnitPricePaisa > 0
                  ? String(prod.defaultUnitPricePaisa / 100)
                  : line.unitPrice,
            }
          : line
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      const isoTime = occurredAt.length === 16 ? `${occurredAt}:00+06:00` : occurredAt;

      if (mode === 'income' || mode === 'expense') {
        if (!canAdd('personal')) throw new Error('ব্যক্তিগত লেনদেন যোগ করার অনুমতি নেই।');
        const amountPaisa = bdtToPaisa(amount);
        if (amountPaisa <= 0) throw new Error('সঠিক টাকার পরিমাণ লিখুন।');
        const chosenCat = parentCategories.find((c) => c.id === categoryId) ?? parentCategories[0];
        if (!chosenCat) throw new Error('ক্যাটাগরি নির্বাচন করুন।');
        const chosenSub = subCategories.find((s) => s.id === subcategoryId);

        await createPersonalTransaction(actor, {
          type: mode,
          amountPaisa,
          occurredAt: isoTime,
          categoryId: chosenCat.id,
          categoryName: chosenCat.nameBn || chosenCat.name,
          subcategoryId: chosenSub?.id,
          subcategoryName: chosenSub?.nameBn || chosenSub?.name,
          accountId: effectiveAccountId,
          description: description.trim() || chosenCat.nameBn,
          sourceOrPayer: mode === 'income' ? sourceOrPayer : undefined,
          location: mode === 'expense' ? location : undefined,
          beneficiary: mode === 'expense' ? beneficiary : undefined,
          idempotencyKey: generateIdempotencyKey('quick_ptx'),
        });
      } else if (mode === 'grocery') {
        if (!canAdd('grocery')) throw new Error('বাজার এন্ট্রি করার অনুমতি নেই।');
        const items = groceryLines
          .filter((l) => l.productId && Number(l.quantity) > 0)
          .map((l) => {
            const prod = activeProducts.find((p) => p.id === l.productId)!;
            return {
              productId: prod.id,
              productName: prod.name,
              productNameBn: prod.nameBn,
              category: prod.parentCategory,
              quantity: Number(l.quantity),
              unit: l.unit,
              unitPricePaisa: bdtToPaisa(l.unitPrice),
            };
          });
        if (items.length === 0) throw new Error('অন্তত একটি পণ্য ও মূল্য সঠিকভাবে দিন।');

        await recordGroceryPurchase(actor, {
          purchasedAt: isoTime,
          vendorName,
          accountId: effectiveAccountId,
          notes: description,
          items,
          idempotencyKey: generateIdempotencyKey('quick_gp'),
        });
      } else if (mode === 'transfer') {
        if (!canAdd('accounts')) throw new Error('ট্রান্সফার করার অনুমতি নেই।');
        const amountPaisa = bdtToPaisa(amount);
        await transferBetweenAccounts(actor, {
          fromAccountId: effectiveAccountId,
          toAccountId: effectiveToAccountId,
          amountPaisa,
          occurredAt: isoTime,
          notes: description,
          idempotencyKey: generateIdempotencyKey('quick_trf'),
        });
      }

      setSuccessMsg('সফলভাবে সংরক্ষণ হয়েছে!');
      setAmount('');
      setDescription('');
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ করতে সমস্যা হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">দ্রুত এন্ট্রি (Quick Add)</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              সঠিক লেজারে তাৎক্ষণিক লেনদেন যোগ করুন
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-[#182E27]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 bg-stone-100 dark:bg-[#0B1411] rounded-xl">
          {[
            { id: 'expense', label: 'ব্যয়' },
            { id: 'income', label: 'আয়' },
            { id: 'grocery', label: 'বাজার' },
            { id: 'transfer', label: 'ট্রান্সফার' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id as typeof mode);
                setCategoryId('');
                setSubcategoryId('');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === tab.id
                  ? 'bg-[#0B5D4B] text-white'
                  : 'text-stone-600 dark:text-stone-300 hover:text-[#0B5D4B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode !== 'grocery' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">পরিমাণ (BDT ৳) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="যেমন: 1250"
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
            </div>
          )}

          {mode === 'grocery' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">দোকান / বাজারের নাম</label>
                <input
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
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
            </div>
          )}

          {(mode === 'income' || mode === 'expense') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              {subCategories.length > 0 ? (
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
              ) : (
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {mode === 'income' ? 'আয়ের উৎস / প্রদানকারী' : 'অবস্থান (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="text"
                    value={mode === 'income' ? sourceOrPayer : location}
                    onChange={(e) =>
                      mode === 'income'
                        ? setSourceOrPayer(e.target.value)
                        : setLocation(e.target.value)
                    }
                    placeholder={mode === 'income' ? 'যেমন: ক্লায়েন্ট / অফিস' : 'যেমন: ঢাকা'}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                  />
                </div>
              )}
            </div>
          )}

          {mode === 'grocery' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">পণ্য তালিকা</label>
                <button
                  type="button"
                  onClick={() =>
                    setGroceryLines((prev) => [
                      ...prev,
                      { productId: '', quantity: '1', unit: 'KG', unitPrice: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5D4B] dark:text-emerald-400"
                >
                  <Plus className="w-3.5 h-3.5" /> আরেকটি পণ্য
                </button>
              </div>
              {groceryLines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.productId}
                    onChange={(e) => handleProductSelect(idx, e.target.value)}
                    className="col-span-5 px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                    required
                  >
                    <option value="">পণ্য বাছাই করুন</option>
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nameBn} ({p.name})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={line.quantity}
                    onChange={(e) =>
                      setGroceryLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l))
                      )
                    }
                    placeholder="পরিমাণ"
                    className="col-span-2 px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                  />
                  <input
                    type="text"
                    required
                    value={line.unit}
                    onChange={(e) =>
                      setGroceryLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, unit: e.target.value } : l))
                      )
                    }
                    className="col-span-2 px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={line.unitPrice}
                    onChange={(e) =>
                      setGroceryLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, unitPrice: e.target.value } : l))
                      )
                    }
                    placeholder="দর ৳"
                    className="col-span-2 px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      groceryLines.length > 1 &&
                      setGroceryLines((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 p-1.5 text-stone-400 hover:text-red-600"
                    aria-label="মুছুন"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                {mode === 'transfer'
                  ? 'যে অ্যাকাউন্ট থেকে (From)'
                  : mode === 'income'
                  ? 'গ্রহণকারী অ্যাকাউন্ট'
                  : 'পেমেন্ট অ্যাকাউন্ট'}
              </label>
              <select
                value={effectiveAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatBDT(a.currentBalancePaisa, useBengaliDigits)})
                  </option>
                ))}
              </select>
            </div>

            {mode === 'transfer' ? (
              <div>
                <label className="block text-xs font-medium mb-1">যে অ্যাকাউন্টে (To)</label>
                <select
                  value={effectiveToAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatBDT(a.currentBalancePaisa, useBengaliDigits)})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium mb-1">বিবরণ / নোট</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="সংক্ষিপ্ত বিবরণ লিখুন"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
              </div>
            )}
          </div>

          {mode === 'expense' && (
            <div>
              <label className="block text-xs font-medium mb-1">যার জন্য খরচ / প্রাপক (ঐচ্ছিক)</label>
              <input
                type="text"
                value={beneficiary}
                onChange={(e) => setBeneficiary(e.target.value)}
                placeholder="যেমন: ভাই, বোন, বা নিজের জন্য"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-stone-200 dark:border-[#1E3A32] hover:bg-stone-50 dark:hover:bg-[#182E27]"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#0B5D4B] hover:bg-[#094A3B] text-white disabled:opacity-50"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
