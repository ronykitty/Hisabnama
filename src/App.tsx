import { useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BookMarked,
  BookOpen,
  Compass,
  FileBarChart2,
  HandCoins,
  Landmark,
  LogOut,
  Menu,
  Moon,
  Plus,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { HisabProvider, useHisab } from './context/HisabContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { BrandMark } from './components/BrandMark.tsx';
import { QuickAddModal } from './components/QuickAddModal.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { PersonalLedgerView } from './components/PersonalLedgerView.tsx';
import { TripsView } from './components/TripsView.tsx';
import { GroceryView } from './components/GroceryView.tsx';
import { SohagLedgersView } from './components/SohagLedgersView.tsx';
import { AccountsExchangeView } from './components/AccountsExchangeView.tsx';
import { LoansSpecialView } from './components/LoansSpecialView.tsx';
import { ReportsAdminView } from './components/ReportsAdminView.tsx';
import { GuideView } from './components/GuideView.tsx';
import type { ModuleKey } from './types/accounting.ts';

type NavId =
  | 'dashboard'
  | 'personal'
  | 'trips'
  | 'grocery'
  | 'sohag'
  | 'accounts'
  | 'exchange'
  | 'loans'
  | 'special'
  | 'reports'
  | 'admin'
  | 'guide';

function HisabShell() {
  const {
    firebaseUser,
    profile,
    authLoading,
    logout,
    theme,
    toggleTheme,
    useBengaliDigits,
    toggleBengaliDigits,
    canView,
  } = useHisab();

  const [activeNav, setActiveNav] = useState<NavId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F4EE] dark:bg-[#0B1411] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-[#0B5D4B] dark:text-emerald-400">
          <BrandMark size={32} />
          <span>হিসাবনামা প্রস্তুত হচ্ছে...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginScreen />;
  }

  const navItems: { id: NavId; label: string; icon: typeof BarChart3; mod: ModuleKey }[] = [
    { id: 'dashboard', label: 'ড্যাশবোর্ড', icon: BarChart3, mod: 'dashboard' },
    { id: 'personal', label: 'ব্যক্তিগত আয়-ব্যয়', icon: BookOpen, mod: 'personal' },
    { id: 'trips', label: 'ভ্রমণ ও ট্রিপ', icon: Compass, mod: 'trips' },
    { id: 'grocery', label: 'মাসিক বাজার ও বিল', icon: ShoppingBasket, mod: 'grocery' },
    { id: 'sohag', label: 'সোহাগ ভাই ফান্ড', icon: Wallet, mod: 'direct_funds' },
    { id: 'accounts', label: 'ব্যাংক ও অ্যাকাউন্ট', icon: Landmark, mod: 'accounts' },
    { id: 'exchange', label: 'ক্যাশ এক্সচেঞ্জ', icon: ArrowLeftRight, mod: 'cash_exchange' },
    { id: 'loans', label: 'পাওনা, দেনা ও ঋণ', icon: HandCoins, mod: 'loans' },
    { id: 'special', label: 'বিশেষ পারিবারিক খরচ', icon: Sparkles, mod: 'special_expenses' },
    { id: 'reports', label: 'রিপোর্ট ও এক্সপোর্ট', icon: FileBarChart2, mod: 'reports' },
    { id: 'admin', label: 'সেটিংস ও অনুমতি', icon: ShieldCheck, mod: 'admin' },
    { id: 'guide', label: 'নির্দেশিকা (ReadMe)', icon: BookMarked, mod: 'dashboard' },
  ];

  const visibleNav = navItems.filter((item) => {
    if (item.id === 'guide') return true;
    if (item.id === 'sohag') return canView('direct_funds') || canView('custodial');
    if (item.id === 'admin') return profile.role === 'super_admin';
    return canView(item.mod);
  });

  const handleSelectNav = (id: NavId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F4EE] dark:bg-[#0B1411] text-[#10211C] dark:text-[#EEF2EF] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#10211C] border-r border-stone-200 dark:border-[#1E3A32] p-4 justify-between overflow-y-auto no-print">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-1">
            <BrandMark size={36} />
            <div>
              <div className="text-lg font-bold leading-none text-[#0B5D4B] dark:text-emerald-400">
                হিসাবনামা
              </div>
              <div className="text-[11px] font-medium tracking-widest text-stone-400 mt-1">
                HISABNAMA
              </div>
            </div>
          </div>

          <nav className="space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0B5D4B] text-white'
                      : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#172D26]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-stone-200 dark:border-[#1E3A32] mt-4">
          <div className="px-2">
            <div className="text-xs font-bold truncate">{profile.displayName}</div>
            <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">{profile.email}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleTheme}
              className="flex-1 py-2 px-2.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-stone-50 dark:hover:bg-[#172D26]"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? 'ডার্ক' : 'লাইট'}
            </button>
            <button
              onClick={toggleBengaliDigits}
              className="py-2 px-2.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-[#172D26]"
              title="সংখ্যা ফরম্যাট পরিবর্তন (১২৩ / 123)"
            >
              {useBengaliDigits ? '১২৩' : '123'}
            </button>
            <button
              onClick={logout}
              className="p-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-stone-500 hover:text-red-600"
              title="লগআউট"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Clean 3-zone contract) */}
        <header className="sticky top-0 z-30 bg-[#F6F4EE]/95 dark:bg-[#0B1411]/95 backdrop-blur-sm border-b border-stone-200 dark:border-[#1E3A32] px-4 sm:px-8 h-14 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] shrink-0"
              aria-label="মেনু খুলুন"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-bold text-[#0B5D4B] dark:text-emerald-400 truncate">
              {visibleNav.find((n) => n.id === activeNav)?.label ?? 'হিসাবনামা'}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-6 text-xs font-medium text-stone-500 dark:text-stone-400">
            <button onClick={() => handleSelectNav('personal')} className="hover:text-[#0B5D4B] whitespace-nowrap">
              আয়-ব্যয়
            </button>
            <button onClick={() => handleSelectNav('grocery')} className="hover:text-[#0B5D4B] whitespace-nowrap">
              বাজার বিল
            </button>
            <button onClick={() => handleSelectNav('sohag')} className="hover:text-[#0B5D4B] whitespace-nowrap">
              সোহাগ ভাই
            </button>
            <button onClick={() => handleSelectNav('reports')} className="hover:text-[#0B5D4B] whitespace-nowrap">
              রিপোর্ট
            </button>
          </div>

          <button
            onClick={() => setQuickAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            দ্রুত এন্ট্রি
          </button>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden bg-black/50 flex">
            <div className="w-72 max-w-[85vw] bg-white dark:bg-[#10211C] h-full p-4 flex flex-col justify-between overflow-y-auto">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <BrandMark size={32} />
                    <span className="font-bold text-[#0B5D4B] dark:text-emerald-400">হিসাবনামা</span>
                  </div>
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-[#172D26]"
                    aria-label="মেনু বন্ধ করুন"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="space-y-1">
                  {visibleNav.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleSelectNav(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                          activeNav === item.id
                            ? 'bg-[#0B5D4B] text-white'
                            : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#172D26]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
              <div className="pt-3 mt-4 border-t border-stone-200 dark:border-[#1E3A32] space-y-2">
                <div className="px-1">
                  <div className="text-xs font-bold truncate">{profile.displayName}</div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">{profile.email}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={toggleTheme}
                    className="flex-1 py-2 px-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                    {theme === 'light' ? 'ডার্ক' : 'লাইট'}
                  </button>
                  <button
                    onClick={toggleBengaliDigits}
                    className="py-2 px-2.5 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold"
                    title="সংখ্যা ফরম্যাট পরিবর্তন (১২৩ / 123)"
                  >
                    {useBengaliDigits ? '১২৩' : '123'}
                  </button>
                  <button
                    onClick={logout}
                    className="py-2 px-3 rounded-lg border border-stone-200 dark:border-[#1E3A32] text-xs text-red-600 font-medium"
                  >
                    লগআউট
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeNav === 'dashboard' && <DashboardView onOpenQuickAdd={() => setQuickAddOpen(true)} />}
          {activeNav === 'personal' && <PersonalLedgerView />}
          {activeNav === 'trips' && <TripsView />}
          {activeNav === 'grocery' && <GroceryView />}
          {activeNav === 'sohag' && <SohagLedgersView />}
          {activeNav === 'accounts' && <AccountsExchangeView initialTab="accounts" />}
          {activeNav === 'exchange' && <AccountsExchangeView initialTab="exchange" />}
          {activeNav === 'loans' && <LoansSpecialView initialTab="loans" />}
          {activeNav === 'special' && <LoansSpecialView initialTab="special" />}
          {activeNav === 'reports' && <ReportsAdminView initialTab="reports" />}
          {activeNav === 'admin' && <ReportsAdminView initialTab="admin" />}
          {activeNav === 'guide' && <GuideView onNavigate={handleSelectNav} />}
        </main>
      </div>

      <QuickAddModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HisabProvider>
        <HisabShell />
      </HisabProvider>
    </ErrorBoundary>
  );
}
