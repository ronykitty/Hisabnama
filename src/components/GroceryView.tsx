import React, { useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  Plus,
  Printer,
  ShoppingBasket,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import {
  bdtToPaisa,
  computeLineTotalPaisa,
  computeMonthlyGroceryReport,
  formatBDT,
  formatDateBn,
  formatMonthLabelBn,
  getDhakaNowIso,
  getPreviousMonthKey,
  paisaToBdtNumber,
  toBengaliDigits,
} from '../lib/money.ts';
import {
  createGroceryProduct,
  recordGroceryPurchase,
  recordGrocerySettlementPayment,
  toggleGroceryProductStatus,
} from '../lib/ledgerService.ts';
import { exportGrocerySettlementPdf, exportToCSV, exportToExcel } from '../lib/exporters.ts';
import { GROCERY_CATEGORIES, GROCERY_CATEGORY_BN, GROCERY_UNITS } from '../lib/seedData.ts';

export function GroceryView() {
  const {
    firebaseUser,
    profile,
    accounts,
    groceryProducts,
    groceryPurchases,
    grocerySettlements,
    selectedMonthKey,
    setSelectedMonthKey,
    useBengaliDigits,
    canAdd,
    canEdit,
    canExport,
  } = useHisab();

  const [subTab, setSubTab] = useState<'entry' | 'report' | 'settlement' | 'catalog'>('report');

  // Purchase Entry Form
  const [purchasedAt, setPurchasedAt] = useState(() => getDhakaNowIso().slice(0, 16));
  const [vendorName, setVendorName] = useState('স্থানীয় বাজার');
  const [accountId, setAccountId] = useState('');
  const [receiptName, setReceiptName] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<
    { productId: string; quantity: string; unit: string; unitPrice: string }[]
  >([{ productId: '', quantity: '1', unit: 'KG', unitPrice: '' }]);

  // Settlement Payment Form
  const [payAmount, setPayAmount] = useState('');
  const [payAt, setPayAt] = useState(() => getDhakaNowIso().slice(0, 16));
  const [payAccountId, setPayAccountId] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Custom Product Form
  const [prodNameBn, setProdNameBn] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState(GROCERY_CATEGORIES[0]);
  const [prodUnit, setProdUnit] = useState(GROCERY_UNITS[0]);
  const [customUnit, setCustomUnit] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const activeProducts = useMemo(
    () =>
      groceryProducts
        .filter((p) => p.isActive)
        .sort((a, b) => a.nameBn.localeCompare(b.nameBn)),
    [groceryProducts]
  );

  const report = useMemo(
    () => computeMonthlyGroceryReport(groceryPurchases, selectedMonthKey),
    [groceryPurchases, selectedMonthKey]
  );

  const prevReport = useMemo(
    () => computeMonthlyGroceryReport(groceryPurchases, getPreviousMonthKey(selectedMonthKey)),
    [groceryPurchases, selectedMonthKey]
  );

  const monthPurchases = useMemo(
    () =>
      groceryPurchases
        .filter((p) => p.monthKey === selectedMonthKey)
        .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt)),
    [groceryPurchases, selectedMonthKey]
  );

  const settlement = useMemo(
    () => grocerySettlements.find((s) => s.monthKey === selectedMonthKey),
    [grocerySettlements, selectedMonthKey]
  );

  // Compute previous unpaid balance automatically from prior months if no settlement override exists
  const computedPrevUnpaidPaisa = useMemo(() => {
    if (settlement) return settlement.previousUnpaidPaisa;
    let unpaid = 0;
    const months = new Set(
      groceryPurchases
        .filter((p) => p.monthKey < selectedMonthKey)
        .map((p) => p.monthKey)
    );
    for (const mk of months) {
      const bought = groceryPurchases
        .filter((p) => p.monthKey === mk)
        .reduce((s, p) => s + p.totalAmountPaisa, 0);
      const paid = grocerySettlements.find((s) => s.monthKey === mk)?.paidPaisa ?? 0;
      unpaid += Math.max(0, bought - paid);
    }
    return unpaid;
  }, [settlement, groceryPurchases, grocerySettlements, selectedMonthKey]);

  const paidPaisa = settlement?.paidPaisa ?? 0;
  const totalPayablePaisa = report.totalSpentPaisa + computedPrevUnpaidPaisa;
  const remainingDuePaisa = Math.max(0, totalPayablePaisa - paidPaisa);
  const settlementStatus: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' =
    totalPayablePaisa === 0
      ? 'PAID'
      : remainingDuePaisa === 0
      ? 'PAID'
      : paidPaisa > 0
      ? 'PARTIALLY_PAID'
      : 'UNPAID';

  const handleProductPick = (idx: number, prodId: string) => {
    const prod = activeProducts.find((p) => p.id === prodId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              productId: prodId,
              unit: prod?.defaultUnit ?? l.unit,
              unitPrice:
                prod?.defaultUnitPricePaisa && prod.defaultUnitPricePaisa > 0
                  ? String(prod.defaultUnitPricePaisa / 100)
                  : l.unitPrice,
            }
          : l
      )
    );
  };

  const purchaseTotalPreviewPaisa = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + computeLineTotalPaisa(Number(l.quantity || 0), bdtToPaisa(l.unitPrice || 0)),
        0
      ),
    [lines]
  );

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('grocery')) return;
    setError('');
    setSubmitting(true);
    try {
      const acct = accountId || accounts[0]?.id || '';
      if (!acct) throw new Error('পেমেন্ট অ্যাকাউন্ট নির্বাচন করুন।');
      const validItems = lines
        .filter((l) => l.productId && Number(l.quantity) > 0 && bdtToPaisa(l.unitPrice) > 0)
        .map((l) => {
          const prod = activeProducts.find((p) => p.id === l.productId)!;
          return {
            productId: prod.id,
            productName: prod.name,
            productNameBn: prod.nameBn,
            category: prod.parentCategory,
            quantity: Number(l.quantity),
            unit: l.unit.trim(),
            unitPricePaisa: bdtToPaisa(l.unitPrice),
          };
        });
      if (validItems.length === 0) throw new Error('সঠিক পণ্য, পরিমাণ ও একক মূল্য দিন।');

      await recordGroceryPurchase(actor, {
        purchasedAt: purchasedAt.length === 16 ? `${purchasedAt}:00+06:00` : purchasedAt,
        vendorName,
        accountId: acct,
        receiptName,
        notes,
        items: validItems,
      });

      setLines([{ productId: '', quantity: '1', unit: 'KG', unitPrice: '' }]);
      setNotes('');
      setReceiptName('');
      setSubTab('report');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('grocery')) return;
    setError('');
    setSubmitting(true);
    try {
      const amountPaisa = bdtToPaisa(payAmount);
      if (amountPaisa <= 0) throw new Error('সঠিক পেমেন্টের পরিমাণ লিখুন।');
      const acct = payAccountId || accounts[0]?.id || '';
      if (!acct) throw new Error('গ্রহণকারী অ্যাকাউন্ট নির্বাচন করুন।');

      await recordGrocerySettlementPayment(actor, {
        monthKey: selectedMonthKey,
        totalGroceryPaisaForMonth: report.totalSpentPaisa,
        previousUnpaidPaisa: computedPrevUnpaidPaisa,
        amountPaisa,
        paidAt: payAt.length === 16 ? `${payAt}:00+06:00` : payAt,
        accountId: acct,
        method: payMethod,
        reference: payRef,
        notes: payNotes,
      });

      setPayAmount('');
      setPayRef('');
      setPayNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পেমেন্ট সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('grocery')) return;
    setSubmitting(true);
    try {
      const finalUnit = prodUnit === '__custom__' ? customUnit.trim() || 'Piece' : prodUnit;
      await createGroceryProduct(actor, {
        name: prodName.trim(),
        nameBn: prodNameBn.trim() || prodName.trim(),
        parentCategory: prodCat,
        defaultUnit: finalUnit,
        defaultUnitPricePaisa: bdtToPaisa(prodPrice || 0),
      });
      setProdName('');
      setProdNameBn('');
      setProdPrice('');
      setCustomUnit('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportReport = (type: 'csv' | 'xlsx' | 'pdf') => {
    if (type === 'pdf') {
      exportGrocerySettlementPdf(report, settlement);
      return;
    }
    const headers = ['Product Name', 'Bangla Name', 'Category', 'Quantity', 'Unit', 'Weighted Avg Price (BDT)', 'Total (BDT)'];
    const rows = report.products.map((p) => [
      p.productName,
      p.productNameBn,
      p.category,
      p.totalQuantity,
      p.unit,
      paisaToBdtNumber(p.weightedAvgPricePaisa).toFixed(2),
      paisaToBdtNumber(p.totalSpentPaisa).toFixed(2),
    ]);
    if (type === 'csv') {
      exportToCSV(`HISABNAMA_Grocery_${selectedMonthKey}.csv`, headers, rows);
    } else {
      exportToExcel(`HISABNAMA_Grocery_${selectedMonthKey}.xlsx`, [
        { name: `Grocery ${selectedMonthKey}`, headers, rows },
      ]);
    }
  };

  const monthDiffPaisa = report.totalSpentPaisa - prevReport.totalSpentPaisa;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold">মাসিক বাজার হিসাব ও সোহাগ ভাই নিষ্পত্তি</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {formatMonthLabelBn(selectedMonthKey)} · শুধুমাত্র এই মাসে কেনা পণ্যের ডায়নামিক রিপোর্ট
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonthKey}
            onChange={(e) => setSelectedMonthKey(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-medium"
          />
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl">
            {[
              { id: 'report', label: 'মাসিক রিপোর্ট' },
              ...(canAdd('grocery') ? [{ id: 'entry', label: 'বাজার এন্ট্রি' }] : []),
              { id: 'settlement', label: 'নিষ্পত্তি (Settlement)' },
              { id: 'catalog', label: 'পণ্য ক্যাটালগ' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  subTab === t.id
                    ? 'bg-[#0B5D4B] text-white'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 no-print">
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">মোট মাসিক বাজার খরচ</div>
          <div className="text-xl font-bold font-numeric mt-1">
            {formatBDT(report.totalSpentPaisa, useBengaliDigits)}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">
            {toBengaliDigits(report.purchaseCount)} বার বাজার · {toBengaliDigits(report.products.length)}টি ভিন্ন পণ্য
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">পূর্ববর্তী মাসের সাথে তুলনা</div>
          <div
            className={`text-xl font-bold font-numeric mt-1 ${
              monthDiffPaisa > 0 ? 'text-amber-700 dark:text-[#F2A93B]' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {monthDiffPaisa >= 0 ? '+' : ''}
            {formatBDT(monthDiffPaisa, useBengaliDigits)}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">
            গত মাস: {formatBDT(prevReport.totalSpentPaisa, useBengaliDigits)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">সোহাগ ভাই কর্তৃক পরিশোধিত</div>
          <div className="text-xl font-bold font-numeric text-emerald-700 dark:text-emerald-400 mt-1">
            {formatBDT(paidPaisa, useBengaliDigits)}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">
            পূর্বের বকেয়া: {formatBDT(computedPrevUnpaidPaisa, useBengaliDigits)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">অবশিষ্ট পাওনা ও স্ট্যাটাস</div>
          <div className="text-xl font-bold font-numeric text-rose-700 dark:text-rose-400 mt-1">
            {formatBDT(remainingDuePaisa, useBengaliDigits)}
          </div>
          <div className="text-xs font-bold mt-0.5">
            {settlementStatus === 'PAID' ? (
              <span className="text-emerald-700 dark:text-emerald-400">PAID · সম্পূর্ণ পরিশোধিত</span>
            ) : settlementStatus === 'PARTIALLY_PAID' ? (
              <span className="text-amber-700 dark:text-[#F2A93B]">PARTIALLY PAID · আংশিক পরিশোধিত</span>
            ) : (
              <span className="text-rose-700 dark:text-rose-400">UNPAID · অপরিশোধিত</span>
            )}
          </div>
        </div>
      </div>

      {/* TAB 1: DAILY PURCHASE ENTRY */}
      {subTab === 'entry' && canAdd('grocery') && (
        <form
          onSubmit={handleSavePurchase}
          className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <ShoppingBasket className="w-5 h-5 text-[#0B5D4B] dark:text-emerald-400" />
              দৈনন্দিন বাজার ক্রয় এন্ট্রি
            </h2>
            <div className="text-sm font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
              মোট বিল: {formatBDT(purchaseTotalPreviewPaisa, useBengaliDigits)}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">তারিখ ও সময় *</label>
              <input
                type="datetime-local"
                required
                value={purchasedAt}
                onChange={(e) => setPurchasedAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>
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
              <label className="block text-xs font-medium mb-1">পেমেন্ট অ্যাকাউন্ট *</label>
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
            <div>
              <label className="block text-xs font-medium mb-1">রসিদ / মেমো রেফারেন্স</label>
              <input
                type="text"
                value={receiptName}
                onChange={(e) => setReceiptName(e.target.value)}
                placeholder="ঐচ্ছিক"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">পণ্যসমূহ (প্রতিটি পণ্য স্বাধীনভাবে সংরক্ষিত হয়)</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { productId: '', quantity: '1', unit: 'KG', unitPrice: '' },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400"
              >
                <Plus className="w-4 h-4" /> নতুন সারি যোগ করুন
              </button>
            </div>

            {lines.map((line, idx) => {
              const lineTotal = computeLineTotalPaisa(
                Number(line.quantity || 0),
                bdtToPaisa(line.unitPrice || 0)
              );
              return (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]"
                >
                  <select
                    value={line.productId}
                    onChange={(e) => handleProductPick(idx, e.target.value)}
                    required
                    className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs"
                  >
                    <option value="">পণ্য নির্বাচন করুন...</option>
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
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l))
                      )
                    }
                    placeholder="পরিমাণ"
                    className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-numeric"
                  />
                  <input
                    type="text"
                    required
                    value={line.unit}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, unit: e.target.value } : l))
                      )
                    }
                    placeholder="একক"
                    className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={line.unitPrice}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, unitPrice: e.target.value } : l))
                      )
                    }
                    placeholder="একক মূল্য ৳"
                    className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-numeric"
                  />
                  <div className="sm:col-span-1 text-right font-numeric text-xs font-bold">
                    {formatBDT(lineTotal, useBengaliDigits)}
                  </div>
                  <button
                    type="button"
                    onClick={() => lines.length > 1 && setLines((p) => p.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 justify-self-end p-1.5 text-stone-400 hover:text-red-600"
                    aria-label="সারি বাদ দিন"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="অতিরিক্ত নোট (ঐচ্ছিক)"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
            <button
              type="submit"
              disabled={submitting}
              className="py-2.5 px-5 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-sm font-semibold justify-self-end"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'বাজার বিল সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: DYNAMIC MONTHLY GROCERY REPORT (ONLY PURCHASED PRODUCTS) */}
      {subTab === 'report' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">
                  পণ্যভিত্তিক মাসিক বাজার বিবরণী ({formatMonthLabelBn(selectedMonthKey)})
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  শুধুমাত্র এই মাসে কেনা পণ্যসমূহ প্রদর্শিত হচ্ছে · শূন্য পরিমাণের অব্যবহৃত পণ্য বাদ দেওয়া হয়েছে
                </p>
              </div>
              {canExport('grocery') && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleExportReport('csv')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium hover:bg-stone-50 dark:hover:bg-[#182E27]"
                  >
                    <FileDown className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button
                    onClick={() => handleExportReport('xlsx')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium hover:bg-stone-50 dark:hover:bg-[#182E27]"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                  </button>
                  <button
                    onClick={() => handleExportReport('pdf')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-medium"
                  >
                    <FileDown className="w-3.5 h-3.5" /> PDF
                  </button>
                </div>
              )}
            </div>

            {report.products.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-400">
                {formatMonthLabelBn(selectedMonthKey)} মাসে কোনো বাজার ক্রয় রেকর্ড করা হয়নি।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-xs text-stone-500">
                      <th className="py-2.5">পণ্যের নাম</th>
                      <th className="py-2.5">ক্যাটাগরি</th>
                      <th className="py-2.5 text-right">মোট পরিমাণ ও একক</th>
                      <th className="py-2.5 text-right">গড় একক মূল্য</th>
                      <th className="py-2.5 text-right">মোট ব্যয়</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                    {report.products.map((p) => (
                      <tr key={`${p.productId}-${p.unit}`}>
                        <td className="py-2.5 font-semibold">
                          {p.productNameBn}{' '}
                          <span className="text-xs font-normal text-stone-400">({p.productName})</span>
                        </td>
                        <td className="py-2.5 text-xs text-stone-500">
                          {GROCERY_CATEGORY_BN[p.category] ?? p.category}
                        </td>
                        <td className="py-2.5 text-right font-numeric font-semibold">
                          {useBengaliDigits ? toBengaliDigits(p.totalQuantity) : p.totalQuantity} {p.unit}
                        </td>
                        <td className="py-2.5 text-right font-numeric text-stone-600 dark:text-stone-300">
                          {formatBDT(p.weightedAvgPricePaisa, useBengaliDigits)} / {p.unit}
                        </td>
                        <td className="py-2.5 text-right font-numeric font-bold">
                          {formatBDT(p.totalSpentPaisa, useBengaliDigits)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Date-wise purchase history & Category Totals */}
          {monthPurchases.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold">তারিখ অনুযায়ী বাজার ক্রয় তালিকা</h3>
                <div className="divide-y divide-stone-100 dark:divide-[#182E27]">
                  {monthPurchases.map((gp) => (
                    <div key={gp.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold">
                          {formatDateBn(gp.purchasedAt)} · {gp.vendorName}
                        </span>
                        <span className="font-numeric font-bold text-[#0B5D4B] dark:text-emerald-400">
                          {formatBDT(gp.totalAmountPaisa, useBengaliDigits)}
                        </span>
                      </div>
                      <div className="text-xs text-stone-500 dark:text-stone-400">
                        {gp.items
                          .map(
                            (it) =>
                              `${it.productNameBn} (${useBengaliDigits ? toBengaliDigits(it.quantity) : it.quantity} ${it.unit})`
                          )
                          .join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold">ক্যাটাগরি অনুযায়ী ব্যয়</h3>
                <div className="space-y-2">
                  {report.categoryTotals.map((ct) => (
                    <div key={ct.category} className="flex items-center justify-between text-xs">
                      <span>{GROCERY_CATEGORY_BN[ct.category] ?? ct.category}</span>
                      <span className="font-numeric font-bold">
                        {formatBDT(ct.totalSpentPaisa, useBengaliDigits)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MONTHLY SETTLEMENT FOR SOHAG BHAI */}
      {subTab === 'settlement' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 space-y-5 relative">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 dark:border-[#1E3A32] pb-4">
              <div>
                <div className="text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400">
                  হিসাবনামা · মাসিক বাজার স্টেটমেন্ট
                </div>
                <h2 className="text-xl font-bold mt-0.5">
                  {formatMonthLabelBn(selectedMonthKey)} — সোহাগ ভাই প্রদেয় হিসাব
                </h2>
              </div>

              {settlementStatus === 'PAID' && (
                <div className="border-2 border-emerald-700 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400 px-3 py-1 rounded-lg font-bold text-sm tracking-widest rotate-[-4deg] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> PAID
                </div>
              )}
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-stone-600 dark:text-stone-300">চলতি মাসের মোট বাজার খরচ</span>
                <span className="font-numeric font-semibold">
                  {formatBDT(report.totalSpentPaisa, useBengaliDigits)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600 dark:text-stone-300">পূর্বের অপরিশোধিত বকেয়া</span>
                <span className="font-numeric font-semibold">
                  {formatBDT(computedPrevUnpaidPaisa, useBengaliDigits)}
                </span>
              </div>
              <div className="flex justify-between border-t border-stone-100 dark:border-[#1E3A32] pt-2">
                <span className="font-semibold">সর্বমোট প্রদেয়</span>
                <span className="font-numeric font-bold">
                  {formatBDT(totalPayablePaisa, useBengaliDigits)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>পরিশোধিত অর্থ</span>
                <span className="font-numeric font-bold">
                  -{formatBDT(paidPaisa, useBengaliDigits)}
                </span>
              </div>
              <div className="flex justify-between border-t border-stone-200 dark:border-[#1E3A32] pt-2 text-base font-bold">
                <span>অবশিষ্ট বকেয়া</span>
                <span className="font-numeric text-rose-700 dark:text-rose-400">
                  {formatBDT(remainingDuePaisa, useBengaliDigits)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 no-print">
              <button
                onClick={() => exportGrocerySettlementPdf(report, settlement)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold"
              >
                <FileDown className="w-4 h-4" /> PDF স্টেটমেন্ট ডাউনলোড
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold"
              >
                <Printer className="w-4 h-4" /> প্রিন্ট স্টেটমেন্ট
              </button>
            </div>

            {/* Payment history */}
            <div className="pt-4 border-t border-stone-100 dark:border-[#1E3A32] space-y-2">
              <h3 className="text-xs font-bold text-stone-500">পরিশোধের ইতিহাস</h3>
              {(settlement?.payments ?? []).length === 0 ? (
                <p className="text-xs text-stone-400">এই মাসে এখনো কোনো পেমেন্ট রেকর্ড হয়নি।</p>
              ) : (
                <div className="space-y-2">
                  {settlement!.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-stone-50 dark:bg-[#0B1411]"
                    >
                      <div>
                        <div className="font-semibold">
                          {formatDateBn(p.paidAt)} · {p.method}
                        </div>
                        <div className="text-stone-500">রেফারেন্স: {p.reference}</div>
                      </div>
                      <span className="font-numeric font-bold text-emerald-700 dark:text-emerald-400">
                        {formatBDT(p.amountPaisa, useBengaliDigits)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {canAdd('grocery') && (
            <form
              onSubmit={handleRecordPayment}
              className="lg:col-span-5 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 space-y-4 h-fit no-print"
            >
              <h3 className="text-base font-bold">সোহাগ ভাইয়ের পেমেন্ট গ্রহণ করুন</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                আংশিক বা সম্পূর্ণ পেমেন্ট গ্রহণ করুন। এটি ব্যক্তিগত আয় বা ডিরেক্ট ফান্ড পরিবর্তন করে না।
              </p>

              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700">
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
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder={remainingDuePaisa > 0 ? String(remainingDuePaisa / 100) : '0.00'}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">গ্রহণকারী অ্যাকাউন্ট *</label>
                <select
                  value={payAccountId || accounts[0]?.id || ''}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">মাধ্যম</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                  >
                    <option value="Bank Transfer">ব্যাংক ট্রান্সফার</option>
                    <option value="bKash">বিকাশ</option>
                    <option value="Nagad">নগদ</option>
                    <option value="Cash">হাতে নগদ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">তারিখ</label>
                  <input
                    type="datetime-local"
                    value={payAt}
                    onChange={(e) => setPayAt(e.target.value)}
                    className="w-full px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">রেফারেন্স নম্বর</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="ট্রানজেকশন আইডি / নোট"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-sm font-semibold"
              >
                {submitting ? 'সংরক্ষণ হচ্ছে...' : 'পেমেন্ট রেকর্ড করুন'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 4: INDEPENDENT PRODUCT CATALOG */}
      {subTab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canAdd('grocery') && (
            <form
              onSubmit={handleAddProduct}
              className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold">নতুন স্বাধীন পণ্য যোগ করুন</h3>
              <input
                type="text"
                required
                value={prodNameBn}
                onChange={(e) => setProdNameBn(e.target.value)}
                placeholder="বাংলা নাম (যেমন: ঘি)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="English Name (e.g. Ghee)"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <select
                value={prodCat}
                onChange={(e) => setProdCat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              >
                {GROCERY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {GROCERY_CATEGORY_BN[c] ?? c} ({c})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                >
                  {GROCERY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                  <option value="__custom__">কাস্টম একক...</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="ডিফল্ট মূল্য ৳"
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm font-numeric"
                />
              </div>
              {prodUnit === '__custom__' && (
                <input
                  type="text"
                  required
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  placeholder="কাস্টম একক লিখুন (যেমন: Jar)"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
                />
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#0B5D4B] text-white text-sm font-semibold"
              >
                ক্যাটালগে যোগ করুন
              </button>
            </form>
          )}

          <div className={`${canAdd('grocery') ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">
                পণ্য ক্যাটালগ ({toBengaliDigits(groceryProducts.length)}টি স্বতন্ত্র পণ্য)
              </h3>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
              >
                <option value="ALL">সকল ক্যাটাগরি</option>
                {GROCERY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {GROCERY_CATEGORY_BN[c] ?? c}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-xs text-stone-500">
                    <th className="py-2">পণ্য</th>
                    <th className="py-2">ক্যাটাগরি</th>
                    <th className="py-2">একক</th>
                    <th className="py-2 text-right">ডিফল্ট দর</th>
                    <th className="py-2 text-right">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                  {groceryProducts
                    .filter((p) => catFilter === 'ALL' || p.parentCategory === catFilter)
                    .sort((a, b) => a.nameBn.localeCompare(b.nameBn))
                    .map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-semibold">
                          {p.nameBn} <span className="text-xs font-normal text-stone-400">({p.name})</span>
                        </td>
                        <td className="py-2.5 text-xs text-stone-500">
                          {GROCERY_CATEGORY_BN[p.parentCategory] ?? p.parentCategory}
                        </td>
                        <td className="py-2.5 text-xs">{p.defaultUnit}</td>
                        <td className="py-2.5 text-right font-numeric">
                          {p.defaultUnitPricePaisa
                            ? formatBDT(p.defaultUnitPricePaisa, useBengaliDigits)
                            : '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          {canEdit('grocery') ? (
                            <button
                              onClick={() => toggleGroceryProductStatus(p, !p.isActive)}
                              className={`text-xs font-semibold ${
                                p.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-400'
                              }`}
                            >
                              {p.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                            </button>
                          ) : (
                            <span className="text-xs">{p.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
