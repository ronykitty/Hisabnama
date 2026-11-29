import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, onLedgerChanged, supabase } from '../lib/supabase.ts';
import {
  bootstrapUserAndWorkspace,
  mapAccountRow,
  mapAuditLogRow,
  mapCashExchangeRow,
  mapCategoryRow,
  mapContactLedgerRow,
  mapCustodialEntryRow,
  mapDirectFundRow,
  mapGroceryProductRow,
  mapGroceryPurchaseRow,
  mapGrocerySettlementRow,
  mapMonthlyClosingRow,
  mapMovementRow,
  mapPersonalTxRow,
  mapSpecialExpenseRow,
  mapTransferRow,
  mapTripExpenseRow,
  mapTripRow,
  mapWorkspaceMemberRow,
} from '../lib/ledgerService.ts';
import { computeDashboardSummaries, getDhakaMonthKey } from '../lib/money.ts';
import type {
  AccountMovement,
  AccountTransfer,
  AuditLog,
  CashExchange,
  ContactLedger,
  CustodialEntry,
  DirectFund,
  FinancialAccount,
  GroceryProduct,
  GroceryPurchase,
  GrocerySettlement,
  ModuleKey,
  MonthlyClosing,
  PersonalTransaction,
  SpecialExpense,
  TransactionCategory,
  Trip,
  TripExpense,
  UserProfile,
  WorkspaceMember,
} from '../types/accounting.ts';

export interface AuthSessionUser {
  uid: string;
  email: string;
  displayName: string;
}

interface SignUpResult {
  needsEmailConfirmation: boolean;
}

interface HisabContextValue {
  firebaseUser: AuthSessionUser | null;
  profile: UserProfile | null;
  authLoading: boolean;
  dataLoading: boolean;
  authError: string;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<SignUpResult>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshData: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  useBengaliDigits: boolean;
  toggleBengaliDigits: () => void;
  selectedMonthKey: string;
  setSelectedMonthKey: (key: string) => void;
  canView: (mod: ModuleKey) => boolean;
  canAdd: (mod: ModuleKey) => boolean;
  canEdit: (mod: ModuleKey) => boolean;
  canDelete: (mod: ModuleKey) => boolean;
  canExport: (mod: ModuleKey) => boolean;
  // Ledger Data
  accounts: FinancialAccount[];
  movements: AccountMovement[];
  transfers: AccountTransfer[];
  monthlyClosings: MonthlyClosing[];
  categories: TransactionCategory[];
  personalTransactions: PersonalTransaction[];
  trips: Trip[];
  tripExpenses: TripExpense[];
  groceryProducts: GroceryProduct[];
  groceryPurchases: GroceryPurchase[];
  grocerySettlements: GrocerySettlement[];
  directFunds: DirectFund[];
  custodialEntries: CustodialEntry[];
  cashExchanges: CashExchange[];
  contacts: ContactLedger[];
  specialExpenses: SpecialExpense[];
  workspaceMembers: WorkspaceMember[];
  auditLogs: AuditLog[];
  summaries: ReturnType<typeof computeDashboardSummaries>;
}

const HisabContext = createContext<HisabContextValue | null>(null);

function toSessionUser(user: User | null): AuthSessionUser | null {
  if (!user) return null;
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const displayName =
    (typeof meta?.full_name === 'string' && meta.full_name) ||
    (typeof meta?.name === 'string' && meta.name) ||
    user.email?.split('@')[0] ||
    'User';
  return {
    uid: user.id,
    email: user.email ?? '',
    displayName,
  };
}

