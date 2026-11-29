import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase.ts';
import { bootstrapUserAndWorkspace } from '../lib/ledgerService.ts';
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

interface HisabContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authLoading: boolean;
  dataLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  useBengaliDigits: boolean;
  toggleBengaliDigits: () => void;
  selectedMonthKey: string;
  setSelectedMonthKey: (key: string) => void;
  canView: (mod: ModuleKey) => boolean;
  canAdd: (mod: ModuleKey) => boolean;
  canEdit: (mod: ModuleKey) => boolean;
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

export function HisabProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);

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
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthLoading(false);
        return;
      }
      try {
        setAuthLoading(true);
        const prof = await bootstrapUserAndWorkspace({
          uid: user.uid,
          email: user.email ?? '',
          displayName: user.displayName ?? user.email ?? 'User',
        });
        setProfile(prof);
      } catch (err) {
        console.error('Bootstrap failed:', err);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!profile || !firebaseUser) {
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
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];
    const ownerUid = profile.workspaceOwnerUid;
    const isOwner = ownerUid === firebaseUser.uid || profile.role === 'super_admin';

    const subscribeCol = <T,>(
      colName: string,
      mod: ModuleKey,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      allowSharedQuery = false
    ) => {
      const hasAccess = profile.role === 'super_admin' || profile.permissions?.[mod]?.view;
      if (!hasAccess) {
        setter([]);
        return;
      }
      const q = isOwner
        ? query(collection(db, colName), where('ownerId', '==', ownerUid))
        : allowSharedQuery
        ? query(collection(db, colName), where('viewerEmails', 'array-contains', profile.email))
        : query(collection(db, colName), where('ownerId', '==', ownerUid));

      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
          setter(rows);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, colName);
        }
      );
      unsubs.push(unsub);
    };

    subscribeCol<FinancialAccount>('accounts', 'accounts', setAccounts, true);
    subscribeCol<AccountMovement>('account_movements', 'accounts', setMovements, false);
    subscribeCol<AccountTransfer>('account_transfers', 'accounts', setTransfers, false);
    subscribeCol<MonthlyClosing>('monthly_closings', 'accounts', setMonthlyClosings, false);
    subscribeCol<TransactionCategory>('categories', 'personal', setCategories, true);
    subscribeCol<PersonalTransaction>('personal_transactions', 'personal', setPersonalTransactions, true);
    subscribeCol<Trip>('trips', 'trips', setTrips, false);
    subscribeCol<TripExpense>('trip_expenses', 'trips', setTripExpenses, false);
    subscribeCol<GroceryProduct>('grocery_products', 'grocery', setGroceryProducts, true);
    subscribeCol<GroceryPurchase>('grocery_purchases', 'grocery', setGroceryPurchases, true);
    subscribeCol<GrocerySettlement>('grocery_settlements', 'grocery', setGrocerySettlements, true);
    subscribeCol<DirectFund>('direct_funds', 'direct_funds', setDirectFunds, false);
    subscribeCol<CustodialEntry>('custodial_ledger', 'custodial', setCustodialEntries, false);
    subscribeCol<CashExchange>('cash_exchanges', 'cash_exchange', setCashExchanges, false);
    subscribeCol<ContactLedger>('contacts_ledger', 'loans', setContacts, false);
    subscribeCol<SpecialExpense>('special_expenses', 'special_expenses', setSpecialExpenses, false);
    subscribeCol<WorkspaceMember>('workspace_members', 'admin', setWorkspaceMembers, false);
    subscribeCol<AuditLog>('audit_logs', 'admin', setAuditLogs, false);

    setDataLoading(false);

    return () => {
      for (const u of unsubs) u();
    };
  }, [profile, firebaseUser]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleAuthProvider);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const toggleBengaliDigits = () => setUseBengaliDigits((prev) => !prev);

  const canView = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.view);
  const canAdd = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.add);
  const canEdit = (mod: ModuleKey) =>
    profile?.role === 'super_admin' || Boolean(profile?.permissions?.[mod]?.edit);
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
        signInWithGoogle,
        logout,
        theme,
        toggleTheme,
        useBengaliDigits,
        toggleBengaliDigits,
        selectedMonthKey,
        setSelectedMonthKey,
        canView,
        canAdd,
        canEdit,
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
