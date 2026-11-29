import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Shield, UserPlus, Database } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import {
  computeMonthlyGroceryReport,
  formatDateBn,
  formatMonthLabelBn,
  paisaToBdtNumber,
} from '../lib/money.ts';
import { ALL_MODULES, createRolePermissions, ROLE_LABELS } from '../lib/permissions.ts';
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

  const downloadReport = (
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
    let title = 'HISABNAMA Report';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];

    if (reportKey === 'personal_monthly' || reportKey === 'personal_annual') {
      const list = personalTransactions.filter((t) =>
        reportKey === 'personal_monthly' ? t.monthKey === reportMonth : t.monthKey.startsWith(reportYear)
      );
      title =
        reportKey === 'personal_monthly'
          ? `Personal Statement (${reportMonth})`
          : `Personal Annual Statement (${reportYear})`;
      headers = ['Date', 'Type', 'Category', 'Subcategory', 'Account', 'Description', 'Amount (BDT)'];
      rows = list.map((t) => [
        t.occurredAt.slice(0, 10),
        t.type,
        t.categoryName,
        t.subcategoryName ?? '',
        accounts.find((a) => a.id === t.accountId)?.name ?? '',
        t.description,
        paisaToBdtNumber(t.isReversal ? -t.amountPaisa : t.amountPaisa).toFixed(2),
      ]);
    } else if (reportKey === 'grocery') {
      title = `Household Grocery Statement (${reportMonth})`;
      headers = ['Product', 'Category', 'Quantity', 'Unit', 'Weighted Avg (BDT)', 'Total (BDT)'];
      rows = groceryReport.products.map((p) => [
        p.productName,
        p.category,
        p.totalQuantity,
        p.unit,
        paisaToBdtNumber(p.weightedAvgPricePaisa).toFixed(2),
        paisaToBdtNumber(p.totalSpentPaisa).toFixed(2),
      ]);
    } else if (reportKey === 'direct_funds') {
      title = 'Sohag Bhai Direct Funds Statement';
      headers = ['Date', 'Category', 'Purpose', 'Received', 'Spent', 'Remaining', 'Retained Surplus', 'Status'];
      rows = directFunds.map((f) => [
        f.receivedAt.slice(0, 10),
        f.category,
        f.purpose,
        paisaToBdtNumber(f.amountReceivedPaisa).toFixed(2),
        paisaToBdtNumber(f.amountSpentPaisa).toFixed(2),
        paisaToBdtNumber(f.remainingPaisa).toFixed(2),
        paisaToBdtNumber(f.retainedSurplusPaisa).toFixed(2),
        f.status,
      ]);
    } else if (reportKey === 'custodial') {
      title = 'Sohag Bhai Custodial Balance Statement';
      headers = ['Date', 'Type', 'Account', 'Recipient', 'Method', 'Reference', 'Amount (BDT)'];
      rows = custodialEntries.map((c) => [
        c.occurredAt.slice(0, 10),
        c.entryType,
        accounts.find((a) => a.id === c.accountId)?.name ?? '',
        c.recipient ?? '',
        c.paymentMethod ?? '',
        c.reference ?? '',
        paisaToBdtNumber(c.amountPaisa).toFixed(2),
      ]);
    } else if (reportKey === 'accounts') {
      title = 'Bank, Cash and MFS Account Statement';
      headers = ['Account', 'Type', 'Opening (BDT)', 'Current Balance (BDT)'];
      rows = accounts.map((a) => [
        a.name,
        a.accountType,
        paisaToBdtNumber(a.openingBalancePaisa).toFixed(2),
        paisaToBdtNumber(a.currentBalancePaisa).toFixed(2),
      ]);
    } else if (reportKey === 'cash_exchange') {
      title = 'Bhabhi & Sakina Cash Exchange Statement';
      headers = ['Date', 'Person', 'From (+)', 'To (-)', 'Status', 'Reference', 'Amount (BDT)'];
      rows = cashExchanges.map((c) => [
        c.occurredAt.slice(0, 10),
        c.personName,
        accounts.find((a) => a.id === c.sourceAccountId)?.name ?? '',
        accounts.find((a) => a.id === c.destinationAccountId)?.name ?? '',
        c.status,
        c.reference ?? '',
        paisaToBdtNumber(c.amountPaisa).toFixed(2),
      ]);
    } else if (reportKey === 'loans') {
      title = 'Receivables, Payables and Loans Statement';
      headers = ['Person', 'Type', 'Principal', 'Additional', 'Interest', 'Paid', 'Remaining (BDT)'];
      rows = contacts.map((c) => [
        c.personName,
        c.ledgerType,
        paisaToBdtNumber(c.principalPaisa).toFixed(2),
        paisaToBdtNumber(c.additionalBorrowedPaisa).toFixed(2),
        paisaToBdtNumber(c.interestPaisa).toFixed(2),
        paisaToBdtNumber(c.paidPaisa).toFixed(2),
        paisaToBdtNumber(c.remainingPaisa).toFixed(2),
      ]);
    } else if (reportKey === 'annual_complete') {
      title = `Complete Annual Financial Summary (${reportYear})`;
      headers = ['Ledger Section', 'Record Count', 'Total Value (BDT)'];
      const yearInc = personalTransactions
        .filter((t) => t.monthKey.startsWith(reportYear) && t.type === 'income')
        .reduce((s, t) => s + (t.isReversal ? -t.amountPaisa : t.amountPaisa), 0);
      const yearExp = personalTransactions
        .filter((t) => t.monthKey.startsWith(reportYear) && t.type === 'expense')
        .reduce((s, t) => s + (t.isReversal ? -t.amountPaisa : t.amountPaisa), 0);
      const yearGroc = groceryPurchases
        .filter((g) => g.monthKey.startsWith(reportYear))
        .reduce((s, g) => s + g.totalAmountPaisa, 0);
      rows = [
        ['Personal Income', personalTransactions.filter((t) => t.type === 'income').length, paisaToBdtNumber(yearInc).toFixed(2)],
        ['Personal Expenses', personalTransactions.filter((t) => t.type === 'expense').length, paisaToBdtNumber(yearExp).toFixed(2)],
        ['Household Grocery', groceryPurchases.length, paisaToBdtNumber(yearGroc).toFixed(2)],
        ['Total Accounts Balance', accounts.length, paisaToBdtNumber(accounts.reduce((s, a) => s + a.currentBalancePaisa, 0)).toFixed(2)],
      ];
    }

    const baseName = `HISABNAMA_${reportKey}_${reportMonth}`;
    if (format === 'csv') exportToCSV(baseName, headers, rows);
    else if (format === 'xlsx') exportToExcel(baseName, [{ name: reportKey, headers, rows }]);
    else {
      const settledPaid =
        reportKey === 'grocery' &&
        grocerySettlements.find((s) => s.monthKey === reportMonth)?.status === 'PAID';
      exportStructuredPdf({
        filename: `${baseName}.pdf`,
        title,
        subtitle: `Generated by HISABNAMA | Period: ${reportMonth} / ${reportYear}`,
        headers,
        rows,
        paidSeal: settledPaid,
      });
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

        <div className="flex items-center gap-1 p-1 bg-stone-200/70 dark:bg-[#10211C] rounded-xl w-fit">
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
                        onClick={() => downloadReport(rc.key, 'pdf')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-medium"
                      >
                        <FileText className="w-3.5 h-3.5" /> PDF
                      </button>
                      <button
                        onClick={() => downloadReport(rc.key, 'xlsx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                      </button>
                      <button
                        onClick={() => downloadReport(rc.key, 'csv')}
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
                      <th className="py-2 px-2 text-center">View</th>
                      <th className="py-2 px-2 text-center">Add</th>
                      <th className="py-2 px-2 text-center">Edit</th>
                      <th className="py-2 px-2 text-center">Export</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                    {ALL_MODULES.map((m) => (
                      <tr key={m.key}>
                        <td className="py-1.5 px-3 font-medium">{m.labelBn}</td>
                        {(['view', 'add', 'edit', 'export'] as const).map((flag) => (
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