export function HisabProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<AuthSessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('hisabnama_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const [useBengaliDigits, setUseBengaliDigits] = useState(true);
  const [selectedMonthKey, setSelectedMonthKey] = useState(() => getDhakaMonthKey());

  // Ledger state
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [movements, setMovements] = useState<AccountMovement[]>([]);
  const [transfers, setTransfers] = useState<AccountTransfer[]>([]);
  const [monthlyClosings, setMonthlyClosings] = useState<MonthlyClosing[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const [personalTransactions, setPersonalTransactions] = useState<PersonalTransaction[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripExpenses, setTripExpenses] = useState<TripExpense[]>([]);
  const [groceryProducts, setGroceryProducts] = useState<GroceryProduct[]>([]);
  const [groceryPurchases, setGroceryPurchases] = useState<GroceryPurchase[]>([]);
  const [grocerySettlements, setGrocerySettlements] = useState<GrocerySettlement[]>([]);
  const [directFunds, setDirectFunds] = useState<DirectFund[]>([]);
  const [custodialEntries, setCustodialEntries] = useState<CustodialEntry[]>([]);
  const [cashExchanges, setCashExchanges] = useState<CashExchange[]>([]);
  const [contacts, setContacts] = useState<ContactLedger[]>([]);
  const [specialExpenses, setSpecialExpenses] = useState<SpecialExpense[]>([]);
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMember[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('hisabnama_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;

    const handleSessionUser = async (supaUser: User | null) => {
      if (!active) return;
      const mapped = toSessionUser(supaUser);
      setFirebaseUser(mapped);
      if (!mapped) {
        setProfile(null);
        setAuthError('');
        setAuthLoading(false);
        return;
      }
      try {
        setAuthLoading(true);
        setAuthError('');
        const prof = await bootstrapUserAndWorkspace(mapped);
        if (active) setProfile(prof);
      } catch (err) {
        console.error('Supabase bootstrap failed:', err);
        if (active) {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'ওয়ার্কস্পেস লোড করতে সমস্যা হয়েছে। supabase/schema.sql রান করা হয়েছে কিনা যাচাই করুন।'
          );
          setProfile(null);
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      void handleSessionUser(data.session?.user ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void handleSessionUser(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const clearLedgerState = useCallback(() => {
    setAccounts([]);
    setMovements([]);
    setTransfers([]);
    setMonthlyClosings([]);
    setCategories([]);
    setPersonalTransactions([]);
    setTrips([]);
    setTripExpenses([]);
    setGroceryProducts([]);
    setGroceryPurchases([]);
    setGrocerySettlements([]);
    setDirectFunds([]);
    setCustodialEntries([]);
    setCashExchanges([]);
    setContacts([]);
    setSpecialExpenses([]);
    setWorkspaceMembers([]);
    setAuditLogs([]);
  }, []);

  const loadAllTables = useCallback(async () => {
    const sb = supabase;
    if (!sb || !profile || !firebaseUser) {
      clearLedgerState();
      return;
    }

    const ownerUid = profile.workspaceOwnerUid;
    const isSuper = profile.role === 'super_admin' || ownerUid === firebaseUser.uid;
    const hasMod = (mod: ModuleKey) => isSuper || Boolean(profile.permissions?.[mod]?.view);

    const fetchTable = async <T,>(
      table: string,
      enabled: boolean,
      mapper: (r: Record<string, unknown>) => T,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      if (!enabled) {
        setter([]);
        return;
      }
      const { data, error } = await sb.from(table).select('*').eq('owner_id', ownerUid);
      if (error) {
        console.warn(`Table load skipped (${table}):`, error.message);
        return;
      }
      setter(((data ?? []) as Record<string, unknown>[]).map(mapper));
    };

    setDataLoading(true);
    try {
      await Promise.all([
        fetchTable('accounts', true, mapAccountRow, setAccounts),
        fetchTable('account_movements', hasMod('accounts'), mapMovementRow, setMovements),
        fetchTable('account_transfers', hasMod('accounts'), mapTransferRow, setTransfers),
        fetchTable('monthly_closings', hasMod('accounts'), mapMonthlyClosingRow, setMonthlyClosings),
        fetchTable('categories', hasMod('personal'), mapCategoryRow, setCategories),
        fetchTable('personal_transactions', hasMod('personal'), mapPersonalTxRow, setPersonalTransactions),
        fetchTable('trips', hasMod('trips'), mapTripRow, setTrips),
        fetchTable('trip_expenses', hasMod('trips'), mapTripExpenseRow, setTripExpenses),
        fetchTable('grocery_products', hasMod('grocery'), mapGroceryProductRow, setGroceryProducts),
        fetchTable('grocery_purchases', hasMod('grocery'), mapGroceryPurchaseRow, setGroceryPurchases),
        fetchTable('grocery_settlements', hasMod('grocery'), mapGrocerySettlementRow, setGrocerySettlements),
        fetchTable('direct_funds', hasMod('direct_funds'), mapDirectFundRow, setDirectFunds),
        fetchTable('custodial_ledger', hasMod('custodial'), mapCustodialEntryRow, setCustodialEntries),
        fetchTable('cash_exchanges', hasMod('cash_exchange'), mapCashExchangeRow, setCashExchanges),
        fetchTable('contacts_ledger', hasMod('loans'), mapContactLedgerRow, setContacts),
        fetchTable('special_expenses', hasMod('special_expenses'), mapSpecialExpenseRow, setSpecialExpenses),
        fetchTable('workspace_members', hasMod('admin'), mapWorkspaceMemberRow, setWorkspaceMembers),
        fetchTable('audit_logs', hasMod('admin'), mapAuditLogRow, setAuditLogs),
      ]);
    } finally {
      setDataLoading(false);
    }
  }, [clearLedgerState, firebaseUser, profile]);

  useEffect(() => {
    void loadAllTables();
    const unsubChanged = onLedgerChanged(() => {
      void loadAllTables();
    });

    const sb = supabase;
    if (!sb || !profile) {
      return () => {
        unsubChanged();
      };
    }

    const channel = sb
      .channel(`hisabnama_${profile.workspaceOwnerUid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', filter: `owner_id=eq.${profile.workspaceOwnerUid}` },
        () => {
          void loadAllTables();
        }
      )
      .subscribe();

    return () => {
      unsubChanged();
      void sb.removeChannel(channel);
    };
  }, [loadAllTables, profile]);

  const signInWithEmail = async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase কনফিগার করা হয়নি।');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    displayName: string
  ): Promise<SignUpResult> => {
    if (!supabase) throw new Error('Supabase কনফিগার করা হয়নি।');
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: displayName.trim() },
      },
    });
    if (error) throw new Error(error.message);
    return { needsEmailConfirmation: !data.session };
  };

  const signInWithGoogle = async () => {
    if (!supabase) throw new Error('Supabase কনফিগার করা হয়নি।');
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: redirectTo ? { redirectTo } : undefined,
    });
    if (error) throw new Error(error.message);
  };

  const logout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const toggleBengaliDigits = () => setUseBengaliDigits((prev) => !prev);

  const canView = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.view);
  const canAdd = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.add);
  const canEdit = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.edit);
  const canDelete = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.delete);
  const canExport = (mod: ModuleKey) =>
    profile?.role === 'super_admin' ||
    Boolean(profile?.permissions?.[mod]?.export || profile?.permissions?.[mod]?.download);

  const summaries = useMemo(
    () =>
      computeDashboardSummaries({
        accounts,
        personalTransactions,
        groceryPurchases,
        grocerySettlements,
        directFunds,
        custodialEntries,
        cashExchanges,
        contacts,
        selectedMonthKey,
      }),
    [
      accounts,
      personalTransactions,
      groceryPurchases,
      grocerySettlements,
      directFunds,
      custodialEntries,
      cashExchanges,
      contacts,
      selectedMonthKey,
    ]
  );

  return (
    <HisabContext.Provider
      value={{
        firebaseUser,
        profile,
        authLoading,
        dataLoading,
        authError,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        logout,
        refreshData: loadAllTables,
        theme,
        toggleTheme,
        useBengaliDigits,
        toggleBengaliDigits,
        selectedMonthKey,
        setSelectedMonthKey,
        canView,
        canAdd,
        canEdit,
        canDelete,
        canExport,
        accounts,
        movements,
        transfers,
        monthlyClosings,
        categories,
        personalTransactions,
        trips,
        tripExpenses,
        groceryProducts,
        groceryPurchases,
        grocerySettlements,
        directFunds,
        custodialEntries,
        cashExchanges,
        contacts,
        specialExpenses,
        workspaceMembers,
        auditLogs,
        summaries,
      }}
    >
      {children}
    </HisabContext.Provider>
  );
}

export function useHisab() {
  const ctx = useContext(HisabContext);
  if (!ctx) throw new Error('useHisab must be used within HisabProvider');
  return ctx;
}
