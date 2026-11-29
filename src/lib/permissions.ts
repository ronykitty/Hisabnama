import type { ModuleKey, PermissionFlags, PermissionMatrix, RoleKey } from '../types/accounting.ts';

export const ALL_MODULES: { key: ModuleKey; labelBn: string; labelEn: string }[] = [
  { key: 'dashboard', labelBn: 'ড্যাশবোর্ড', labelEn: 'Dashboard' },
  { key: 'personal', labelBn: 'ব্যক্তিগত আয়-ব্যয়', labelEn: 'Personal Income & Expenses' },
  { key: 'trips', labelBn: 'ভ্রমণ ও ট্রিপ', labelEn: 'Trip Management' },
  { key: 'grocery', labelBn: 'মাসিক বাজার ও নিষ্পত্তি', labelEn: 'Household Grocery & Settlement' },
  { key: 'direct_funds', labelBn: 'সোহাগ ভাই ডিরেক্ট ফান্ড', labelEn: 'Sohag Bhai Direct Funds' },
  { key: 'custodial', labelBn: 'কাস্টোডিয়াল ব্যালেন্স', labelEn: 'Sohag Bhai Custodial' },
  { key: 'accounts', labelBn: 'ব্যাংক, ক্যাশ ও এমএফএস', labelEn: 'Accounts & Transfers' },
  { key: 'cash_exchange', labelBn: 'ভাবি ও সাকিনা এক্সচেঞ্জ', labelEn: 'Cash Exchange' },
  { key: 'loans', labelBn: 'পাওনা, দেনা ও ঋণ', labelEn: 'Receivables, Payables & Loans' },
  { key: 'special_expenses', labelBn: 'বিশেষ পারিবারিক খরচ', labelEn: 'Special Expenses' },
  { key: 'reports', labelBn: 'রিপোর্ট ও অ্যানালিটিক্স', labelEn: 'Reports & Analytics' },
  { key: 'admin', labelBn: 'ব্যবহারকারী ও পারমিশন', labelEn: 'Users & Audit Logs' },
];

const FULL_ACCESS: PermissionFlags = {
  view: true,
  add: true,
  edit: true,
  delete: true,
  export: true,
  download: true,
};

const NO_ACCESS: PermissionFlags = {
  view: false,
  add: false,
  edit: false,
  delete: false,
  export: false,
  download: false,
};

const READ_AND_DOWNLOAD: PermissionFlags = {
  view: true,
  add: false,
  edit: false,
  delete: false,
  export: true,
  download: true,
};

const ADD_AND_VIEW: PermissionFlags = {
  view: true,
  add: true,
  edit: true,
  delete: false,
  export: false,
  download: false,
};

export function createRolePermissions(role: RoleKey): PermissionMatrix {
  const base: PermissionMatrix = {
    dashboard: { ...NO_ACCESS },
    personal: { ...NO_ACCESS },
    trips: { ...NO_ACCESS },
    grocery: { ...NO_ACCESS },
    direct_funds: { ...NO_ACCESS },
    custodial: { ...NO_ACCESS },
    accounts: { ...NO_ACCESS },
    cash_exchange: { ...NO_ACCESS },
    loans: { ...NO_ACCESS },
    special_expenses: { ...NO_ACCESS },
    reports: { ...NO_ACCESS },
    admin: { ...NO_ACCESS },
  };

  if (role === 'super_admin') {
    for (const m of ALL_MODULES) {
      base[m.key] = { ...FULL_ACCESS };
    }
    return base;
  }

  if (role === 'family_viewer') {
    // Example: Sohag Bhai can ONLY view his household grocery reports & payment statements
    base.dashboard = { ...READ_AND_DOWNLOAD, export: false, download: false };
    base.grocery = { ...READ_AND_DOWNLOAD };
    base.reports = { ...READ_AND_DOWNLOAD };
    return base;
  }

  if (role === 'market_viewer') {
    base.dashboard = { ...READ_AND_DOWNLOAD, export: false, download: false };
    base.grocery = { ...READ_AND_DOWNLOAD };
    return base;
  }

  if (role === 'entry_operator') {
    base.dashboard = { ...READ_AND_DOWNLOAD, export: false, download: false };
    base.grocery = { ...ADD_AND_VIEW };
    base.personal = { ...ADD_AND_VIEW };
    return base;
  }

  // custom defaults to dashboard view only until Super Admin toggles flags
  base.dashboard = { ...READ_AND_DOWNLOAD, export: false, download: false };
  return base;
}

export const ROLE_LABELS: Record<RoleKey, { bn: string; en: string }> = {
  super_admin: { bn: 'সুপার অ্যাডমিন', en: 'Super Admin' },
  family_viewer: { bn: 'পারিবারিক ভিউয়ার (সোহাগ ভাই)', en: 'Family Viewer' },
  market_viewer: { bn: 'বাজার ভিউয়ার', en: 'Market Viewer' },
  entry_operator: { bn: 'এন্ট্রি অপারেটর', en: 'Entry Operator' },
  custom: { bn: 'কাস্টম রোল', en: 'Custom Role' },
};
