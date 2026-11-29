import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Shield, UserPlus, Database } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import {
  computeMonthlyGroceryReport,
  formatBDT,
  formatDateBn,
  formatMonthLabelBn,
  paisaToBdtNumber,
  toBengaliDigits,
} from '../lib/money.ts';
import { ALL_MODULES, createRolePermissions, ROLE_LABELS } from '../lib/permissions.ts';
import { GROCERY_CATEGORY_BN } from '../lib/seedData.ts';
import {
  buildWorkspaceBackupJson,
  loadRealisticSampleData,
  saveWorkspaceMember,
} from '../lib/ledgerService.ts';
import { exportStructuredPdf, exportToCSV, exportToExcel } from '../lib/exporters.ts';
import type { ModuleKey, PermissionFlags, PermissionMatrix, RoleKey } from '../types/accounting.ts';

export function ReportsAdminView({ initialTab = 'reports' }: { initialTab?: 'reports' | 'admin' }) {
  const {
    firebaseUser,
    profile,
    accounts,
    personalTransactions,
    groceryPurchases,
    grocerySettlements,
    directFunds,
    custodialEntries,
    cashExchanges,
    contacts,
    workspaceMembers,
    auditLogs,
    selectedMonthKey,
    useBengaliDigits,
    canView,
    canExport,
  } = useHisab();

  const [tab, setTab] = useState<'reports' | 'admin'>(initialTab);
  const [reportMonth, setReportMonth] = useState(selectedMonthKey);
  const [reportYear, setReportYear] = useState(selectedMonthKey.slice(0, 4));

  // Admin User Form
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<RoleKey>('family_viewer');
  const [perms, setPerms] = useState<PermissionMatrix>(() => createRolePermissions('family_viewer'));
  const [busy, setBusy] = useState(false);
  const [exportingKey, setExportingKey] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState('');

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const handleRoleChange = (nextRole: RoleKey) => {
    setRole(nextRole);
    setPerms(createRolePermissions(nextRole));
  };

  const togglePerm = (mod: ModuleKey, flag: keyof PermissionFlags) => {
    setPerms((prev) => ({
      ...prev,
      [mod]: { ...prev[mod], [flag]: !prev[mod][flag] },
    }));
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || profile?.role !== 'super_admin') return;
    setBusy(true);
    setStatusMsg('');
    try {
      await saveWorkspaceMember(actor, {
        username,
        email,
        role,
        isActive: true,
        permissions: perms,
      });
      setUsername('');
      setEmail('');
      setStatusMsg('ব্যবহারকারী ও ডেটাবেস অনুমতি সফলভাবে সংরক্ষিত হয়েছে!');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (!profile) return;
    const json = await buildWorkspaceBackupJson(profile.workspaceOwnerUid);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HISABNAMA_Backup_${selectedMonthKey}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSeedDemo = async () => {
    if (!actor) return;
    setBusy(true);
    try {
      await loadRealisticSampleData(actor);
      setStatusMsg('বাস্তবভিত্তিক নমুনা ডেটা সফলভাবে লোড হয়েছে!');
    } finally {
      setBusy(false);
    }
  };

  const groceryReport = useMemo(
    () => computeMonthlyGroceryReport(groceryPurchases, reportMonth),
    [groceryPurchases, reportMonth]
  );

  const downloadReport = async (
    reportKey:
      | 'personal_monthly'
      | 'personal_annual'
      | 'grocery'
      | 'direct_funds'
      | 'custodial'
      | 'accounts'
      | 'cash_exchange'
      | 'loans'
      | 'annual_complete',
    format: 'csv' | 'xlsx' | 'pdf'
  ) => {
    setExportingKey(`${reportKey}_${format}`);
    try {
      let title = 'হিসাবনামা প্রতিবেদন';
      let subtitle = `হিসাবনামা স্টেটমেন্ট · মাস: ${formatMonthLabelBn(reportMonth)} · বছর: ${toBengaliDigits(reportYear)}`;
      let headers: string[] = [];
      let rows: (string | number)[][] = [];
      let summaryLines: { label: string; value: string }[] | undefined;

      const isPdf = format === 'pdf';
      const fmtAmt = (paisa: number) =>
        isPdf ? formatBDT(paisa, useBengaliDigits) : paisaToBdtNumber(paisa).toFixed(2);

      if (reportKey === 'personal_monthly' || reportKey === 'personal_annual') {
        const list = personalTransactions.filter((t) =>
          reportKey === 'personal_monthly' ? t.monthKey === reportMonth : t.monthKey.startsWith(reportYear)
        );
        title =
          reportKey === 'personal_monthly'
            ? `ব্যক্তিগত মাসিক বিবরণী (${formatMonthLabelBn(reportMonth)})`
            : `ব্যক্তিগত বার্ষিক বিবরণী (${toBengaliDigits(reportYear)} সাল)`;
        headers = ['তারিখ', 'ধরন', 'খাত', 'সাব-খাত', 'অ্যাকাউন্ট', 'বিবরণ', 'টাকা (৳)'];
        rows = list.map((t) => [
          isPdf ? formatDateBn(t.occurredAt) : t.occurredAt.slice(0, 10),
          t.type === 'income' ? 'আয়' : 'ব্যয়',
          t.categoryName,
          t.subcategoryName ?? '—',
          accounts.find((a) => a.id === t.accountId)?.name ?? '',
          t.description,
          fmtAmt(t.isReversal ? -t.amountPaisa : t.amountPaisa),
        ]);
        const totInc = list
          .filter((t) => t.type === 'income')
          .reduce((s, t) => s + (t.isReversal ? -t.amountPaisa : t.amountPaisa), 0);
        const totExp = list
          .filter((t) => t.type === 'expense')
          .reduce((s, t) => s + (t.isReversal ? -t.amountPaisa : t.amountPaisa), 0);
        summaryLines = [
          { label: 'মোট ব্যক্তিগত আয়', value: formatBDT(totInc, useBengaliDigits) },
          { label: 'মোট ব্যক্তিগত ব্যয়', value: formatBDT(totExp, useBengaliDigits) },
          { label: 'নিট ব্যালেন্স', value: formatBDT(totInc - totExp, useBengaliDigits) },
        ];
      } else if (reportKey === 'grocery') {
        title = `মাসিক বাজার ও পণ্য বিবরণী (${formatMonthLabelBn(reportMonth)})`;
        headers = ['পণ্যের নাম', 'ক্যাটাগরি', 'পরিমাণ', 'একক', 'গড় দর (৳)', 'মোট টাকা (৳)'];
        rows = groceryReport.products.map((p) => [
          p.productNameBn ? `${p.productNameBn} (${p.productName})` : p.productName,
          GROCERY_CATEGORY_BN[p.category] ?? p.category,
          isPdf && useBengaliDigits ? toBengaliDigits(p.totalQuantity) : p.totalQuantity,
          p.unit,
          fmtAmt(p.weightedAvgPricePaisa),
          fmtAmt(p.totalSpentPaisa),
        ]);
        const settle = grocerySettlements.find((s) => s.monthKey === reportMonth);
        summaryLines = [
          { label: 'মোট বাজার খরচ', value: formatBDT(groceryReport.totalSpentPaisa, useBengaliDigits) },
          { label: 'পরিশোধিত অর্থ', value: formatBDT(settle?.paidPaisa ?? 0, useBengaliDigits) },
          {
            label: 'অবশিষ্ট বকেয়া',
            value: formatBDT(
              Math.max(
                0,
                groceryReport.totalSpentPaisa + (settle?.previousUnpaidPaisa ?? 0) - (settle?.paidPaisa ?? 0)
              ),
              useBengaliDigits
            ),
          },
        ];
      } else if (reportKey === 'direct_funds') {
        title = 'সোহাগ ভাই ডিরেক্ট ফান্ড বিবরণী';
        headers = ['তারিখ', 'খাত', 'উদ্দেশ্য', 'প্রাপ্ত (৳)', 'ব্যয় (৳)', 'অবশিষ্ট (৳)', 'উদ্বৃত্ত আয়', 'অবস্থা'];
        const statusBn: Record<string, string> = {
          ACTIVE: 'সক্রিয়',
          SETTLED_RETAINED: 'উদ্বৃত্ত আয়ে যুক্ত',
          SETTLED_RETURNED: 'ফেরত সম্পন্ন',
        };
        rows = directFunds.map((f) => [
          isPdf ? formatDateBn(f.receivedAt) : f.receivedAt.slice(0, 10),
          f.category,
          f.purpose,
          fmtAmt(f.amountReceivedPaisa),
          fmtAmt(f.amountSpentPaisa),
          fmtAmt(f.remainingPaisa),
          fmtAmt(f.retainedSurplusPaisa),
          statusBn[f.status] ?? f.status,
        ]);
      } else if (reportKey === 'custodial') {
        title = 'সোহাগ ভাই কাস্টোডিয়াল ব্যালেন্স বিবরণী';
        const custTypeBn: Record<string, string> = {
          opening: 'প্রারম্ভিক ব্যালেন্স',
          deposit: 'আমানত জমা',
          withdrawal: 'উত্তোলন / ফেরত',
          payment_on_behalf: 'তাঁর পক্ষে পেমেন্ট',
          transfer: 'ট্রান্সফার',
        };
        headers = ['তারিখ', 'ধরন', 'অ্যাকাউন্ট', 'প্রাপক', 'মাধ্যম', 'রেফারেন্স', 'টাকা (৳)'];
        rows = custodialEntries.map((c) => [
          isPdf ? formatDateBn(c.occurredAt) : c.occurredAt.slice(0, 10),
          custTypeBn[c.entryType] ?? c.entryType,
          accounts.find((a) => a.id === c.accountId)?.name ?? '',
          c.recipient ?? '—',
          c.paymentMethod ?? '—',
          c.reference ?? '—',
          fmtAmt(c.amountPaisa),
        ]);
      } else if (reportKey === 'accounts') {
        title = 'ব্যাংক, ক্যাশ ও এমএফএস অ্যাকাউন্ট বিবরণী';
        const accTypeBn: Record<string, string> = {
          bank: 'ব্যাংক / বাংলা QR',
          cash: 'হাতে নগদ',
          bkash: 'বিকাশ',
          nagad: 'নগদ',
          rocket: 'রকেট',
          custom: 'কাস্টম',
        };
        headers = ['অ্যাকাউন্টের নাম', 'ধরন', 'প্রারম্ভিক স্থিতি (৳)', 'বর্তমান স্থিতি (৳)'];
        rows = accounts.map((a) => [
          a.name,
          accTypeBn[a.accountType] ?? a.accountType,
          fmtAmt(a.openingBalancePaisa),
          fmtAmt(a.currentBalancePaisa),
        ]);
      } else if (reportKey === 'cash_exchange') {
        title = 'ভাবি ও সাকিনা ক্যাশ এক্সচেঞ্জ বিবরণী';
        headers = ['তারিখ', 'ব্যক্তি', 'জমা অ্যাকাউন্ট (+)', 'প্রদান অ্যাকাউন্ট (-)', 'অবস্থা', 'রেফারেন্স', 'টাকা (৳)'];
        rows = cashExchanges.map((c) => [
          isPdf ? formatDateBn(c.occurredAt) : c.occurredAt.slice(0, 10),
          c.personName,
          accounts.find((a) => a.id === c.sourceAccountId)?.name ?? '',
          accounts.find((a) => a.id === c.destinationAccountId)?.name ?? '',
          c.status === 'COMPLETED' ? 'সম্পন্ন' : 'বকেয়া',
          c.reference ?? '—',
          fmtAmt(c.amountPaisa),
        ]);
      } else if (reportKey === 'loans') {
        title = 'পাওনা, দেনা ও ঋণ বিবরণী';
        const loanTypeBn: Record<string, string> = {
          receivable: 'পাওনা',
          payable: 'দেনা',
          loan_taken: 'গৃহীত ঋণ',
          loan_given: 'প্রদত্ত ঋণ',
        };
        headers = ['ব্যক্তি / প্রতিষ্ঠান', 'ধরন', 'মূল (৳)', 'অতিরিক্ত (৳)', 'সুদ (৳)', 'পরিশোধ (৳)', 'অবশিষ্ট (৳)'];
        rows = contacts.map((c) => [
          c.personName,
          loanTypeBn[c.ledgerType] ?? c.ledgerType,
          fmtAmt(c.principalPaisa),
          fmtAmt(c.additionalBorrowedPaisa),
          fmtAmt(c.interestPaisa),
          fmtAmt(c.paidPaisa),
          fmtAmt(c.remainingPaisa),
        ]);
      } else if (reportKey === 'annual_complete') {
        title = `সম্পূর্ণ বার্ষিক আর্থিক সারসংক্ষেপ (${toBengaliDigits(reportYear)} সাল)`;
        headers = ['হিসাবের খাত', 'এন্ট্রি সংখ্যা', 'মোট পরিমাণ (৳)'];
        const yearInc = personalTransactions
          .filter((t) => t.monthKey.startsWith(reportYear) && t.type === 'income')
          .reduce((s, t) => s + (t.isReversal ? -t.amountPaisa : t.amountPaisa), 0);
        const yearExp = personalTransactions
          .filter((t) => t.monthKey.startsWith(reportYear) && t.type === 'expense')
          .reduce((s, t) => s + (t.isReversal ? -t.amountPaisa : t.amountPaisa), 0);
        const yearGroc = groceryPurchases
          .filter((g) => g.monthKey.startsWith(reportYear))
          .reduce((s, g) => s + g.totalAmountPaisa, 0);
        const totalAcc = accounts.reduce((s, a) => s + a.currentBalancePaisa, 0);
        rows = [
          ['ব্যক্তিগত আয়', personalTransactions.filter((t) => t.monthKey.startsWith(reportYear) && t.type === 'income').length, fmtAmt(yearInc)],
          ['ব্যক্তিগত ব্যয়', personalTransactions.filter((t) => t.monthKey.startsWith(reportYear) && t.type === 'expense').length, fmtAmt(yearExp)],
          ['মাসিক বাজার ক্রয়', groceryPurchases.filter((g) => g.monthKey.startsWith(reportYear)).length, fmtAmt(yearGroc)],
          ['সকল অ্যাকাউন্ট মোট স্থিতি', accounts.length, fmtAmt(totalAcc)],
        ];
      }

      const baseName = `HISABNAMA_${reportKey}_${reportMonth}`;
      if (format === 'csv') exportToCSV(baseName, headers, rows);
      else if (format === 'xlsx') exportToExcel(baseName, [{ name: reportKey, headers, rows }]);
      else {
        const settledPaid =
          reportKey === 'grocery' &&
          grocerySettlements.find((s) => s.monthKey === reportMonth)?.status === 'PAID';
        await exportStructuredPdf({
          filename: `${baseName}.pdf`,
          title,
          subtitle,
          headers,
          rows,
          summaryLines,
          paidSeal: settledPaid,
        });
      }
    } finally {
      setExportingKey('');
    }
  };

  const reportCards: {
    key: Parameters<typeof downloadReport>[0];
    titleBn: string;
    descBn: string;
    mod: ModuleKey;
  }[] = [
    { key: 'personal_monthly', titleBn: 'ব্যক্তিগত মাসিক স্টেটমেন্ট', descBn: 'নির্বাচিত মাসের সকল ব্যক্তিগত আয় ও ব্যয়', mod: 'personal' },
    { key: 'personal_annual', titleBn: 'ব্যক্তিগত বার্ষিক স্টেটমেন্ট', descBn: 'নির্বাচিত বছরের সম্পূর্ণ ব্যক্তিগত হিসাব', mod: 'personal' },
    { key: 'grocery', titleBn: 'মাসিক বাজার স্টেটমেন্ট', descBn: 'শুধুমাত্র ওই মাসে কেনা পণ্যের ডায়নামিক তালিকা', mod: 'grocery' },
    { key: 'direct_funds', titleBn: 'ডিরেক্ট ফান্ড স্টেটমেন্ট', descBn: 'ফাইয়াজ, সামিহা ও অন্যান্য ফান্ডের খরচ ও উদ্বৃত্ত', mod: 'direct_funds' },
    { key: 'custodial', titleBn: 'কাস্টোডিয়াল অ্যাকাউন্ট স্টেটমেন্ট', descBn: 'সোহাগ ভাইয়ের গচ্ছিত টাকার জমা ও উত্তোলন', mod: 'custodial' },
    { key: 'accounts', titleBn: 'ব্যাংক ও অ্যাকাউন্ট স্টেটমেন্ট', descBn: 'সকল ব্যাংক, ক্যাশ ও এমএফএস ব্যালেন্স', mod: 'accounts' },
    { key: 'cash_exchange', titleBn: 'ক্যাশ এক্সচেঞ্জ স্টেটমেন্ট', descBn: 'ভাবি ও সাকিনার বিকাশ-নগদ বিনিময় হিসাব', mod: 'cash_exchange' },
    { key: 'loans', titleBn: 'পাওনা, দেনা ও ঋণ রিপোর্ট', descBn: 'সকল বকেয়া ঋণ, কিস্তি ও পাওনাদার তালিকা', mod: 'loans' },
    { key: 'annual_complete', titleBn: 'সম্পূর্ণ বার্ষিক আর্থিক সারসংক্ষেপ', descBn: 'সকল মডিউলের সমন্বিত বার্ষিক হিসাব', mod: 'reports' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">রিপোর্ট, ব্যাকআপ ও ব্যবহারকারী নিয়ন্ত্রণ</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            PDF, CSV ও Excel রিপোর্ট ডাউনলোড এবং রোল-ভিত্তিক ডেটাবেস নিরাপত্তা
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar">
          {canView('reports') && (
            <button
              onClick={() => setTab('reports')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'reports' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              রিপোর্ট ডাউনলোড
            </button>
          )}
          {profile?.role === 'super_admin' && (
            <button
              onClick={() => setTab('admin')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'admin' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              সুপার অ্যাডমিন ও অডিট
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-xs text-stone-500 mb-1">মাস নির্বাচন</label>
              <input
                type="month"
                value={reportMonth}
                onChange={(e) => setReportMonth(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-500 mb-1">বছর নির্বাচন</label>
              <input
                type="number"
                min="2020"
                max="2050"
                value={reportYear}
                onChange={(e) => setReportYear(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric w-24"
              />
            </div>
            <div className="text-xs text-stone-500 self-end pb-1">
              নির্বাচিত সময়: {formatMonthLabelBn(reportMonth)}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reportCards
              .filter((rc) => canView(rc.mod))
              .map((rc) => (
                <div
                  key={rc.key}
                  className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <h3 className="text-sm font-bold">{rc.titleBn}</h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{rc.descBn}</p>
                  </div>
                  {canExport('reports') && (
                    <div className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-[#1E3A32]">
                      <button
                        type="button"
                        disabled={exportingKey === `${rc.key}_pdf`}
                        onClick={() => void downloadReport(rc.key, 'pdf')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-medium disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {exportingKey === `${rc.key}_pdf` ? 'তৈরি হচ্ছে...' : 'PDF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadReport(rc.key, 'xlsx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadReport(rc.key, 'csv')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === 'admin' && profile?.role === 'super_admin' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Create / Edit Member & Permissions */}
            <form
              onSubmit={handleSaveMember}
              className="lg:col-span-7 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#0B5D4B]" />
                  নতুন ব্যবহারকারী ও ডেটাবেস পারমিশন (RBAC)
                </h2>
                <span className="text-xs text-stone-500">Supabase Row Level Security (RLS) দ্বারা সুরক্ষিত</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="নাম / ইউজারনেম (যেমন: সোহাগ ভাই)"
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Google ইমেইল"
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
                <select
                  value={role}
                  onChange={(e) => handleRoleChange(e.target.value as RoleKey)}
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                >
                  {Object.entries(ROLE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.bn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto max-h-64 overflow-y-auto border border-stone-100 dark:border-[#1E3A32] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-stone-50 dark:bg-[#0B1411] sticky top-0">
                    <tr className="border-b border-stone-200 dark:border-[#1E3A32]">
                      <th className="py-2 px-3">মডিউল</th>
                      <th className="py-2 px-2 text-center">দেখা</th>
                      <th className="py-2 px-2 text-center">যোগ</th>
                      <th className="py-2 px-2 text-center">সম্পাদনা</th>
                      <th className="py-2 px-2 text-center">মুছা</th>
                      <th className="py-2 px-2 text-center">এক্সপোর্ট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                    {ALL_MODULES.map((m) => (
                      <tr key={m.key}>
                        <td className="py-1.5 px-3 font-medium">{m.labelBn}</td>
                        {(['view', 'add', 'edit', 'delete', 'export'] as const).map((flag) => (
                          <td key={flag} className="py-1.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={perms[m.key]?.[flag] ?? false}
                              onChange={() => togglePerm(m.key, flag)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold"
              >
                {busy ? 'সংরক্ষণ হচ্ছে...' : 'ব্যবহারকারী ও অনুমতি সংরক্ষণ করুন'}
              </button>
            </form>

            {/* Backup, Sample Data & Existing Members */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#0B5D4B]" />
                  অনুমোদিত সদস্যবৃন্দ ({workspaceMembers.length})
                </h3>
                {workspaceMembers.length === 0 ? (
                  <p className="text-xs text-stone-400">কোনো অতিরিক্ত ব্যবহারকারী যোগ করা হয়নি।</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {workspaceMembers.map((m) => (
                      <div key={m.id} className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] flex justify-between">
                        <div>
                          <div className="font-bold">{m.username}</div>
                          <div className="text-stone-500">{m.email}</div>
                        </div>
                        <span className="font-semibold text-[#0B5D4B] dark:text-emerald-400">
                          {ROLE_LABELS[m.role]?.bn ?? m.role}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#0B5D4B]" />
                  ব্যাকআপ ও নমুনা ডেটা
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="px-3.5 py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> সম্পূর্ণ JSON ব্যাকআপ
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSeedDemo}
                    className="px-3.5 py-2 rounded-xl border border-stone-300 dark:border-[#1E3A32] text-xs font-semibold"
                  >
                    নমুনা ডেটা লোড করুন
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Audit Logs */}
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold">সিস্টেম অডিট লগ (অপরিবর্তনীয়)</h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-stone-400">কোনো অডিট লগ নেই।</p>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-stone-500">
                      <th className="py-2">সময়</th>
                      <th className="py-2">ব্যবহারকারী</th>
                      <th className="py-2">মডিউল / অ্যাকশন</th>
                      <th className="py-2">বিবরণ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                    {[...auditLogs]
                      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
                      .slice(0, 40)
                      .map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 text-stone-500 whitespace-nowrap">{formatDateBn(log.occurredAt)}</td>
                          <td className="py-2">{log.actorEmail}</td>
                          <td className="py-2 font-semibold">{log.module} · {log.action}</td>
                          <td className="py-2">{log.summary}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
