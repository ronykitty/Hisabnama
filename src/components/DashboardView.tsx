import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Scale,
  Database,
  Plus,
} from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import {
  computeIncomeVsExpenseSummary,
  computeMonthlyGroceryReport,
  formatBDT,
  formatMonthLabelBn,
  getPreviousMonthKey,
  paisaToBdtNumber,
  toBengaliDigits,
} from '../lib/money.ts';
import { GROCERY_CATEGORY_BN } from '../lib/seedData.ts';
import { loadRealisticSampleData } from '../lib/ledgerService.ts';

const CHART_COLORS = ['#0B5D4B', '#F2A93B', '#0EA5E9', '#8B5CF6', '#EC4899', '#64748B'];

function formatCompactAxisBdt(value: number, useBengaliDigits: boolean): string {
  const abs = Math.abs(value);
  let out = '';
  if (abs >= 100000) {
    out = `৳${(value / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  } else if (abs >= 1000) {
    out = `৳${(value / 1000).toFixed(0)}k`;
  } else {
    out = `৳${Math.round(value)}`;
  }
  return useBengaliDigits ? toBengaliDigits(out) : out;
}

export function DashboardView({ onOpenQuickAdd }: { onOpenQuickAdd: () => void }) {
  const {
    firebaseUser,
    profile,
    summaries,
    personalTransactions,
    groceryPurchases,
    selectedMonthKey,
    useBengaliDigits,
    canView,
  } = useHisab();

  const [rangeFilter, setRangeFilter] = useState<'current_month' | 'prev_month' | 'current_year' | 'prev_year' | 'all'>('current_month');
  const [trendMode, setTrendMode] = useState<'area' | 'bar'>('area');
  const [donutScope, setDonutScope] = useState<'personal' | 'grocery'>('personal');
  const [activeSliceIdx, setActiveSliceIdx] = useState<number | null>(null);
  const [seeding, setSeeding] = useState(false);

  const currentYear = selectedMonthKey.slice(0, 4);
  const prevYear = String(Number(currentYear) - 1);
  const prevMonthKey = getPreviousMonthKey(selectedMonthKey);

  const filteredPersonalTx = useMemo(() => {
    return personalTransactions.filter((t) => {
      if (rangeFilter === 'current_month') return t.monthKey === selectedMonthKey;
      if (rangeFilter === 'prev_month') return t.monthKey === prevMonthKey;
      if (rangeFilter === 'current_year') return t.monthKey.startsWith(currentYear);
      if (rangeFilter === 'prev_year') return t.monthKey.startsWith(prevYear);
      return true;
    });
  }, [personalTransactions, rangeFilter, selectedMonthKey, prevMonthKey, currentYear, prevYear]);

  const activePersonalSummary = useMemo(
    () => computeIncomeVsExpenseSummary(filteredPersonalTx),
    [filteredPersonalTx]
  );

  // Monthly Income vs Expense & Market Trend (from real records)
  const monthlyTrendData = useMemo(() => {
    const map = new Map<string, { month: string; income: number; expense: number; grocery: number }>();
    for (const tx of personalTransactions) {
      const entry = map.get(tx.monthKey) ?? {
        month: tx.monthKey,
        income: 0,
        expense: 0,
        grocery: 0,
      };
      const val = paisaToBdtNumber(tx.isReversal ? -tx.amountPaisa : tx.amountPaisa);
      if (tx.type === 'income') entry.income += val;
      else entry.expense += val;
      map.set(tx.monthKey, entry);
    }
    for (const gp of groceryPurchases) {
      const entry = map.get(gp.monthKey) ?? {
        month: gp.monthKey,
        income: 0,
        expense: 0,
        grocery: 0,
      };
      entry.grocery += paisaToBdtNumber(gp.totalAmountPaisa);
      map.set(gp.monthKey, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6)
      .map((item) => ({
        ...item,
        income: Math.round(item.income),
        expense: Math.round(item.expense),
        grocery: Math.round(item.grocery),
        label: formatMonthLabelBn(item.month),
      }));
  }, [personalTransactions, groceryPurchases]);

  const categoryExpenseData = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of filteredPersonalTx) {
      if (tx.type !== 'expense') continue;
      const val = paisaToBdtNumber(tx.isReversal ? -tx.amountPaisa : tx.amountPaisa);
      map.set(tx.categoryName, (map.get(tx.categoryName) ?? 0) + val);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value: Math.round(value) }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [filteredPersonalTx]);

  const groceryDonutData = useMemo(() => {
    const rep = computeMonthlyGroceryReport(groceryPurchases, selectedMonthKey);
    return rep.categoryTotals
      .map((ct) => ({
        name: GROCERY_CATEGORY_BN[ct.category] ?? ct.category,
        value: Math.round(paisaToBdtNumber(ct.totalSpentPaisa)),
      }))
      .filter((d) => d.value > 0)
      .slice(0, 6);
  }, [groceryPurchases, selectedMonthKey]);

  const activeDonutData = donutScope === 'personal' ? categoryExpenseData : groceryDonutData;
  const activeDonutTotal = useMemo(
    () => activeDonutData.reduce((s, d) => s + d.value, 0),
    [activeDonutData]
  );
  const focusedSlice =
    activeSliceIdx !== null && activeDonutData[activeSliceIdx]
      ? activeDonutData[activeSliceIdx]
      : null;

  const hasAnyData = personalTransactions.length > 0 || groceryPurchases.length > 0;

  const handleLoadSample = async () => {
    if (!firebaseUser || !profile) return;
    setSeeding(true);
    try {
      await loadRealisticSampleData({
        uid: firebaseUser.uid,
        email: profile.email,
        ownerId: profile.workspaceOwnerUid,
      });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">আর্থিক ড্যাশবোর্ড</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {formatMonthLabelBn(selectedMonthKey)} · পৃথক ও স্বতন্ত্র খতিয়ান সারসংক্ষেপ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-xl overflow-x-auto no-scrollbar max-w-full">
            {[
              { id: 'current_month', label: 'চলতি মাস' },
              { id: 'prev_month', label: 'পূর্ববর্তী মাস' },
              { id: 'current_year', label: 'চলতি বছর' },
              { id: 'all', label: 'সর্বমোট' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setRangeFilter(f.id as typeof rangeFilter)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  rangeFilter === f.id
                    ? 'bg-white dark:bg-[#0B5D4B] text-[#10211C] dark:text-white'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {(canView('personal') || canView('grocery')) && (
            <button
              onClick={onOpenQuickAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> দ্রুত এন্ট্রি
            </button>
          )}
        </div>
      </div>

      {/* First-run empty helper for Super Admin */}
      {!hasAnyData && profile?.role === 'super_admin' && (
        <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold">আপনার খাতা এখন খালি — প্রথম হিসাব শুরু করুন</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              আপনার সকল ক্যাটাগরি, অ্যাকাউন্ট এবং বাজার পণ্য প্রস্তুত রয়েছে। চাইলে নমুনা ডেটা লোড করে যাচাই করতে পারেন, অথবা সরাসরি হিসাব শুরু করুন।
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={handleLoadSample}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#0B5D4B] text-[#0B5D4B] dark:text-emerald-400 dark:border-emerald-500 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-[#143028] transition-colors disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'লোড হচ্ছে...' : 'নমুনা ডেটা লোড করুন'}
            </button>
          </div>
        </div>
      )}

      {/* 1. PERSONAL DASHBOARD (INCOME VS EXPENSE) */}
      {canView('personal') && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-bold">১. ব্যক্তিগত আয় ও ব্যয় (Personal Dashboard)</h2>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              কাস্টোডিয়াল, ট্রান্সফার ও অব্যবহৃত ফান্ড বাদে
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <span>ব্যক্তিগত আয়</span>
                <ArrowUpRight className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold font-numeric text-emerald-700 dark:text-emerald-400">
                {formatBDT(activePersonalSummary.totalIncomePaisa, useBengaliDigits)}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">
                ডিরেক্ট ফান্ড উদ্বৃত্তসহ
              </div>
            </div>

            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <span>ব্যক্তিগত ব্যয়</span>
                <ArrowDownRight className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-bold font-numeric text-rose-700 dark:text-rose-400">
                {formatBDT(activePersonalSummary.totalExpensePaisa, useBengaliDigits)}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">
                ভ্রমণ, মেডিক্যাল ও ব্যক্তিগত খরচ
              </div>
            </div>

            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <span>নিট উদ্বৃত্ত / ঘাটতি</span>
                <Scale className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
              </div>
              <div
                className={`text-2xl font-bold font-numeric ${
                  activePersonalSummary.status === 'surplus'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : activePersonalSummary.status === 'deficit'
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-stone-800 dark:text-stone-200'
                }`}
              >
                {formatBDT(activePersonalSummary.netBalancePaisa, useBengaliDigits)}
              </div>
              <div className="text-xs font-medium">
                {activePersonalSummary.status === 'surplus' && (
                  <span className="text-emerald-700 dark:text-emerald-400">ইতিবাচক উদ্বৃত্ত (Surplus)</span>
                )}
                {activePersonalSummary.status === 'deficit' && (
                  <span className="text-red-700 dark:text-red-400">নেতিবাচক ঘাটতি (Deficit)</span>
                )}
                {activePersonalSummary.status === 'balanced' && (
                  <span className="text-stone-500">আয়-ব্যয় সমান (Balanced)</span>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-2">
              <div className="text-xs text-stone-500 dark:text-stone-400">সর্বকালীন নিট ব্যক্তিগত সঞ্চয়</div>
              <div className="text-2xl font-bold font-numeric">
                {formatBDT(summaries.allTimePersonal.netBalancePaisa, useBengaliDigits)}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">
                শুরু থেকে এখন পর্যন্ত
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. SOHAG BHAI DASHBOARD */}
      {(canView('grocery') || canView('direct_funds') || canView('custodial')) && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-bold">২. সোহাগ ভাইয়ের হিসাব (Sohag Bhai Ledgers)</h2>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              বাজার, ডিরেক্ট ফান্ড ও কাস্টোডিয়াল ব্যালেন্স সম্পূর্ণ পৃথক
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {canView('grocery') && (
              <>
                <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-1.5">
                  <div className="text-xs text-stone-500 dark:text-stone-400">মাসিক বাজার ও বিল</div>
                  <div className="text-xl font-bold font-numeric">
                    {formatBDT(summaries.monthGroceryTotalPaisa, useBengaliDigits)}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    পরিশোধিত: {formatBDT(summaries.monthGroceryPaidPaisa, useBengaliDigits)}
                  </div>
                </div>
                <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-1.5">
                  <div className="text-xs text-stone-500 dark:text-stone-400">মাসিক বাজার বকেয়া</div>
                  <div className="text-xl font-bold font-numeric text-amber-700 dark:text-[#F2A93B]">
                    {formatBDT(summaries.monthGroceryDuePaisa, useBengaliDigits)}
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    সর্বমোট বকেয়া: {formatBDT(summaries.totalGroceryDuePaisa, useBengaliDigits)}
                  </div>
                </div>
              </>
            )}

            {canView('direct_funds') && (
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-1.5">
                <div className="text-xs text-stone-500 dark:text-stone-400">অবশিষ্ট ডিরেক্ট ফান্ড</div>
                <div className="text-xl font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                  {formatBDT(summaries.directFundsRemainingPaisa, useBengaliDigits)}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  প্রাপ্ত {formatBDT(summaries.directFundsReceivedPaisa, useBengaliDigits)} · ব্যয় {formatBDT(summaries.directFundsSpentPaisa, useBengaliDigits)}
                </div>
              </div>
            )}

            {canView('custodial') && (
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-1.5">
                <div className="text-xs text-stone-500 dark:text-stone-400">কাস্টোডিয়াল ব্যালেন্স (তাঁর টাকা)</div>
                <div className="text-xl font-bold font-numeric text-amber-700 dark:text-[#F2A93B]">
                  {formatBDT(summaries.custodialBalancePaisa, useBengaliDigits)}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  আপনার নিট সম্পদ থেকে পৃথক
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. OVERALL ASSETS & LIABILITIES */}
      {canView('accounts') && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-bold">৩. সামগ্রিক সম্পদ ও দায় (Overall Balance Sheet)</h2>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              মোট অ্যাকাউন্ট স্থিতি: {formatBDT(summaries.totalAccountsBalancePaisa, useBengaliDigits)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 space-y-1">
              <div className="text-xs text-stone-500 dark:text-stone-400">হাতে নগদ (Cash)</div>
              <div className="text-lg font-bold font-numeric">
                {formatBDT(summaries.cashBalancePaisa, useBengaliDigits)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 space-y-1">
              <div className="text-xs text-stone-500 dark:text-stone-400">ব্যাংক ব্যালেন্স</div>
              <div className="text-lg font-bold font-numeric">
                {formatBDT(summaries.bankBalancePaisa, useBengaliDigits)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 space-y-1">
              <div className="text-xs text-stone-500 dark:text-stone-400">বিকাশ / নগদ / রকেট</div>
              <div className="text-lg font-bold font-numeric">
                {formatBDT(summaries.mfsBalancePaisa, useBengaliDigits)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 space-y-1">
              <div className="text-xs text-stone-500 dark:text-stone-400">নিজস্ব নিট সম্পদ</div>
              <div className="text-lg font-bold font-numeric text-emerald-700 dark:text-emerald-400">
                {formatBDT(summaries.totalPersonalAssetsPaisa, useBengaliDigits)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 space-y-1">
              <div className="text-xs text-stone-500 dark:text-stone-400">পাওনা (Receivables)</div>
              <div className="text-lg font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                {formatBDT(summaries.receivablesPaisa, useBengaliDigits)}
              </div>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 space-y-1">
              <div className="text-xs text-stone-500 dark:text-stone-400">দেনা ও ঋণ</div>
              <div className="text-lg font-bold font-numeric text-rose-700 dark:text-rose-400">
                {formatBDT(summaries.payablesPaisa + summaries.loansOutstandingPaisa, useBengaliDigits)}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. MODERN EXECUTIVE ANALYTICS CHARTS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Cashflow Trend Card */}
        <div className="lg:col-span-7 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold tracking-tight">আর্থিক প্রবাহ ও মাসিক প্রবণতা</h3>
              <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 dark:text-stone-400 mt-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0B5D4B]" /> ব্যক্তিগত আয়
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E11D48]" /> ব্যক্তিগত ব্যয়
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F2A93B]" /> বাজার ও বিল
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#0B1411] rounded-xl border border-stone-200/70 dark:border-[#1E3A32]">
              <button
                type="button"
                onClick={() => setTrendMode('area')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  trendMode === 'area'
                    ? 'bg-white dark:bg-[#0B5D4B] text-[#10211C] dark:text-white shadow-xs'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                স্মার্ট কার্ভ
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('bar')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  trendMode === 'bar'
                    ? 'bg-white dark:bg-[#0B5D4B] text-[#10211C] dark:text-white shadow-xs'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                কলাম তুলনা
              </button>
            </div>
          </div>

          {monthlyTrendData.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-xs text-stone-400 border border-dashed border-stone-200 dark:border-[#1E3A32] rounded-xl">
              এখনো কোনো মাসিক লেনদেন নেই — নতুন এন্ট্রি যোগ করলে গ্রাফ দেখা যাবে
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {trendMode === 'area' ? (
                  <AreaChart data={monthlyTrendData} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradIncome" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0B5D4B" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#0B5D4B" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="gradExpense" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#E11D48" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#E11D48" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="gradGrocery" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#F2A93B" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#F2A93B" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.18} />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      dy={6}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatCompactAxisBdt(Number(v), useBengaliDigits)}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0]?.payload as
                          | { income: number; expense: number; grocery: number }
                          | undefined;
                        const net = (row?.income ?? 0) - (row?.expense ?? 0);
                        return (
                          <div className="bg-white/95 dark:bg-[#0D1A15]/95 backdrop-blur-md border border-stone-200 dark:border-[#1E3A32] rounded-xl p-3 shadow-lg text-xs space-y-1.5 min-w-44">
                            <div className="font-bold text-[#10211C] dark:text-[#EEF2EF] border-b border-stone-100 dark:border-[#1E3A32] pb-1">
                              {label}
                            </div>
                            {payload.map((entry) => (
                              <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300">
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: entry.color }}
                                  />
                                  {entry.name}
                                </span>
                                <span className="font-numeric font-bold text-[#10211C] dark:text-white">
                                  {formatBDT(Number(entry.value ?? 0) * 100, useBengaliDigits)}
                                </span>
                              </div>
                            ))}
                            <div className="pt-1 border-t border-stone-100 dark:border-[#1E3A32] flex items-center justify-between font-semibold">
                              <span className="text-stone-500">ব্যক্তিগত নিট</span>
                              <span
                                className={`font-numeric ${
                                  net >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {net >= 0 ? '+' : ''}
                                {formatBDT(net * 100, useBengaliDigits)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="income"
                      name="ব্যক্তিগত আয়"
                      stroke="#0B5D4B"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#gradIncome)"
                      activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="expense"
                      name="ব্যক্তিগত ব্যয়"
                      stroke="#E11D48"
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#gradExpense)"
                      activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="grocery"
                      name="বাজার ও বিল"
                      stroke="#F2A93B"
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#gradGrocery)"
                      activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
                    />
                  </AreaChart>
                ) : (
                  <BarChart data={monthlyTrendData} margin={{ top: 10, right: 12, left: -6, bottom: 0 }} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.18} />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      dy={6}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatCompactAxisBdt(Number(v), useBengaliDigits)}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(11, 93, 75, 0.06)' }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        return (
                          <div className="bg-white/95 dark:bg-[#0D1A15]/95 backdrop-blur-md border border-stone-200 dark:border-[#1E3A32] rounded-xl p-3 shadow-lg text-xs space-y-1.5 min-w-44">
                            <div className="font-bold text-[#10211C] dark:text-[#EEF2EF] border-b border-stone-100 dark:border-[#1E3A32] pb-1">
                              {label}
                            </div>
                            {payload.map((entry) => (
                              <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300">
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: entry.color }}
                                  />
                                  {entry.name}
                                </span>
                                <span className="font-numeric font-bold text-[#10211C] dark:text-white">
                                  {formatBDT(Number(entry.value ?? 0) * 100, useBengaliDigits)}
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="income" name="ব্যক্তিগত আয়" fill="#0B5D4B" radius={[6, 6, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="expense" name="ব্যক্তিগত ব্যয়" fill="#E11D48" radius={[6, 6, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="grocery" name="বাজার ও বিল" fill="#F2A93B" radius={[6, 6, 0, 0]} maxBarSize={24} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Modern Interactive Donut + Proportion Bars */}
        <div className="lg:col-span-5 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold tracking-tight">খরচের খাত বিভাজন</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                শীর্ষ খাতসমূহের অনুপাত বিশ্লেষণ
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#0B1411] rounded-xl border border-stone-200/70 dark:border-[#1E3A32]">
              <button
                type="button"
                onClick={() => {
                  setDonutScope('personal');
                  setActiveSliceIdx(null);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  donutScope === 'personal'
                    ? 'bg-white dark:bg-[#0B5D4B] text-[#10211C] dark:text-white shadow-xs'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                ব্যক্তিগত
              </button>
              <button
                type="button"
                onClick={() => {
                  setDonutScope('grocery');
                  setActiveSliceIdx(null);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  donutScope === 'grocery'
                    ? 'bg-white dark:bg-[#0B5D4B] text-[#10211C] dark:text-white shadow-xs'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                বাজার ও বিল
              </button>
            </div>
          </div>

          {activeDonutData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-stone-400 border border-dashed border-stone-200 dark:border-[#1E3A32] rounded-xl">
              এই সময়সীমায় কোনো খরচের তথ্য নেই
            </div>
          ) : (
            <>
              <div className="relative h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activeDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={86}
                      paddingAngle={3}
                      cornerRadius={6}
                      stroke="none"
                      onMouseEnter={(_, index) => setActiveSliceIdx(index)}
                      onMouseLeave={() => setActiveSliceIdx(null)}
                    >
                      {activeDonutData.map((_, i) => (
                        <Cell
                          key={i}
                          fill={CHART_COLORS[i % CHART_COLORS.length]}
                          opacity={activeSliceIdx === null || activeSliceIdx === i ? 1 : 0.45}
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>

                {/* Live Center Metric Readout */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                  <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate max-w-[125px]">
                    {focusedSlice ? focusedSlice.name : 'মোট ব্যয়'}
                  </span>
                  <span className="text-base font-bold font-numeric text-[#10211C] dark:text-white mt-0.5">
                    {formatBDT((focusedSlice ? focusedSlice.value : activeDonutTotal) * 100, useBengaliDigits)}
                  </span>
                  {focusedSlice && activeDonutTotal > 0 && (
                    <span className="text-[11px] font-semibold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                      {useBengaliDigits
                        ? toBengaliDigits(Math.round((focusedSlice.value / activeDonutTotal) * 100))
                        : Math.round((focusedSlice.value / activeDonutTotal) * 100)}
                      %
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-[#1E3A32]">
                {activeDonutData.map((c, idx) => {
                  const pct = activeDonutTotal > 0 ? Math.round((c.value / activeDonutTotal) * 100) : 0;
                  const color = CHART_COLORS[idx % CHART_COLORS.length];
                  return (
                    <div
                      key={c.name}
                      onMouseEnter={() => setActiveSliceIdx(idx)}
                      onMouseLeave={() => setActiveSliceIdx(null)}
                      className="space-y-1 cursor-default"
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span className="truncate font-medium">{c.name}</span>
                        </span>
                        <span className="font-numeric font-semibold whitespace-nowrap">
                          {formatBDT(c.value * 100, useBengaliDigits)}{' '}
                          <span className="text-stone-400 font-normal">
                            ({useBengaliDigits ? toBengaliDigits(pct) : pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-[#172D26] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(4, pct)}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
