import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { BrandMark } from './BrandMark.tsx';
import { ConfirmActionModal } from './ConfirmActionModal.tsx';
import {
  computeDailyGroceryReport,
  computeMonthlyGroceryReport,
  computePreviousUnpaidGroceryPaisa,
  formatBDT,
  formatDateBn,
  formatDateTimeBn,
  formatMonthLabelBn,
  getDhakaDateStr,
  getDhakaNowIso,
  paisaToBdtNumber,
  toBengaliDigits,
} from '../lib/money.ts';
import { ALL_MODULES, createRolePermissions, ROLE_LABELS } from '../lib/permissions.ts';
import { GROCERY_CATEGORY_BN } from '../lib/seedData.ts';
import {
  buildWorkspaceBackupJson,
  clearWorkspaceTransactionalData,
  loadRealisticSampleData,
  saveWorkspaceMember,
} from '../lib/ledgerService.ts';
import {
  exportDailyGroceryPdf,
  exportGrocerySettlementPdf,
  exportMonthDayWiseGroceryPdf,
  exportStructuredPdf,
  exportToCSV,
  exportToExcel,
} from '../lib/exporters.ts';
import type { GroceryPurchase, ModuleKey, PermissionFlags, PermissionMatrix, RoleKey } from '../types/accounting.ts';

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
  const [groceryPrintMode, setGroceryPrintMode] = useState<'daily' | 'month_daily' | 'monthly_grouped'>('daily');
  const [dailyDate, setDailyDate] = useState(() => getDhakaDateStr());

  // Admin User Form
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<RoleKey>('family_viewer');
  const [perms, setPerms] = useState<PermissionMatrix>(() => createRolePermissions('family_viewer'));
  const [busy, setBusy] = useState(false);
  const [exportingKey, setExportingKey] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);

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
    setStatusMsg('');
    try {
      await loadRealisticSampleData(actor);
      setStatusMsg('বাস্তবভিত্তিক নমুনা ডেটা সফলভাবে লোড হয়েছে!');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmClearDemo = async () => {
    if (!actor || profile?.role !== 'super_admin') return;
    setClearBusy(true);
    setStatusMsg('');
    try {
      await clearWorkspaceTransactionalData(actor);
      setConfirmClearOpen(false);
      setStatusMsg(
        'সকল ডেমো ও লেনদেন ক্লিয়ার করা হয়েছে এবং অ্যাকাউন্ট ব্যালেন্স ৳০ তে রিসেট হয়েছে। এখন আপনি শুরু থেকে আসল হিসাব এন্ট্রি করতে পারবেন।'
      );
    } finally {
      setClearBusy(false);
    }
  };

  const groceryReport = useMemo(
    () => computeMonthlyGroceryReport(groceryPurchases, reportMonth),
    [groceryPurchases, reportMonth]
  );

  const reportSettlement = useMemo(
    () => grocerySettlements.find((s) => s.monthKey === reportMonth),
    [grocerySettlements, reportMonth]
  );

  const reportPrevUnpaidPaisa = useMemo(
    () =>
      computePreviousUnpaidGroceryPaisa(
        groceryPurchases,
        grocerySettlements,
        reportMonth
      ),
    [groceryPurchases, grocerySettlements, reportMonth]
  );

  const reportMonthPurchases = useMemo(
    () =>
      groceryPurchases
        .filter((p) => p.monthKey === reportMonth)
        .sort((a, b) => a.purchasedAt.localeCompare(b.purchasedAt)),
    [groceryPurchases, reportMonth]
  );

  const reportDayGroups = useMemo(() => {
    const map = new Map<string, { dateKey: string; totalPaisa: number; purchases: GroceryPurchase[] }>();
    for (const gp of reportMonthPurchases) {
      const dateKey = gp.purchasedAt.slice(0, 10);
      const grp = map.get(dateKey) ?? { dateKey, totalPaisa: 0, purchases: [] };
      grp.totalPaisa += gp.totalAmountPaisa;
      grp.purchases.push(gp);
      map.set(dateKey, grp);
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [reportMonthPurchases]);

  const effectiveDailyDate = useMemo(() => {
    if (dailyDate && dailyDate.startsWith(reportMonth)) return dailyDate;
    if (reportDayGroups.length > 0) return reportDayGroups[0].dateKey;
    return dailyDate || `${reportMonth}-01`;
  }, [dailyDate, reportMonth, reportDayGroups]);

  const dailyGroceryReport = useMemo(
    () => computeDailyGroceryReport(groceryPurchases, effectiveDailyDate),
    [groceryPurchases, effectiveDailyDate]
  );

  const downloadReport = async (
    reportKey:
      | 'personal_monthly'
      | 'personal_annual'
      | 'grocery_daily'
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
        headers = ['তারিখ ও সময়', 'ধরন', 'খাত', 'সাব-খাত', 'অ্যাকাউন্ট', 'বিবরণ', 'টাকা (৳)'];
        rows = list.map((t) => [
          isPdf ? formatDateTimeBn(t.occurredAt, useBengaliDigits) : t.occurredAt.slice(0, 16).replace('T', ' '),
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
      } else if (reportKey === 'grocery_daily') {
        if (format === 'pdf') {
          await exportDailyGroceryPdf(dailyGroceryReport, accounts);
          return;
        }
        title = `দৈনন্দিন বাজার বিবরণী (${formatDateBn(effectiveDailyDate, useBengaliDigits)})`;
        headers = ['সময়', 'দোকান / বাজার', 'পণ্য', 'ক্যাটাগরি', 'পরিমাণ', 'একক', 'একক দর (৳)', 'মোট টাকা (৳)'];
        for (const gp of dailyGroceryReport.purchases) {
          for (const item of gp.items) {
            rows.push([
              gp.purchasedAt.slice(0, 16).replace('T', ' '),
              gp.vendorName,
              item.productNameBn,
              GROCERY_CATEGORY_BN[item.category] ?? item.category,
              item.quantity,
              item.unit,
              fmtAmt(item.unitPricePaisa),
              fmtAmt(item.lineTotalPaisa),
            ]);
          }
        }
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
        const paidAmt = reportSettlement?.paidPaisa ?? 0;
        const dueAmt = Math.max(
          0,
          groceryReport.totalSpentPaisa + reportPrevUnpaidPaisa - paidAmt
        );
        summaryLines = [
          { label: 'কাঁচাবাজার (মাস শেষে একত্রে)', value: formatBDT(groceryReport.groupedBreakdown.kachaBazarTotalPaisa, useBengaliDigits) },
          { label: 'ফল কেনার খরচ', value: formatBDT(groceryReport.groupedBreakdown.fruitsTotalPaisa, useBengaliDigits) },
          { label: 'মাসিক বিলসমূহ', value: formatBDT(groceryReport.groupedBreakdown.monthlyBillsTotalPaisa, useBengaliDigits) },
          { label: 'চলতি মাসের সর্বমোট খরচ', value: formatBDT(groceryReport.totalSpentPaisa, useBengaliDigits) },
          { label: 'পূর্বের অপরিশোধিত বকেয়া', value: formatBDT(reportPrevUnpaidPaisa, useBengaliDigits) },
          { label: 'পরিশোধিত অর্থ', value: formatBDT(paidAmt, useBengaliDigits) },
          { label: 'অবশিষ্ট বকেয়া', value: formatBDT(dueAmt, useBengaliDigits) },
        ];
      } else if (reportKey === 'direct_funds') {
        title = 'সোহাগ ভাই ডিরেক্ট ফান্ড বিবরণী';
        headers = ['তারিখ ও সময়', 'খাত', 'উদ্দেশ্য', 'প্রাপ্ত (৳)', 'ব্যয় (৳)', 'অবশিষ্ট (৳)', 'উদ্বৃত্ত আয়', 'অবস্থা'];
        const statusBn: Record<string, string> = {
          ACTIVE: 'সক্রিয়',
          SETTLED_RETAINED: 'উদ্বৃত্ত আয়ে যুক্ত',
          SETTLED_RETURNED: 'ফেরত সম্পন্ন',
        };
        rows = directFunds.map((f) => [
          isPdf ? formatDateTimeBn(f.receivedAt, useBengaliDigits) : f.receivedAt.slice(0, 16).replace('T', ' '),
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
        headers = ['তারিখ ও সময়', 'ধরন', 'অ্যাকাউন্ট', 'প্রাপক', 'মাধ্যম', 'রেফারেন্স', 'টাকা (৳)'];
        rows = custodialEntries.map((c) => [
          isPdf ? formatDateTimeBn(c.occurredAt, useBengaliDigits) : c.occurredAt.slice(0, 16).replace('T', ' '),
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
        headers = ['তারিখ ও সময়', 'ব্যক্তি', 'জমা অ্যাকাউন্ট (+)', 'প্রদান অ্যাকাউন্ট (-)', 'অবস্থা', 'রেফারেন্স', 'টাকা (৳)'];
        rows = cashExchanges.map((c) => [
          isPdf ? formatDateTimeBn(c.occurredAt, useBengaliDigits) : c.occurredAt.slice(0, 16).replace('T', ' '),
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
    { key: 'grocery_daily', titleBn: 'দৈনিক বাজার স্টেটমেন্ট', descBn: `${formatDateBn(effectiveDailyDate, useBengaliDigits)}-এর প্রতি পণ্যের বিস্তারিত হিসাব`, mod: 'grocery' },
    { key: 'grocery', titleBn: 'মাসিক বাজার ও বিল স্টেটমেন্ট', descBn: 'কাঁচাবাজার একত্রে + ফল, মেডিক্যাল ও ৬টি মাসিক বিল', mod: 'grocery' },
    { key: 'direct_funds', titleBn: 'ডিরেক্ট ফান্ড স্টেটমেন্ট', descBn: 'ফাইয়াজ, সামিহা ও অন্যান্য ফান্ডের খরচ ও উদ্বৃত্ত', mod: 'direct_funds' },
    { key: 'custodial', titleBn: 'কাস্টোডিয়াল অ্যাকাউন্ট স্টেটমেন্ট', descBn: 'সোহাগ ভাইয়ের গচ্ছিত টাকার জমা ও উত্তোলন', mod: 'custodial' },
    { key: 'accounts', titleBn: 'ব্যাংক ও অ্যাকাউন্ট স্টেটমেন্ট', descBn: 'সকল ব্যাংক, ক্যাশ ও এমএফএস ব্যালেন্স', mod: 'accounts' },
    { key: 'cash_exchange', titleBn: 'ক্যাশ এক্সচেঞ্জ স্টেটমেন্ট', descBn: 'ভাবি ও সাকিনার বিকাশ-নগদ বিনিময় হিসাব', mod: 'cash_exchange' },
    { key: 'loans', titleBn: 'পাওনা, দেনা ও ঋণ রিপোর্ট', descBn: 'সকল বকেয়া ঋণ, কিস্তি ও পাওনাদার তালিকা', mod: 'loans' },
    { key: 'annual_complete', titleBn: 'সম্পূর্ণ বার্ষিক আর্থিক সারসংক্ষেপ', descBn: 'সকল মডিউলের সমন্বিত বার্ষিক হিসাব', mod: 'reports' },
  ];

  const reportPaidPaisa = reportSettlement?.paidPaisa ?? 0;
  const reportTotalPayablePaisa = groceryReport.totalSpentPaisa + reportPrevUnpaidPaisa;
  const reportRemainingDuePaisa = Math.max(0, reportTotalPayablePaisa - reportPaidPaisa);
  const reportStatus =
    reportTotalPayablePaisa === 0
      ? 'PAID'
      : reportRemainingDuePaisa === 0
      ? 'PAID'
      : reportPaidPaisa > 0
      ? 'PARTIALLY_PAID'
      : 'UNPAID';

  const getAccountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'অ্যাকাউন্ট';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold">রিপোর্ট, ব্যাকআপ ও সেটিংস</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            লোগোসহ প্রিন্ট ও PDF রিপোর্ট, ডেমো ডেটা ক্লিয়ার এবং রোল-ভিত্তিক ডেটাবেস নিরাপত্তা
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
              রিপোর্ট ও প্রিন্ট
            </button>
          )}
          {profile?.role === 'super_admin' && (
            <button
              onClick={() => setTab('admin')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'admin' ? 'bg-[#0B5D4B] text-white' : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              সেটিংস ও ব্যবহারকারী
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 no-print">
          {statusMsg}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 flex flex-wrap items-center gap-4 no-print">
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

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 no-print">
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

          {/* Neat & Clean Branded Printable Grocery Statement (Daily / Month Day-wise / Monthly Grouped) */}
          {canView('grocery') && (
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 sm:p-8 space-y-6 print:border-0 print:p-0 print:rounded-none">
              {/* Printable Mode Controls */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-[#1E3A32] no-print">
                <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#0B1411] rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar">
                  {[
                    { id: 'daily', label: 'দৈনিক বাজার (নির্দিষ্ট দিন)' },
                    { id: 'month_daily', label: 'মাসের দিন-ভিত্তিক বিস্তারিত' },
                    { id: 'monthly_grouped', label: 'মাসিক সারসংক্ষেপ ও বিল' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setGroceryPrintMode(m.id as typeof groceryPrintMode)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        groceryPrintMode === m.id
                          ? 'bg-[#0B5D4B] text-white'
                          : 'text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {groceryPrintMode === 'daily' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs text-stone-500">তারিখ:</label>
                    <input
                      type="date"
                      value={effectiveDailyDate}
                      onChange={(e) => setDailyDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                    />
                    {reportDayGroups.length > 0 && (
                      <select
                        value={effectiveDailyDate}
                        onChange={(e) => setDailyDate(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                      >
                        {reportDayGroups.map((dg) => (
                          <option key={dg.dateKey} value={dg.dateKey}>
                            {formatDateBn(dg.dateKey, useBengaliDigits)} ({formatBDT(dg.totalPaisa, useBengaliDigits)})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {/* Printable Letterhead */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[#0B5D4B] pb-4">
                <div className="flex items-center gap-3.5">
                  <BrandMark size={48} />
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-bold text-[#0B5D4B] dark:text-emerald-400">
                        হিসাবনামা
                      </span>
                      <span className="text-xs font-semibold tracking-widest text-stone-400">
                        HISABNAMA
                      </span>
                    </div>
                    <h2 className="text-sm sm:text-base font-bold mt-0.5">
                      {groceryPrintMode === 'daily'
                        ? `দৈনন্দিন বাজার ও ক্রয় বিবরণী · ${formatDateBn(effectiveDailyDate, useBengaliDigits)}`
                        : groceryPrintMode === 'month_daily'
                        ? `তারিখভিত্তিক বিস্তারিত বাজার খতিয়ান · ${formatMonthLabelBn(reportMonth)}`
                        : `মাসিক বাজার, বিল ও নিষ্পত্তি বিবরণী · ${formatMonthLabelBn(reportMonth)}`}
                    </h2>
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      সোহাগ ভাই প্রদেয় হিসাব · প্রিন্ট তারিখ: {formatDateTimeBn(getDhakaNowIso(), useBengaliDigits)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {groceryPrintMode === 'monthly_grouped' &&
                    reportStatus === 'PAID' &&
                    groceryReport.totalSpentPaisa > 0 && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border-2 border-[#0B5D4B] text-[#0B5D4B] dark:text-emerald-400 text-xs font-bold tracking-wider">
                        <CheckCircle2 className="w-3.5 h-3.5" /> পরিশোধিত (PAID)
                      </span>
                    )}
                  <div className="flex items-center gap-2 no-print">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B5D4B] text-white text-xs font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" /> পরিচ্ছন্ন প্রিন্ট
                    </button>
                    {canExport('reports') && (
                      <button
                        type="button"
                        onClick={() => {
                          if (groceryPrintMode === 'daily') {
                            void exportDailyGroceryPdf(dailyGroceryReport, accounts);
                          } else if (groceryPrintMode === 'month_daily') {
                            void exportMonthDayWiseGroceryPdf(reportMonth, groceryPurchases, accounts);
                          } else {
                            void exportGrocerySettlementPdf(
                              groceryReport,
                              reportSettlement
                                ? {
                                    ...reportSettlement,
                                    previousUnpaidPaisa: reportPrevUnpaidPaisa,
                                  }
                                : undefined
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {groceryPrintMode === 'daily'
                          ? 'দৈনিক লোগোসহ PDF'
                          : groceryPrintMode === 'month_daily'
                          ? 'দিন-ভিত্তিক লোগোসহ PDF'
                          : 'মাসিক লোগোসহ PDF'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* VIEW 1: DAILY ITEMIZED PRINTABLE STATEMENT */}
              {groceryPrintMode === 'daily' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">নির্বাচিত তারিখ</div>
                      <div className="text-base font-bold mt-0.5">
                        {formatDateBn(effectiveDailyDate, useBengaliDigits)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">ক্রয় সংখ্যা ও পণ্য</div>
                      <div className="text-base font-bold font-numeric mt-0.5">
                        {toBengaliDigits(dailyGroceryReport.purchaseCount)} বার ·{' '}
                        {toBengaliDigits(
                          dailyGroceryReport.purchases.reduce((s, p) => s + p.items.length, 0)
                        )}
                        টি পণ্য
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">দিনের সর্বমোট বাজার বিল</div>
                      <div className="text-base font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400 mt-0.5">
                        {formatBDT(dailyGroceryReport.totalSpentPaisa, useBengaliDigits)}
                      </div>
                    </div>
                  </div>

                  {dailyGroceryReport.purchases.length === 0 ? (
                    <p className="text-xs text-stone-400 py-8 text-center">
                      {formatDateBn(effectiveDailyDate, useBengaliDigits)} তারিখে কোনো বাজার এন্ট্রি নেই।
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-[#0B5D4B] text-white">
                            <th className="py-2.5 px-3 font-semibold rounded-tl-lg">সময় ও বাজার</th>
                            <th className="py-2.5 px-3 font-semibold">পণ্য ও খাত</th>
                            <th className="py-2.5 px-3 font-semibold text-right">পরিমাণ</th>
                            <th className="py-2.5 px-3 font-semibold text-right">একক দর</th>
                            <th className="py-2.5 px-3 font-semibold">পেমেন্ট মাধ্যম</th>
                            <th className="py-2.5 px-3 font-semibold text-right rounded-tr-lg">মোট টাকা</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                          {dailyGroceryReport.purchases.flatMap((gp) => {
                            const payLabel =
                              gp.paymentSplits && gp.paymentSplits.length > 0
                                ? gp.paymentSplits
                                    .map((sp) => sp.methodLabel || getAccountName(sp.accountId))
                                    .join(' + ')
                                : getAccountName(gp.accountId);
                            return gp.items.map((item, idx) => (
                              <tr
                                key={`${gp.id}-${idx}`}
                                className="even:bg-stone-50/70 dark:even:bg-[#0B1411]/50"
                              >
                                <td className="py-2 px-3 text-xs text-stone-600 dark:text-stone-300">
                                  <div className="font-semibold text-[#10211C] dark:text-[#EEF2EF]">
                                    {gp.vendorName}
                                  </div>
                                  <div className="text-[11px] text-stone-400">
                                    {formatDateTimeBn(gp.purchasedAt, useBengaliDigits)}
                                  </div>
                                </td>
                                <td className="py-2 px-3">
                                  <div className="font-semibold">{item.productNameBn}</div>
                                  <div className="text-[11px] text-stone-400">
                                    {GROCERY_CATEGORY_BN[item.category] ?? item.category}
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right font-numeric whitespace-nowrap">
                                  {useBengaliDigits ? toBengaliDigits(item.quantity) : item.quantity} {item.unit}
                                </td>
                                <td className="py-2 px-3 text-right font-numeric text-stone-600 dark:text-stone-300 whitespace-nowrap">
                                  {formatBDT(item.unitPricePaisa, useBengaliDigits)}
                                </td>
                                <td className="py-2 px-3 text-xs text-stone-500">{payLabel}</td>
                                <td className="py-2 px-3 text-right font-numeric font-bold whitespace-nowrap">
                                  {formatBDT(item.lineTotalPaisa, useBengaliDigits)}
                                </td>
                              </tr>
                            ));
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-stone-300 dark:border-[#1E3A32] font-bold">
                            <td colSpan={5} className="py-2.5 px-3 text-right">
                              দিনের সর্বমোট বাজার খরচ
                            </td>
                            <td className="py-2.5 px-3 text-right font-numeric text-[#0B5D4B] dark:text-emerald-400">
                              {formatBDT(dailyGroceryReport.totalSpentPaisa, useBengaliDigits)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 2: FULL MONTH DAY-BY-DAY PRINTABLE STATEMENT */}
              {groceryPrintMode === 'month_daily' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">মাসের মোট দিন</div>
                      <div className="text-base font-bold font-numeric mt-0.5">
                        {toBengaliDigits(reportDayGroups.length)} দিন ({toBengaliDigits(reportMonthPurchases.length)} বার বাজার)
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">কাঁচাবাজার ও ফল (মাসিক)</div>
                      <div className="text-base font-bold font-numeric mt-0.5">
                        {formatBDT(
                          groceryReport.groupedBreakdown.kachaBazarTotalPaisa +
                            groceryReport.groupedBreakdown.fruitsTotalPaisa,
                          useBengaliDigits
                        )}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">মাসের সর্বমোট খরচ</div>
                      <div className="text-base font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400 mt-0.5">
                        {formatBDT(groceryReport.totalSpentPaisa, useBengaliDigits)}
                      </div>
                    </div>
                  </div>

                  {reportDayGroups.length === 0 ? (
                    <p className="text-xs text-stone-400 py-8 text-center">
                      {formatMonthLabelBn(reportMonth)} মাসে এখনো কোনো বাজারের তথ্য নেই।
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {reportDayGroups.map((dg) => (
                        <div
                          key={dg.dateKey}
                          className="rounded-xl border border-stone-200 dark:border-[#1E3A32] overflow-hidden break-inside-avoid"
                        >
                          <div className="px-4 py-2 bg-[#0B5D4B] text-white flex items-center justify-between text-xs sm:text-sm font-bold">
                            <span>{formatDateBn(dg.dateKey, useBengaliDigits)}</span>
                            <span className="font-numeric">
                              দিনের মোট: {formatBDT(dg.totalPaisa, useBengaliDigits)}
                            </span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-stone-500 bg-stone-50 dark:bg-[#0B1411]">
                                  <th className="py-1.5 px-3">বাজার / দোকান</th>
                                  <th className="py-1.5 px-3">পণ্যের নাম ও খাত</th>
                                  <th className="py-1.5 px-3 text-right">পরিমাণ</th>
                                  <th className="py-1.5 px-3 text-right">দর</th>
                                  <th className="py-1.5 px-3 text-right">মোট টাকা</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                                {dg.purchases.flatMap((gp) =>
                                  gp.items.map((item, idx) => (
                                    <tr key={`${gp.id}-${idx}`}>
                                      <td className="py-1.5 px-3 text-stone-600 dark:text-stone-300">
                                        {gp.vendorName}
                                      </td>
                                      <td className="py-1.5 px-3 font-medium">
                                        {item.productNameBn}{' '}
                                        <span className="text-[11px] text-stone-400">
                                          ({GROCERY_CATEGORY_BN[item.category] ?? item.category})
                                        </span>
                                      </td>
                                      <td className="py-1.5 px-3 text-right font-numeric whitespace-nowrap">
                                        {useBengaliDigits ? toBengaliDigits(item.quantity) : item.quantity} {item.unit}
                                      </td>
                                      <td className="py-1.5 px-3 text-right font-numeric whitespace-nowrap">
                                        {formatBDT(item.unitPricePaisa, useBengaliDigits)}
                                      </td>
                                      <td className="py-1.5 px-3 text-right font-numeric font-bold whitespace-nowrap">
                                        {formatBDT(item.lineTotalPaisa, useBengaliDigits)}
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 3: MONTHLY GROUPED SUMMARY & SETTLEMENT STATEMENT */}
              {groceryPrintMode === 'monthly_grouped' && (
                <>
                  {/* Clean 4-Metric Summary Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">চলতি মাসের বাজার ও বিল</div>
                      <div className="text-base font-bold font-numeric mt-0.5">
                        {formatBDT(groceryReport.totalSpentPaisa, useBengaliDigits)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">পূর্বের বকেয়া</div>
                      <div className="text-base font-bold font-numeric mt-0.5">
                        {formatBDT(reportPrevUnpaidPaisa, useBengaliDigits)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">পরিশোধিত অর্থ</div>
                      <div className="text-base font-bold font-numeric text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {formatBDT(reportPaidPaisa, useBengaliDigits)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
                      <div className="text-[11px] text-stone-500">অবশিষ্ট বকেয়া</div>
                      <div className="text-base font-bold font-numeric text-rose-700 dark:text-rose-400 mt-0.5">
                        {formatBDT(reportRemainingDuePaisa, useBengaliDigits)}
                      </div>
                    </div>
                  </div>

                  {/* Month-End Grouped Breakdown (Kacha Bazar rolled up + Fruits + Medical + 6 Monthly Bills) */}
                  <div className="p-4 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32] space-y-3">
                    <div className="text-xs font-bold text-[#0B5D4B] dark:text-emerald-400">
                      মাস শেষে গ্রুপ-ভিত্তিক বিভাজন (কাঁচাবাজার একত্রে + আলাদা মাসিক বিল)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-white dark:bg-[#10211C] border border-stone-200/70 dark:border-[#1E3A32]">
                        <div className="text-stone-500 text-[11px]">কাঁচাবাজার ও সাধারণ বাজার</div>
                        <div className="font-bold font-numeric text-sm mt-0.5">
                          {formatBDT(groceryReport.groupedBreakdown.kachaBazarTotalPaisa, useBengaliDigits)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-[#10211C] border border-stone-200/70 dark:border-[#1E3A32]">
                        <div className="text-stone-500 text-[11px]">ফল কেনার খরচ</div>
                        <div className="font-bold font-numeric text-sm mt-0.5">
                          {formatBDT(groceryReport.groupedBreakdown.fruitsTotalPaisa, useBengaliDigits)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-[#10211C] border border-stone-200/70 dark:border-[#1E3A32]">
                        <div className="text-stone-500 text-[11px]">মেডিক্যাল সংক্রান্ত খরচ</div>
                        <div className="font-bold font-numeric text-sm mt-0.5">
                          {formatBDT(groceryReport.groupedBreakdown.medicalTotalPaisa, useBengaliDigits)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-[#10211C] border border-stone-200/70 dark:border-[#1E3A32]">
                        <div className="text-stone-500 text-[11px]">মাসিক বিলসমূহ (মোট)</div>
                        <div className="font-bold font-numeric text-sm mt-0.5">
                          {formatBDT(groceryReport.groupedBreakdown.monthlyBillsTotalPaisa, useBengaliDigits)}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                      {groceryReport.groupedBreakdown.monthlyBillGroups.map((bg) => (
                        <div
                          key={bg.key}
                          className="p-2 rounded-lg bg-white dark:bg-[#10211C] border border-stone-200/60 dark:border-[#1E3A32]"
                        >
                          <div className="text-[11px] text-stone-500 truncate">{bg.labelBn}</div>
                          <div className="font-bold font-numeric mt-0.5">
                            {formatBDT(bg.totalSpentPaisa, useBengaliDigits)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Itemized Product Summary Table */}
                  {groceryReport.products.length === 0 ? (
                    <p className="text-xs text-stone-400 py-6 text-center">
                      {formatMonthLabelBn(reportMonth)} মাসে এখনো কোনো বাজারের তথ্য নেই।
                    </p>
                  ) : (
                    <div className="space-y-5">
                      <div>
                        <h3 className="text-xs font-bold text-stone-500 uppercase tracking-wider mb-2">
                          পণ্যভিত্তিক মাসিক বিবরণ ({toBengaliDigits(groceryReport.products.length)}টি পণ্য ·{' '}
                          {toBengaliDigits(groceryReport.purchaseCount)}টি বাজার)
                        </h3>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                              <tr className="bg-[#0B5D4B] text-white">
                                <th className="py-2.5 px-3 font-semibold rounded-tl-lg">পণ্যের নাম</th>
                                <th className="py-2.5 px-3 font-semibold">ক্যাটাগরি</th>
                                <th className="py-2.5 px-3 font-semibold text-right">পরিমাণ ও একক</th>
                                <th className="py-2.5 px-3 font-semibold text-right">গড় দর</th>
                                <th className="py-2.5 px-3 font-semibold text-right rounded-tr-lg">মোট টাকা</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                              {groceryReport.products.map((p) => (
                                <tr key={`${p.productId}-${p.unit}`} className="even:bg-stone-50/70 dark:even:bg-[#0B1411]/50">
                                  <td className="py-2 px-3 font-semibold">
                                    {p.productNameBn}{' '}
                                    <span className="text-xs font-normal text-stone-400">({p.productName})</span>
                                  </td>
                                  <td className="py-2 px-3 text-xs text-stone-500">
                                    {GROCERY_CATEGORY_BN[p.category] ?? p.category}
                                  </td>
                                  <td className="py-2 px-3 text-right font-numeric">
                                    {useBengaliDigits ? toBengaliDigits(p.totalQuantity) : p.totalQuantity} {p.unit}
                                  </td>
                                  <td className="py-2 px-3 text-right font-numeric text-stone-600 dark:text-stone-300">
                                    {formatBDT(p.weightedAvgPricePaisa, useBengaliDigits)}
                                  </td>
                                  <td className="py-2 px-3 text-right font-numeric font-bold">
                                    {formatBDT(p.totalSpentPaisa, useBengaliDigits)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="border-t-2 border-stone-300 dark:border-[#1E3A32] font-bold">
                                <td colSpan={4} className="py-2.5 px-3 text-right">
                                  মোট মাসিক বাজার ও বিল খরচ
                                </td>
                                <td className="py-2.5 px-3 text-right font-numeric text-[#0B5D4B] dark:text-emerald-400">
                                  {formatBDT(groceryReport.totalSpentPaisa, useBengaliDigits)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>

                      {/* Compact Date-wise Log for Verification */}
                      {reportMonthPurchases.length > 0 && (
                        <div>
                          <h3 className="text-xs font-bold text-stone-500 uppercase tracking-wider mb-2">
                            তারিখ ও সময়ভিত্তিক বাজার লগ
                          </h3>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-stone-500">
                                  <th className="py-2 px-2">তারিখ ও সময়</th>
                                  <th className="py-2 px-2">বাজার / দোকান</th>
                                  <th className="py-2 px-2">পেমেন্ট মাধ্যম</th>
                                  <th className="py-2 px-2 text-right">বিল (৳)</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                                {reportMonthPurchases.map((gp) => {
                                  const splitsLabel =
                                    gp.paymentSplits && gp.paymentSplits.length > 0
                                      ? gp.paymentSplits
                                          .map(
                                            (sp) =>
                                              `${sp.methodLabel || getAccountName(sp.accountId)} (${formatBDT(
                                                sp.amountPaisa,
                                                useBengaliDigits
                                              )})`
                                          )
                                          .join(' + ')
                                      : getAccountName(gp.accountId);
                                  return (
                                    <tr key={gp.id}>
                                      <td className="py-1.5 px-2 text-stone-500 whitespace-nowrap">
                                        {formatDateTimeBn(gp.purchasedAt, useBengaliDigits)}
                                      </td>
                                      <td className="py-1.5 px-2 font-medium">{gp.vendorName}</td>
                                      <td className="py-1.5 px-2 text-stone-500">{splitsLabel}</td>
                                      <td className="py-1.5 px-2 text-right font-numeric font-semibold whitespace-nowrap">
                                        {formatBDT(gp.totalAmountPaisa, useBengaliDigits)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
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
                  সেটিংস: ব্যাকআপ ও ডেমো ডেটা ব্যবস্থাপনা
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  আসল হিসাব শুরু করার আগে চাইলে ডেমো ও পুরনো সকল লেনদেন ক্লিয়ার করে অ্যাকাউন্ট ব্যালেন্স ৳০ তে রিসেট করতে পারেন (ক্যাটাগরি ও পণ্যের তালিকা সুরক্ষিত থাকবে)।
                </p>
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
                    নমুনা (ডেমো) ডেটা লোড করুন
                  </button>
                  <button
                    type="button"
                    disabled={busy || clearBusy}
                    onClick={() => setConfirmClearOpen(true)}
                    className="px-3.5 py-2 rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-100 dark:hover:bg-red-950/50"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> ডেমো / সকল হিসাব ক্লিয়ার করুন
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
                      <th className="py-2">তারিখ ও সময়</th>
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
                          <td className="py-2 text-stone-500 whitespace-nowrap">
                            {formatDateTimeBn(log.occurredAt, useBengaliDigits)}
                          </td>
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

      <ConfirmActionModal
        open={confirmClearOpen}
        tone="danger"
        title="ডেমো ও সকল লেনদেন ক্লিয়ার করবেন?"
        description="এতে আপনার আয়-ব্যয়, বাজার, ট্রিপ, সোহাগ ভাইয়ের ফান্ড, কাস্টোডিয়াল, ক্যাশ এক্সচেঞ্জ এবং ঋণের সকল এন্ট্রি মুছে যাবে এবং সকল অ্যাকাউন্ট ব্যালেন্স ৳০ তে রিসেট হবে। ব্যক্তিগত ক্যাটাগরি ও বাজার পণ্যের ক্যাটালগ অক্ষুণ্ণ থাকবে।"
        details="প্রয়োজনে ক্লিয়ার করার আগে 'সম্পূর্ণ JSON ব্যাকআপ' ডাউনলোড করে সংরক্ষণ করুন।"
        confirmLabel="হ্যাঁ, সব ক্লিয়ার করুন"
        busy={clearBusy}
        onConfirm={handleConfirmClearDemo}
        onClose={() => !clearBusy && setConfirmClearOpen(false)}
      />
    </div>
  );
}
