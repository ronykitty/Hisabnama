import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  CreditCard,
  FileDown,
  FileSpreadsheet,
  Plus,
  Printer,
  Search,
  ShoppingBasket,
  Split,
  Trash2,
} from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import {
  bdtToPaisa,
  computeDailyGroceryReport,
  computeLineTotalPaisa,
  computeMonthlyGroceryReport,
  computePreviousUnpaidGroceryPaisa,
  formatBDT,
  formatDateBn,
  formatDateTimeBn,
  formatMonthLabelBn,
  getDhakaNowIso,
  getPreviousMonthKey,
  paisaToBdtNumber,
  toBengaliDigits,
} from '../lib/money.ts';
import {
  createGroceryProduct,
  deleteGroceryPurchase,
  deleteGrocerySettlementPayment,
  recordGroceryPurchase,
  recordGrocerySettlementPayment,
  toggleGroceryProductStatus,
} from '../lib/ledgerService.ts';
import {
  exportDailyGroceryPdf,
  exportGrocerySettlementPdf,
  exportMonthDayWiseGroceryPdf,
  exportToCSV,
  exportToExcel,
} from '../lib/exporters.ts';
import {
  GROCERY_CATEGORIES,
  GROCERY_CATEGORY_BN,
  GROCERY_UNITS,
  MONTHLY_BILL_PRODUCT_IDS,
} from '../lib/seedData.ts';
import { BrandMark } from './BrandMark.tsx';
import { ConfirmActionModal } from './ConfirmActionModal.tsx';
import type { GroceryPaymentSplit, GroceryPurchase } from '../types/accounting.ts';

interface PurchaseLineDraft {
  productId: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  isCustomDraft?: boolean;
  customNameBn?: string;
  customCategory?: string;
}

interface PaymentSplitDraft {
  accountId: string;
  methodLabel: string;
  amount: string;
}

const PAYMENT_METHOD_OPTIONS = [
  'হাতে নগদ (Cash)',
  'বিকাশ (bKash)',
  'নগদ (Nagad)',
  'রকেট (Rocket)',
  'বাংলা QR (ব্যাংক)',
  'ব্যাংক কার্ড / ট্রান্সফার',
];

function inferDefaultMethodForAccount(accountType?: string): string {
  if (accountType === 'cash') return 'হাতে নগদ (Cash)';
  if (accountType === 'bkash') return 'বিকাশ (bKash)';
  if (accountType === 'nagad') return 'নগদ (Nagad)';
  if (accountType === 'rocket') return 'রকেট (Rocket)';
  if (accountType === 'bank') return 'বাংলা QR (ব্যাংক)';
  return 'হাতে নগদ (Cash)';
}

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
    canDelete,
    canExport,
  } = useHisab();

  const [subTab, setSubTab] = useState<'entry' | 'report' | 'settlement' | 'catalog'>('report');

  // Purchase Entry Form + Multi-Product Picker
  const [purchasedAt, setPurchasedAt] = useState(() => getDhakaNowIso().slice(0, 16));
  const [vendorName, setVendorName] = useState('স্থানীয় বাজার');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('ALL');
  const [lines, setLines] = useState<PurchaseLineDraft[]>([]);
  const [receiptName, setReceiptName] = useState('');
  const [notes, setNotes] = useState('');

  // Quick Inline Custom Product (Auto-saves to catalog)
  const [showQuickCustom, setShowQuickCustom] = useState(false);
  const [quickCustomNameBn, setQuickCustomNameBn] = useState('');
  const [quickCustomCat, setQuickCustomCat] = useState(GROCERY_CATEGORIES[2]); // Vegetables default
  const [quickCustomUnit, setQuickCustomUnit] = useState('KG');
  const [quickCustomPrice, setQuickCustomPrice] = useState('');
  const [quickCustomSaving, setQuickCustomSaving] = useState(false);

  // Single vs Split Payment
  const [paymentMode, setPaymentMode] = useState<'single' | 'split'>('single');
  const [accountId, setAccountId] = useState('');
  const [singleMethodLabel, setSingleMethodLabel] = useState('');
  const [splits, setSplits] = useState<PaymentSplitDraft[]>([
    { accountId: '', methodLabel: 'হাতে নগদ (Cash)', amount: '' },
    { accountId: '', methodLabel: 'বাংলা QR (ব্যাংক)', amount: '' },
  ]);

  // Settlement Payment Form
  const [payAmount, setPayAmount] = useState('');
  const [payAt, setPayAt] = useState(() => getDhakaNowIso().slice(0, 16));
  const [payAccountId, setPayAccountId] = useState('');
  const [payMethod, setPayMethod] = useState('বাংলা QR / ব্যাংক ট্রান্সফার');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Custom Product Form (Catalog tab)
  const [prodNameBn, setProdNameBn] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState(GROCERY_CATEGORIES[0]);
  const [prodUnit, setProdUnit] = useState(GROCERY_UNITS[0]);
  const [customUnit, setCustomUnit] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Confirmation Popup State
  const [deleteTargetPurchase, setDeleteTargetPurchase] = useState<GroceryPurchase | null>(null);
  const [deleteTargetPaymentId, setDeleteTargetPaymentId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const filteredPickerProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (pickerCategory !== 'ALL' && p.parentCategory !== pickerCategory) return false;
      if (!q) return true;
      return (
        p.nameBn.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (GROCERY_CATEGORY_BN[p.parentCategory] ?? '').toLowerCase().includes(q)
      );
    });
  }, [activeProducts, pickerSearch, pickerCategory]);

  const selectedProductIds = useMemo(
    () => new Set(lines.map((l) => l.productId).filter(Boolean)),
    [lines]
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

  // Day-wise grouped purchases
  const dayGroupedPurchases = useMemo(() => {
    const map = new Map<string, { dateKey: string; totalPaisa: number; purchases: GroceryPurchase[] }>();
    for (const gp of monthPurchases) {
      const dateKey = gp.purchasedAt.slice(0, 10);
      const group = map.get(dateKey) ?? { dateKey, totalPaisa: 0, purchases: [] };
      group.totalPaisa += gp.totalAmountPaisa;
      group.purchases.push(gp);
      map.set(dateKey, group);
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [monthPurchases]);

  const settlement = useMemo(
    () => grocerySettlements.find((s) => s.monthKey === selectedMonthKey),
    [grocerySettlements, selectedMonthKey]
  );

  const computedPrevUnpaidPaisa = useMemo(
    () =>
      computePreviousUnpaidGroceryPaisa(
        groceryPurchases,
        grocerySettlements,
        selectedMonthKey
      ),
    [groceryPurchases, grocerySettlements, selectedMonthKey]
  );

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

  const toggleProductSelection = (prodId: string) => {
    const prod = activeProducts.find((p) => p.id === prodId);
    if (!prod) return;

    setLines((prev) => {
      const exists = prev.some((l) => l.productId === prodId);
      if (exists) {
        return prev.filter((l) => l.productId !== prodId);
      }
      return [
        ...prev,
        {
          productId: prod.id,
          quantity: '1',
          unit: prod.defaultUnit || 'KG',
          unitPrice:
            prod.defaultUnitPricePaisa && prod.defaultUnitPricePaisa > 0
              ? String(prod.defaultUnitPricePaisa / 100)
              : '',
        },
      ];
    });
  };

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

  const splitSumPaisa = useMemo(
    () => splits.reduce((sum, sp) => sum + bdtToPaisa(sp.amount || 0), 0),
    [splits]
  );
  const splitRemainingPaisa = purchaseTotalPreviewPaisa - splitSumPaisa;

  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অজানা অ্যাকাউন্ট';

  const handleFillRemainingToSplit = (idx: number) => {
    const otherSum = splits.reduce(
      (s, sp, i) => (i === idx ? s : s + bdtToPaisa(sp.amount || 0)),
      0
    );
    const rem = Math.max(0, purchaseTotalPreviewPaisa - otherSum);
    setSplits((prev) =>
      prev.map((sp, i) => (i === idx ? { ...sp, amount: (rem / 100).toFixed(2).replace(/\.00$/, '') } : sp))
    );
  };

  const handleQuickCreateAndPickCustom = async () => {
    if (!actor || !canAdd('grocery')) return;
    const cleanName = quickCustomNameBn.trim();
    if (!cleanName) {
      setError('কাস্টম পণ্যের নাম লিখুন।');
      return;
    }
    setError('');
    setQuickCustomSaving(true);
    try {
      const existing = activeProducts.find(
        (p) =>
          p.nameBn.trim().toLowerCase() === cleanName.toLowerCase() ||
          p.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      let targetId = existing?.id;
      let resolvedCat = existing?.parentCategory ?? quickCustomCat;
      if (!targetId) {
        targetId = await createGroceryProduct(actor, {
          name: cleanName,
          nameBn: cleanName,
          parentCategory: quickCustomCat,
          defaultUnit: quickCustomUnit || 'KG',
          defaultUnitPricePaisa: bdtToPaisa(quickCustomPrice || 0),
        });
      }
      setLines((prev) => {
        if (prev.some((l) => l.productId === targetId)) return prev;
        return [
          ...prev,
          {
            productId: targetId!,
            quantity: '1',
            unit: existing?.defaultUnit || quickCustomUnit || 'KG',
            unitPrice:
              quickCustomPrice ||
              (existing?.defaultUnitPricePaisa ? String(existing.defaultUnitPricePaisa / 100) : ''),
            customNameBn: cleanName,
            customCategory: resolvedCat,
          },
        ];
      });
      setQuickCustomNameBn('');
      setQuickCustomPrice('');
      setPickerSearch('');
      setShowQuickCustom(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'কাস্টম পণ্য সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setQuickCustomSaving(false);
    }
  };

  const handleSelectMonthlyBillsPack = () => {
    setPickerCategory('Monthly Bills');
    setLines((prev) => {
      const existingIds = new Set(prev.map((l) => l.productId));
      const toAdd: PurchaseLineDraft[] = [];
      for (const billSuffix of MONTHLY_BILL_PRODUCT_IDS) {
        const matched = activeProducts.find(
          (p) => p.id.endsWith(billSuffix) || p.id === billSuffix
        );
        if (matched && !existingIds.has(matched.id)) {
          toAdd.push({
            productId: matched.id,
            quantity: '1',
            unit: matched.defaultUnit || 'Month',
            unitPrice:
              matched.defaultUnitPricePaisa && matched.defaultUnitPricePaisa > 0
                ? String(matched.defaultUnitPricePaisa / 100)
                : '',
          });
        }
      }
      return [...prev, ...toAdd];
    });
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('grocery')) return;
    setError('');
    setSubmitting(true);
    try {
      const validItems: {
        productId: string;
        productName: string;
        productNameBn: string;
        category: string;
        quantity: number;
        unit: string;
        unitPricePaisa: number;
      }[] = [];

      for (const l of lines) {
        const qty = Number(l.quantity);
        const unitPricePaisa = bdtToPaisa(l.unitPrice);
        if (qty <= 0 || unitPricePaisa <= 0) continue;

        if (l.isCustomDraft && l.customNameBn?.trim()) {
          const cleanName = l.customNameBn.trim();
          const cat = l.customCategory || 'Other Household Items';
          const existing = activeProducts.find(
            (p) => p.nameBn.trim().toLowerCase() === cleanName.toLowerCase()
          );
          const pid =
            existing?.id ??
            (await createGroceryProduct(actor, {
              name: cleanName,
              nameBn: cleanName,
              parentCategory: cat,
              defaultUnit: l.unit.trim() || 'Piece',
              defaultUnitPricePaisa: unitPricePaisa,
            }));
          validItems.push({
            productId: pid,
            productName: existing?.name ?? cleanName,
            productNameBn: existing?.nameBn ?? cleanName,
            category: existing?.parentCategory ?? cat,
            quantity: qty,
            unit: l.unit.trim() || 'Piece',
            unitPricePaisa,
          });
          continue;
        }

        if (!l.productId) continue;
        const prod = activeProducts.find((p) => p.id === l.productId);
        validItems.push({
          productId: l.productId,
          productName: prod?.name ?? l.customNameBn ?? 'Custom Item',
          productNameBn: prod?.nameBn ?? l.customNameBn ?? 'কাস্টম পণ্য',
          category: prod?.parentCategory ?? l.customCategory ?? 'Other Household Items',
          quantity: qty,
          unit: l.unit.trim() || 'Piece',
          unitPricePaisa,
        });
      }

      if (validItems.length === 0) {
        throw new Error('উপরের তালিকা থেকে পণ্য নির্বাচন করে সঠিক পরিমাণ ও একক মূল্য দিন।');
      }

      const billTotal = validItems.reduce(
        (sum, it) => sum + computeLineTotalPaisa(it.quantity, it.unitPricePaisa),
        0
      );

      let paymentSplits: GroceryPaymentSplit[] = [];
      let primaryAccId = accountId || accounts[0]?.id || '';

      if (paymentMode === 'single') {
        if (!primaryAccId) throw new Error('পেমেন্ট অ্যাকাউন্ট নির্বাচন করুন।');
        const accObj = accounts.find((a) => a.id === primaryAccId);
        paymentSplits = [
          {
            accountId: primaryAccId,
            accountName: accObj?.name,
            amountPaisa: billTotal,
            methodLabel: singleMethodLabel || inferDefaultMethodForAccount(accObj?.accountType),
          },
        ];
      } else {
        const cashDefault = accounts.find((a) => a.accountType === 'cash')?.id ?? accounts[0]?.id ?? '';
        const bankDefault = accounts.find((a) => a.accountType === 'bank')?.id ?? accounts[1]?.id ?? cashDefault;

        paymentSplits = splits
          .map((sp, i) => {
            const resolvedAccId = sp.accountId || (i === 0 ? cashDefault : bankDefault);
            const accObj = accounts.find((a) => a.id === resolvedAccId);
            return {
              accountId: resolvedAccId,
              accountName: accObj?.name,
              amountPaisa: bdtToPaisa(sp.amount || 0),
              methodLabel: sp.methodLabel || inferDefaultMethodForAccount(accObj?.accountType),
            };
          })
          .filter((sp) => sp.accountId && sp.amountPaisa > 0);

        const sum = paymentSplits.reduce((s, sp) => s + sp.amountPaisa, 0);
        if (paymentSplits.length === 0 || sum !== billTotal) {
          throw new Error(
            `একাধিক পেমেন্টের যোগফল (${formatBDT(sum, useBengaliDigits)}) এবং মোট বিল (${formatBDT(billTotal, useBengaliDigits)}) সমান হতে হবে।`
          );
        }
        primaryAccId = paymentSplits[0].accountId;
      }

      await recordGroceryPurchase(actor, {
        purchasedAt: purchasedAt.length === 16 ? `${purchasedAt}:00+06:00` : purchasedAt,
        vendorName,
        accountId: primaryAccId,
        paymentSplits,
        receiptName,
        notes,
        items: validItems,
      });

      setLines([]);
      setNotes('');
      setReceiptName('');
      setSplits([
        { accountId: '', methodLabel: 'হাতে নগদ (Cash)', amount: '' },
        { accountId: '', methodLabel: 'বাংলা QR (ব্যাংক)', amount: '' },
      ]);
      setPaymentMode('single');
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

  const handleConfirmDeletePurchase = async () => {
    if (!actor || !deleteTargetPurchase) return;
    setDeleting(true);
    try {
      await deleteGroceryPurchase(actor, deleteTargetPurchase);
      setDeleteTargetPurchase(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeletePayment = async () => {
    if (!actor || !deleteTargetPaymentId) return;
    setDeleting(true);
    try {
      await deleteGrocerySettlementPayment(actor, selectedMonthKey, deleteTargetPaymentId);
      setDeleteTargetPaymentId(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportReport = async (type: 'csv' | 'xlsx' | 'pdf') => {
    if (type === 'pdf') {
      await exportGrocerySettlementPdf(report, settlement);
      return;
    }
    const headers = ['পণ্যের নাম', 'ইংরেজি নাম', 'ক্যাটাগরি', 'পরিমাণ', 'একক', 'গড় দর (টাকা)', 'মোট ব্যয় (টাকা)'];
    const rows = report.products.map((p) => [
      p.productNameBn,
      p.productName,
      GROCERY_CATEGORY_BN[p.category] ?? p.category,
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
  const canRemoveEntry = canDelete('grocery') || profile?.role === 'super_admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">মাসিক বাজার হিসাব ও নিষ্পত্তি</h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
            {formatMonthLabelBn(selectedMonthKey)} · দিন-ভিত্তিক বাজার খতিয়ান ও সোহাগ ভাইয়ের নিষ্পত্তি হিসাব
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonthKey}
            onChange={(e) => setSelectedMonthKey(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-medium"
          />
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl overflow-x-auto max-w-full no-scrollbar">
            {[
              { id: 'report', label: 'দৈনিক ও মাসিক হিসাব' },
              ...(canAdd('grocery') ? [{ id: 'entry', label: '+ বাজার এন্ট্রি' }] : []),
              { id: 'settlement', label: 'নিষ্পত্তি ও পেমেন্ট' },
              { id: 'catalog', label: 'পণ্য ক্যাটালগ' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 no-print">
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">মোট মাসিক বাজার খরচ</div>
          <div className="text-lg sm:text-xl font-bold font-numeric mt-1">
            {formatBDT(report.totalSpentPaisa, useBengaliDigits)}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">
            {toBengaliDigits(report.purchaseCount)} বার বাজার · {toBengaliDigits(report.products.length)}টি পণ্য
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">গত মাসের সাথে তুলনা</div>
          <div
            className={`text-lg sm:text-xl font-bold font-numeric mt-1 ${
              monthDiffPaisa > 0 ? 'text-amber-700 dark:text-[#F2A93B]' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {monthDiffPaisa >= 0 ? '+' : ''}
            {formatBDT(monthDiffPaisa, useBengaliDigits)}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">
            গত মাস: {formatBDT(prevReport.totalSpentPaisa, useBengaliDigits)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">সোহাগ ভাইয়ের পরিশোধ</div>
          <div className="text-lg sm:text-xl font-bold font-numeric text-emerald-700 dark:text-emerald-400 mt-1">
            {formatBDT(paidPaisa, useBengaliDigits)}
          </div>
          <div className="text-[11px] sm:text-xs text-stone-500 mt-0.5">
            পূর্বের বকেয়া: {formatBDT(computedPrevUnpaidPaisa, useBengaliDigits)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4">
          <div className="text-xs text-stone-500">অবশিষ্ট পাওনা</div>
          <div className="text-lg sm:text-xl font-bold font-numeric text-rose-700 dark:text-rose-400 mt-1">
            {formatBDT(remainingDuePaisa, useBengaliDigits)}
          </div>
          <div className="text-[11px] sm:text-xs font-bold mt-0.5">
            {settlementStatus === 'PAID' ? (
              <span className="text-emerald-700 dark:text-emerald-400">পরিশোধিত (PAID)</span>
            ) : settlementStatus === 'PARTIALLY_PAID' ? (
              <span className="text-amber-700 dark:text-[#F2A93B]">আংশিক পরিশোধিত</span>
            ) : (
              <span className="text-rose-700 dark:text-rose-400">অপরিশোধিত (UNPAID)</span>
            )}
          </div>
        </div>
      </div>

      {/* TAB 1: DAILY PURCHASE ENTRY WITH MULTI-PRODUCT PICKER & SPLIT PAYMENT */}
      {subTab === 'entry' && canAdd('grocery') && (
        <form
          onSubmit={handleSavePurchase}
          className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 sm:p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-[#1E3A32] pb-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <ShoppingBasket className="w-5 h-5 text-[#0B5D4B] dark:text-emerald-400" />
              দৈনন্দিন বাজার ক্রয় এন্ট্রি
            </h2>
            <div className="text-sm sm:text-base font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
              মোট বিল: {formatBDT(purchaseTotalPreviewPaisa, useBengaliDigits)}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Date, Vendor, Memo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                placeholder="যেমন: কারওয়ান বাজার / স্বপ্ন"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">মেমো / রসিদ নম্বর</label>
              <input
                type="text"
                value={receiptName}
                onChange={(e) => setReceiptName(e.target.value)}
                placeholder="ঐচ্ছিক"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>
          </div>

          {/* STEP 1: MULTI-SELECT PRODUCT PICKER + AUTO-SAVE CUSTOM PRODUCT */}
          <div className="space-y-3 p-3.5 sm:p-4 rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/80 dark:border-[#1E3A32]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#10211C] dark:text-[#EEF2EF]">
                  ১. একসাথে একাধিক পণ্য বাছাই করুন ({toBengaliDigits(lines.length)}টি নির্বাচিত)
                </h3>
                <p className="text-xs text-stone-500">
                  টিক দিয়ে রেট ও তারিখ দিন · তালিকার বাইরের কাস্টম পণ্য যোগ করলে স্বয়ংক্রিয় সেভ হয়ে থাকবে
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="পণ্য খুঁজুন (যেমন: ডিম, চাল, মাছ)"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!showQuickCustom && pickerSearch.trim()) {
                      setQuickCustomNameBn(pickerSearch.trim());
                    }
                    if (!showQuickCustom && pickerCategory !== 'ALL') {
                      setQuickCustomCat(pickerCategory);
                    }
                    setShowQuickCustom((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#10211C] border border-[#0B5D4B]/40 text-[#0B5D4B] dark:text-emerald-400 text-xs font-semibold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> কাস্টম পণ্য (অটো-সেভ)
                </button>
                <button
                  type="button"
                  onClick={handleSelectMonthlyBillsPack}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-800 text-amber-800 dark:text-[#F2A93B] text-xs font-semibold whitespace-nowrap"
                >
                  মাসিক বিলসমূহ (৬টি)
                </button>
              </div>
            </div>

            {showQuickCustom && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#10211C] border border-[#0B5D4B]/30 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B5D4B] dark:text-emerald-400">
                    নতুন কাস্টম পণ্য / বিল যোগ করুন (একবার যোগ করলে ভবিষ্যতের জন্য অটো সেভ হবে)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickCustom(false)}
                    className="text-[11px] text-stone-400 hover:text-stone-600"
                  >
                    বন্ধ করুন
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={quickCustomNameBn}
                    onChange={(e) => setQuickCustomNameBn(e.target.value)}
                    placeholder="পণ্যের নাম (যেমন: কাঁচা পেঁপে / গিফট)"
                    className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  />
                  <select
                    value={quickCustomCat}
                    onChange={(e) => setQuickCustomCat(e.target.value)}
                    className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  >
                    {GROCERY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {GROCERY_CATEGORY_BN[c] ?? c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={quickCustomUnit}
                    onChange={(e) => setQuickCustomUnit(e.target.value)}
                    className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                  >
                    {GROCERY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={quickCustomPrice}
                    onChange={(e) => setQuickCustomPrice(e.target.value)}
                    placeholder="দর ৳ (ঐচ্ছিক)"
                    className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                  />
                  <button
                    type="button"
                    disabled={quickCustomSaving}
                    onClick={() => void handleQuickCreateAndPickCustom()}
                    className="sm:col-span-1 px-2.5 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {quickCustomSaving ? '...' : 'যোগ'}
                  </button>
                </div>
              </div>
            )}

            {/* Category filter strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setPickerCategory('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap border ${
                  pickerCategory === 'ALL'
                    ? 'bg-[#0B5D4B] text-white border-[#0B5D4B]'
                    : 'bg-white dark:bg-[#10211C] border-stone-200 dark:border-[#1E3A32] text-stone-600 dark:text-stone-300'
                }`}
              >
                সব পণ্য
              </button>
              {GROCERY_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPickerCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap border ${
                    pickerCategory === cat
                      ? 'bg-[#0B5D4B] text-white border-[#0B5D4B]'
                      : 'bg-white dark:bg-[#10211C] border-stone-200 dark:border-[#1E3A32] text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {GROCERY_CATEGORY_BN[cat] ?? cat}
                </button>
              ))}
            </div>

            {/* Multi-select product grid */}
            {filteredPickerProducts.length === 0 && pickerSearch.trim() ? (
              <div className="py-5 text-center space-y-2 bg-white dark:bg-[#10211C] rounded-xl border border-dashed border-stone-300 dark:border-[#1E3A32]">
                <p className="text-xs text-stone-500">
                  “{pickerSearch.trim()}” পণ্যটি তালিকায় পাওয়া যায়নি।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuickCustomNameBn(pickerSearch.trim());
                    setQuickCustomCat(pickerCategory !== 'ALL' ? pickerCategory : 'Vegetables');
                    setShowQuickCustom(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> “{pickerSearch.trim()}” কাস্টম পণ্য হিসেবে যোগ ও অটো-সেভ করুন
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 max-h-56 overflow-y-auto pr-1">
                {filteredPickerProducts.map((prod) => {
                  const picked = selectedProductIds.has(prod.id);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => toggleProductSelection(prod.id)}
                      className={`flex items-center justify-between gap-1.5 text-left px-2.5 py-2 rounded-xl border text-xs transition-colors ${
                        picked
                          ? 'bg-[#0B5D4B] text-white border-[#0B5D4B]'
                          : 'bg-white dark:bg-[#10211C] border-stone-200 dark:border-[#1E3A32] hover:border-[#0B5D4B]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{prod.nameBn}</div>
                        <div
                          className={`text-[10px] truncate ${
                            picked ? 'text-emerald-100' : 'text-stone-400'
                          }`}
                        >
                          {prod.defaultUnit}
                          {prod.defaultUnitPricePaisa
                            ? ` · ${formatBDT(prod.defaultUnitPricePaisa, useBengaliDigits)}`
                            : ''}
                        </div>
                      </div>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          picked
                            ? 'bg-white text-[#0B5D4B] border-white'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {picked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* STEP 2: SELECTED LINES QUANTITY & PRICE */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold">
                ২. নির্বাচিত পণ্যের পরিমাণ ও মূল্য ({toBengaliDigits(lines.length)}টি)
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {lines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLines([])}
                    className="text-xs text-rose-600 dark:text-rose-400 font-medium hover:underline"
                  >
                    সব সারি খালি করুন
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      {
                        productId: '',
                        quantity: '1',
                        unit: 'KG',
                        unitPrice: '',
                        isCustomDraft: true,
                        customNameBn: '',
                        customCategory: pickerCategory !== 'ALL' ? pickerCategory : 'Vegetables',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-[#F2A93B]"
                >
                  <Plus className="w-4 h-4" /> কাস্টম সারি (অটো-সেভ)
                </button>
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
                  <Plus className="w-4 h-4" /> তালিকা থেকে সারি যোগ
                </button>
              </div>
            </div>

            {lines.length === 0 ? (
              <div className="py-8 text-center rounded-xl border border-dashed border-stone-300 dark:border-[#1E3A32] text-xs text-stone-500">
                উপরের গ্রিড থেকে এক বা একাধিক পণ্যে ক্লিক করুন, অথবা “+ কাস্টম সারি (অটো-সেভ)” চাপুন।
              </div>
            ) : (
              <div className="space-y-2">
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
                      {line.isCustomDraft ? (
                        <div className="sm:col-span-4 grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            required
                            value={line.customNameBn ?? ''}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, customNameBn: e.target.value } : l))
                              )
                            }
                            placeholder="কাস্টম পণ্যের নাম *"
                            className="px-2.5 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#10211C] text-xs font-medium"
                          />
                          <select
                            value={line.customCategory ?? 'Vegetables'}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, customCategory: e.target.value } : l))
                              )
                            }
                            className="px-2 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-[11px]"
                          >
                            {GROCERY_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {GROCERY_CATEGORY_BN[c] ?? c}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <select
                          value={line.productId}
                          onChange={(e) => handleProductPick(idx, e.target.value)}
                          required
                          className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-medium"
                        >
                          <option value="">পণ্য বাছাই করুন...</option>
                          {activeProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nameBn} ({p.name})
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="grid grid-cols-3 sm:contents gap-2">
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
                          placeholder="একক দর ৳"
                          className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-xs font-numeric"
                        />
                      </div>
                      <div className="flex items-center justify-between sm:contents">
                        <div className="sm:col-span-1 text-right font-numeric text-xs font-bold">
                          {formatBDT(lineTotal, useBengaliDigits)}
                        </div>
                        <button
                          type="button"
                          onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                          className="sm:col-span-1 justify-self-end p-1.5 text-stone-400 hover:text-red-600"
                          aria-label="সারি বাদ দিন"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* STEP 3: PAYMENT METHOD (SINGLE OR SPLIT CASH + BKASH / NAGAD / BANGLA QR BANK) */}
          <div className="space-y-3 p-3.5 sm:p-4 rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/80 dark:border-[#1E3A32]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
                ৩. পেমেন্ট মাধ্যম (ক্যাশ, বিকাশ, নগদ বা বাংলা QR ব্যাংক)
              </div>
              <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setPaymentMode('single')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    paymentMode === 'single'
                      ? 'bg-[#0B5D4B] text-white'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  একক পেমেন্ট
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('split')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 ${
                    paymentMode === 'split'
                      ? 'bg-[#0B5D4B] text-white'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  <Split className="w-3.5 h-3.5" /> ভাগ করে পেমেন্ট (ক্যাশ + বিকাশ/বাংলা QR)
                </button>
              </div>
            </div>

            {paymentMode === 'single' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">পেমেন্ট অ্যাকাউন্ট *</label>
                  <select
                    value={accountId || accounts[0]?.id || ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAccountId(nextId);
                      const acc = accounts.find((a) => a.id === nextId);
                      setSingleMethodLabel(inferDefaultMethodForAccount(acc?.accountType));
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatBDT(a.currentBalancePaisa, useBengaliDigits)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">পরিশোধের ধরন (ঐচ্ছিক)</label>
                  <select
                    value={
                      singleMethodLabel ||
                      inferDefaultMethodForAccount(
                        accounts.find((a) => a.id === (accountId || accounts[0]?.id))?.accountType
                      )
                    }
                    onChange={(e) => setSingleMethodLabel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-sm"
                  >
                    {PAYMENT_METHOD_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    মোট বিল:{' '}
                    <strong className="font-numeric">
                      {formatBDT(purchaseTotalPreviewPaisa, useBengaliDigits)}
                    </strong>{' '}
                    · প্রদত্ত:{' '}
                    <strong className="font-numeric text-[#0B5D4B] dark:text-emerald-400">
                      {formatBDT(splitSumPaisa, useBengaliDigits)}
                    </strong>{' '}
                    ·{' '}
                    <span
                      className={
                        splitRemainingPaisa === 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                          : 'text-amber-700 dark:text-[#F2A93B] font-bold'
                      }
                    >
                      {splitRemainingPaisa === 0
                        ? 'হিসাব মিলেছে ✓'
                        : `বাকি: ${formatBDT(splitRemainingPaisa, useBengaliDigits)}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSplits((prev) => [
                        ...prev,
                        {
                          accountId: accounts[0]?.id ?? '',
                          methodLabel: 'বিকাশ (bKash)',
                          amount: '',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400"
                  >
                    <Plus className="w-3.5 h-3.5" /> আরেকটি মাধ্যম যোগ
                  </button>
                </div>

                {splits.map((sp, idx) => {
                  const defaultAccId =
                    idx === 0
                      ? accounts.find((a) => a.accountType === 'cash')?.id ?? accounts[0]?.id ?? ''
                      : accounts.find((a) => a.accountType === 'bank')?.id ??
                        accounts.find((a) => a.accountType === 'bkash')?.id ??
                        accounts[1]?.id ??
                        accounts[0]?.id ??
                        '';
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-[#10211C] p-2.5 rounded-xl border border-stone-200 dark:border-[#1E3A32]"
                    >
                      <select
                        value={sp.accountId || defaultAccId}
                        onChange={(e) => {
                          const acc = accounts.find((a) => a.id === e.target.value);
                          setSplits((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    accountId: e.target.value,
                                    methodLabel: inferDefaultMethodForAccount(acc?.accountType),
                                  }
                                : row
                            )
                          );
                        }}
                        className="sm:col-span-4 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={sp.methodLabel}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, methodLabel: e.target.value } : row))
                          )
                        }
                        className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                      >
                        {PAYMENT_METHOD_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={sp.amount}
                        onChange={(e) =>
                          setSplits((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row))
                          )
                        }
                        placeholder="টাকার পরিমাণ ৳"
                        className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                      />

                      <div className="sm:col-span-2 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleFillRemainingToSplit(idx)}
                          className="px-2 py-1.5 rounded-lg bg-stone-100 dark:bg-[#182E27] text-[11px] font-medium hover:bg-stone-200 whitespace-nowrap"
                          title="বাকি টাকা এই মাধ্যমে বসান"
                        >
                          বাকি বসান
                        </button>
                        {splits.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-stone-400 hover:text-red-600"
                            aria-label="বাদ দিন"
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
              disabled={submitting || lines.length === 0}
              className="py-2.5 px-6 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-sm font-semibold justify-self-end disabled:opacity-50"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'বাজার বিল সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: DAY-WISE LIST & DYNAMIC MONTHLY GROCERY REPORT */}
      {subTab === 'report' && (
        <div className="space-y-6">
          {/* Day-wise Purchase Register */}
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
                  দিন অনুযায়ী বাজার তালিকা ({formatMonthLabelBn(selectedMonthKey)})
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  প্রতিদিনের মোট খরচ, পেমেন্ট মাধ্যম (ক্যাশ / বিকাশ / নগদ / বাংলা QR) এবং ভুল এন্ট্রি বাতিলের সুবিধা
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canExport('grocery') && monthPurchases.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void exportMonthDayWiseGroceryPdf(selectedMonthKey, groceryPurchases, accounts)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-[#182E27]"
                  >
                    <FileDown className="w-3.5 h-3.5" /> দিন-ভিত্তিক সব PDF
                  </button>
                )}
                {canAdd('grocery') && (
                  <button
                    type="button"
                    onClick={() => setSubTab('entry')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> নতুন বাজার যোগ করুন
                  </button>
                )}
              </div>
            </div>

            {dayGroupedPurchases.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-400">
                {formatMonthLabelBn(selectedMonthKey)} মাসে এখনো কোনো বাজার এন্ট্রি করা হয়নি।
              </div>
            ) : (
              <div className="space-y-4">
                {dayGroupedPurchases.map((dayGroup) => (
                  <div
                    key={dayGroup.dateKey}
                    className="rounded-2xl border border-stone-200 dark:border-[#1E3A32] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-stone-50 dark:bg-[#0B1411] border-b border-stone-200 dark:border-[#1E3A32] flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-bold">
                        {formatDateBn(dayGroup.dateKey, useBengaliDigits)}{' '}
                        <span className="text-xs font-normal text-stone-500">
                          ({toBengaliDigits(dayGroup.purchases.length)}টি বাজার)
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        {canExport('grocery') && (
                          <button
                            type="button"
                            onClick={() =>
                              void exportDailyGroceryPdf(
                                computeDailyGroceryReport(groceryPurchases, dayGroup.dateKey),
                                accounts
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-white dark:bg-[#10211C] text-[11px] font-semibold hover:border-[#0B5D4B]"
                          >
                            <FileDown className="w-3 h-3 text-[#0B5D4B] dark:text-emerald-400" /> দৈনিক PDF
                          </button>
                        )}
                        <div className="text-sm font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                          দিনের মোট: {formatBDT(dayGroup.totalPaisa, useBengaliDigits)}
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-stone-100 dark:divide-[#182E27]">
                      {dayGroup.purchases.map((gp) => {
                        const splitsToShow =
                          gp.paymentSplits && gp.paymentSplits.length > 0
                            ? gp.paymentSplits
                            : [
                                {
                                  accountId: gp.accountId,
                                  amountPaisa: gp.totalAmountPaisa,
                                },
                              ];
                        return (
                          <div key={gp.id} className="p-4 space-y-2">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-sm">{gp.vendorName}</span>
                                  <span className="text-[11px] text-stone-500">
                                    · {formatDateTimeBn(gp.purchasedAt, useBengaliDigits)}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {splitsToShow.map((sp, i) => (
                                    <span
                                      key={i}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-[#172D26] text-[11px] font-medium text-stone-700 dark:text-stone-200"
                                    >
                                      {sp.methodLabel || getAccountName(sp.accountId)}:{' '}
                                      <strong className="font-numeric">
                                        {formatBDT(sp.amountPaisa, useBengaliDigits)}
                                      </strong>
                                    </span>
                                  ))}
                                </div>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="font-numeric font-bold text-sm sm:text-base text-[#0B5D4B] dark:text-emerald-400">
                                  {formatBDT(gp.totalAmountPaisa, useBengaliDigits)}
                                </span>
                                {canRemoveEntry && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTargetPurchase(gp)}
                                    title="ভুল এন্ট্রি মুছে ফেলুন"
                                    className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                              {gp.items
                                .map(
                                  (it) =>
                                    `${it.productNameBn} (${useBengaliDigits ? toBengaliDigits(it.quantity) : it.quantity} ${it.unit} · ${formatBDT(it.lineTotalPaisa, useBengaliDigits)})`
                                )
                                .join(' · ')}
                            </div>

                            {gp.notes && (
                              <div className="text-[11px] text-stone-500">নোট: {gp.notes}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Month-end Grouped Breakdown (Kacha Bazar rolled up + Fruits + Medical + 6 Monthly Bills) */}
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  মাস শেষে গ্রুপ-ভিত্তিক হিসাব ({formatMonthLabelBn(selectedMonthKey)})
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  দৈনিক কাঁচাবাজারগুলো মাস শেষে একত্রে যোগ হয়েছে এবং গ্যাস, বিদ্যুৎ, ইন্টারনেট, রাহিম, কাজের মহিলা ও দুধ বিল আলাদা গ্রুপে বিভক্ত
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                <div className="text-[11px] text-stone-500">কাঁচাবাজার ও দৈনিক বাজার (একত্রে)</div>
                <div className="text-base sm:text-lg font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400 mt-1">
                  {formatBDT(report.groupedBreakdown.kachaBazarTotalPaisa, useBengaliDigits)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                <div className="text-[11px] text-stone-500">ফল কেনার খরচ</div>
                <div className="text-base sm:text-lg font-bold font-numeric mt-1">
                  {formatBDT(report.groupedBreakdown.fruitsTotalPaisa, useBengaliDigits)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                <div className="text-[11px] text-stone-500">মেডিক্যাল সংক্রান্ত খরচ</div>
                <div className="text-base sm:text-lg font-bold font-numeric text-rose-700 dark:text-rose-400 mt-1">
                  {formatBDT(report.groupedBreakdown.medicalTotalPaisa, useBengaliDigits)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                <div className="text-[11px] text-stone-500">মাসিক বিলসমূহ (মোট)</div>
                <div className="text-base sm:text-lg font-bold font-numeric text-amber-700 dark:text-[#F2A93B] mt-1">
                  {formatBDT(report.groupedBreakdown.monthlyBillsTotalPaisa, useBengaliDigits)}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-stone-100 dark:border-[#1E3A32]">
              <div className="text-xs font-bold text-stone-500 mb-2">
                মাসিক বিলের আলাদা গ্রুপ বিভাজন
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {report.groupedBreakdown.monthlyBillGroups.map((bg) => (
                  <div
                    key={bg.key}
                    className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/60 dark:border-[#1E3A32]"
                  >
                    <div className="text-[11px] text-stone-500 truncate">{bg.labelBn}</div>
                    <div className="text-sm font-bold font-numeric mt-0.5">
                      {formatBDT(bg.totalSpentPaisa, useBengaliDigits)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Product-wise Monthly Summary */}
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">
                  পণ্যভিত্তিক মাসিক সারসংক্ষেপ ({formatMonthLabelBn(selectedMonthKey)})
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  শুধুমাত্র এই মাসে কেনা পণ্যসমূহ প্রদর্শিত হচ্ছে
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
                    onClick={() => void handleExportReport('pdf')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-medium"
                  >
                    <FileDown className="w-3.5 h-3.5" /> PDF
                  </button>
                </div>
              )}
            </div>

            {report.products.length === 0 ? (
              <div className="py-8 text-center text-sm text-stone-400">
                কোনো পণ্যের হিসাব নেই।
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-xs text-stone-500">
                        <th className="py-2.5">পণ্যের নাম</th>
                        <th className="py-2.5">ক্যাটাগরি</th>
                        <th className="py-2.5 text-right">মোট পরিমাণ</th>
                        <th className="py-2.5 text-right">গড় দর</th>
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
                          <td className="py-2.5 text-right font-numeric font-semibold whitespace-nowrap">
                            {useBengaliDigits ? toBengaliDigits(p.totalQuantity) : p.totalQuantity} {p.unit}
                          </td>
                          <td className="py-2.5 text-right font-numeric text-stone-600 dark:text-stone-300 whitespace-nowrap">
                            {formatBDT(p.weightedAvgPricePaisa, useBengaliDigits)} / {p.unit}
                          </td>
                          <td className="py-2.5 text-right font-numeric font-bold whitespace-nowrap">
                            {formatBDT(p.totalSpentPaisa, useBengaliDigits)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="lg:col-span-4 bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32] rounded-2xl p-4 space-y-3 h-fit">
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
        </div>
      )}

      {/* TAB 3: MONTHLY SETTLEMENT FOR SOHAG BHAI */}
      {subTab === 'settlement' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 space-y-5 relative">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 dark:border-[#1E3A32] pb-4">
              <div className="flex items-center gap-3">
                <BrandMark size={40} />
                <div>
                  <div className="text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400">
                    হিসাবনামা · মাসিক বাজার স্টেটমেন্ট
                  </div>
                  <h2 className="text-xl font-bold mt-0.5">
                    {formatMonthLabelBn(selectedMonthKey)} — সোহাগ ভাই প্রদেয় হিসাব
                  </h2>
                </div>
              </div>

              {settlementStatus === 'PAID' && (
                <div className="border-2 border-emerald-700 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400 px-3 py-1 rounded-lg font-bold text-sm tracking-widest rotate-[-4deg] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> PAID
                </div>
              )}
            </div>

            <div className="space-y-2 text-sm">
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32] space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-stone-600 dark:text-stone-300">কাঁচাবাজার ও দৈনিক বাজার (একত্রে)</span>
                  <span className="font-numeric font-semibold">
                    {formatBDT(report.groupedBreakdown.kachaBazarTotalPaisa, useBengaliDigits)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600 dark:text-stone-300">ফল কেনার খরচ</span>
                  <span className="font-numeric font-semibold">
                    {formatBDT(report.groupedBreakdown.fruitsTotalPaisa, useBengaliDigits)}
                  </span>
                </div>
                {report.groupedBreakdown.medicalTotalPaisa > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-600 dark:text-stone-300">মেডিক্যাল সংক্রান্ত খরচ</span>
                    <span className="font-numeric font-semibold">
                      {formatBDT(report.groupedBreakdown.medicalTotalPaisa, useBengaliDigits)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-stone-200/70 dark:border-[#1E3A32]">
                  <span className="text-stone-700 dark:text-stone-200 font-semibold">মাসিক বিলসমূহ (মোট)</span>
                  <span className="font-numeric font-semibold">
                    {formatBDT(report.groupedBreakdown.monthlyBillsTotalPaisa, useBengaliDigits)}
                  </span>
                </div>
                {report.groupedBreakdown.monthlyBillGroups.some((b) => b.totalSpentPaisa > 0) && (
                  <div className="pl-3 space-y-1 text-[11px] text-stone-500">
                    {report.groupedBreakdown.monthlyBillGroups
                      .filter((b) => b.totalSpentPaisa > 0)
                      .map((bg) => (
                        <div key={bg.key} className="flex justify-between">
                          <span>· {bg.labelBn}</span>
                          <span className="font-numeric">
                            {formatBDT(bg.totalSpentPaisa, useBengaliDigits)}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="flex justify-between pt-1">
                <span className="text-stone-600 dark:text-stone-300">চলতি মাসের সর্বমোট বাজার ও বিল</span>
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
                onClick={() => void exportGrocerySettlementPdf(report, settlement)}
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
                          {formatDateTimeBn(p.paidAt, useBengaliDigits)} · {p.method}
                        </div>
                        <div className="text-stone-500">রেফারেন্স: {p.reference}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-numeric font-bold text-emerald-700 dark:text-emerald-400">
                          {formatBDT(p.amountPaisa, useBengaliDigits)}
                        </span>
                        {canRemoveEntry && (
                          <button
                            type="button"
                            onClick={() => setDeleteTargetPaymentId(p.id)}
                            className="p-1 text-stone-400 hover:text-red-600 no-print"
                            title="ভুল পেমেন্ট বাতিল করুন"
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
                    <option value="বাংলা QR / ব্যাংক ট্রান্সফার">বাংলা QR / ব্যাংক</option>
                    <option value="বিকাশ (bKash)">বিকাশ</option>
                    <option value="নগদ (Nagad)">নগদ</option>
                    <option value="হাতে নগদ (Cash)">হাতে নগদ</option>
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
                  placeholder="ডিফল্ট দর ৳"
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

          <div
            className={`${
              canAdd('grocery') ? 'lg:col-span-8' : 'lg:col-span-12'
            } bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4`}
          >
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

      {/* Confirmation Modal for Deleting Wrong Grocery Purchase */}
      <ConfirmActionModal
        open={Boolean(deleteTargetPurchase)}
        title="ভুল বাজার এন্ট্রি মুছে ফেলবেন?"
        description="এই বাজার বিলটি মুছে ফেললে সংশ্লিষ্ট পেমেন্ট অ্যাকাউন্টের টাকা ফেরত যোগ হবে এবং মাসিক বাজার হিসাব ও নিষ্পত্তি বকেয়া স্বয়ংক্রিয়ভাবে হালনাগাদ হবে।"
        details={
          deleteTargetPurchase
            ? `${formatDateTimeBn(deleteTargetPurchase.purchasedAt, useBengaliDigits)} · ${deleteTargetPurchase.vendorName} · মোট ${formatBDT(deleteTargetPurchase.totalAmountPaisa, useBengaliDigits)}`
            : undefined
        }
        busy={deleting}
        onConfirm={handleConfirmDeletePurchase}
        onClose={() => !deleting && setDeleteTargetPurchase(null)}
      />

      {/* Confirmation Modal for Deleting Wrong Settlement Payment */}
      <ConfirmActionModal
        open={Boolean(deleteTargetPaymentId)}
        title="ভুল নিষ্পত্তি পেমেন্ট মুছে ফেলবেন?"
        description="এই পেমেন্ট এন্ট্রিটি বাতিল করলে গ্রহণকারী অ্যাকাউন্টের ব্যালেন্স সমন্বয় হবে এবং অবশিষ্ট বকেয়া পুনরায় গণনা করা হবে।"
        busy={deleting}
        onConfirm={handleConfirmDeletePayment}
        onClose={() => !deleting && setDeleteTargetPaymentId(null)}
      />
    </div>
  );
}
