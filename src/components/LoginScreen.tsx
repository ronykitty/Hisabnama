import React, { useState } from 'react';
import { BookOpen, Calculator, LogIn, Mail, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { isSupabaseConfigured } from '../lib/supabase.ts';
import { BrandMark } from './BrandMark.tsx';

export function LoginScreen() {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, authError } = useHisab();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim() || !password) {
      setError('অনুগ্রহ করে ইমেইল এবং পাসওয়ার্ড লিখুন।');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        const res = await signUpWithEmail(email, password, displayName || email.split('@')[0]);
        if (res.needsEmailConfirmation) {
          setInfo(
            'অ্যাকাউন্ট তৈরি হয়েছে! আপনার ইমেইলের ইনবক্স থেকে কনফার্মেশন লিংকে ক্লিক করুন অথবা Supabase-এ Confirm email বন্ধ থাকলে সরাসরি সাইন ইন করুন।'
          );
          setMode('signin');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('invalid login credentials')) {
        setError('ইমেইল বা পাসওয়ার্ড সঠিক নয়। নতুন ব্যবহারকারী হলে "নতুন অ্যাকাউন্ট" ট্যাব থেকে নিবন্ধন করুন।');
      } else if (msg.toLowerCase().includes('email not confirmed')) {
        setError('আপনার ইমেইল এখনও ভেরিফাই করা হয়নি। ইনবক্সে পাঠানো লিংকে ক্লিক করে আবার চেষ্টা করুন।');
      } else {
        setError(msg || 'লগইন করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    setInfo('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google সাইন ইন চালু করতে Supabase Authentication-এ Google Provider সক্রিয় করুন।'
      );
    } finally {
      setLoading(false);
    }
  };

  const displayedError = error || authError;

  return (
    <div className="min-h-screen bg-[#F6F4EE] dark:bg-[#0B1411] text-[#10211C] dark:text-[#EEF2EF] flex flex-col justify-between p-6 md:p-12">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandMark size={40} />
          <div>
            <div className="text-xl font-bold tracking-tight text-[#0B5D4B] dark:text-emerald-400">
              হিসাবনামা
            </div>
            <div className="text-xs font-medium tracking-widest text-stone-500 dark:text-stone-400">
              HISABNAMA
            </div>
          </div>
        </div>
        <span className="text-xs text-stone-500 dark:text-stone-400">Asia/Dhaka · BDT (৳)</span>
      </header>

      <main className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center my-10">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-sm font-medium text-[#0B5D4B] dark:text-emerald-400">
            ব্যক্তিগত ও পারিবারিক হিসাব ব্যবস্থাপনা
          </p>
          <h1 className="text-3xl md:text-5xl font-bold leading-tight text-balance">
            আয়-ব্যয়ের হিসাব, এক জায়গায় — নির্ভুল ও স্বতন্ত্র লেজারে।
          </h1>
          <p className="text-base text-stone-600 dark:text-stone-300 leading-relaxed max-w-xl">
            ব্যক্তিগত আয়-ব্যয়, মাসিক বাজার ও সোহাগ ভাইয়ের নিষ্পত্তি, ডিরেক্ট ফান্ড, কাস্টোডিয়াল ব্যাংক আমানত, ক্যাশ এক্সচেঞ্জ, এবং পাওনা-দেনার সম্পূর্ণ নির্ভরযোগ্য খতিয়ান।
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-xl p-4 space-y-1.5">
              <Calculator className="w-5 h-5 text-[#0B5D4B] dark:text-emerald-400" />
              <div className="text-sm font-semibold">পয়সা-ভিত্তিক নিখুঁত হিসাব</div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                PostgreSQL পূর্ণসংখ্যা হিসাব পদ্ধতি ও রিকনসিলিয়েশন সুরক্ষা
              </p>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-xl p-4 space-y-1.5">
              <BookOpen className="w-5 h-5 text-[#0B5D4B] dark:text-emerald-400" />
              <div className="text-sm font-semibold">পৃথক পারিবারিক লেজার</div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                বাজার, ডিরেক্ট ফান্ড ও কাস্টোডিয়াল ব্যালেন্স সম্পূর্ণ আলাদা
              </p>
            </div>
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-xl p-4 space-y-1.5">
              <Users className="w-5 h-5 text-[#0B5D4B] dark:text-emerald-400" />
              <div className="text-sm font-semibold">RLS রোল-ভিত্তিক নিরাপত্তা</div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Supabase Row Level Security নিয়ন্ত্রিত ডেটাবেস সুরক্ষা
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-8 space-y-5">
            <div className="flex items-center gap-3">
              <BrandMark size={48} variant="green" />
              <div>
                <h2 className="text-xl font-bold">খাতায় প্রবেশ করুন</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Supabase অ্যাকাউন্ট দিয়ে নিরাপদে সাইন ইন করুন
                </p>
              </div>
            </div>

            {!isSupabaseConfigured ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-semibold">Supabase এনভায়রনমেন্ট ভ্যারিয়েবল সংযুক্ত করা হয়নি</p>
                <p>
                  Vercel Environment Variables (অথবা .env)-এ নিচের ২টি ভ্যারিয়েবল যোগ করে পুনরায় ডিপ্লয় করুন:
                </p>
                <div className="font-mono text-[11px] bg-white/80 dark:bg-black/30 p-2 rounded border border-amber-200/70 dark:border-amber-800 space-y-1">
                  <div>VITE_SUPABASE_URL=https://your-project.supabase.co</div>
                  <div>VITE_SUPABASE_ANON_KEY=your-publishable-key</div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-[#0B1411]">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError('');
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      mode === 'signin'
                        ? 'bg-white dark:bg-[#152B24] text-[#0B5D4B] dark:text-emerald-400 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    সাইন ইন
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError('');
                    }}
                    className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-white dark:bg-[#152B24] text-[#0B5D4B] dark:text-emerald-400 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    নতুন অ্যাকাউন্ট
                  </button>
                </div>

                {displayedError && (
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    {displayedError}
                  </div>
                )}

                {info && (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                    {info}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3">
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                        আপনার নাম
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="যেমন: নাজমুল হাসান"
                        className="w-full px-3 py-2.5 rounded-xl border border-stone-200 dark:border-[#1E3A32] bg-[#F6F4EE]/50 dark:bg-[#0B1411] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]/40"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                      ইমেইল ঠিকানা
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-200 dark:border-[#1E3A32] bg-[#F6F4EE]/50 dark:bg-[#0B1411] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]/40"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                      পাসওয়ার্ড
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2.5 rounded-xl border border-stone-200 dark:border-[#1E3A32] bg-[#F6F4EE]/50 dark:bg-[#0B1411] text-sm focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]/40"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {mode === 'signin' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                    {loading
                      ? 'প্রক্রিয়া চলছে...'
                      : mode === 'signin'
                      ? 'ইমেইল দিয়ে প্রবেশ করুন'
                      : 'অ্যাকাউন্ট তৈরি করুন'}
                  </button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-stone-200 dark:border-[#1E3A32]" />
                  <span className="shrink mx-3 text-[11px] text-stone-400">অথবা</span>
                  <div className="flex-grow border-t border-stone-200 dark:border-[#1E3A32]" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-xl border border-stone-200 dark:border-[#1E3A32] hover:bg-stone-50 dark:hover:bg-[#152B24] text-sm font-medium flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
                  Google দিয়ে সাইন ইন করুন
                </button>
              </>
            )}

            <div className="pt-2 border-t border-stone-100 dark:border-[#1E3A32] text-xs text-stone-500 dark:text-stone-400 space-y-1">
              <p>সকল ডেটা Supabase PostgreSQL-এ স্থায়ীভাবে সংরক্ষিত থাকে এবং অডিট লগসহ পরিচালিত হয়।</p>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-xs text-stone-500 dark:text-stone-400 flex items-center justify-between border-t border-stone-200/70 dark:border-[#1E3A32] pt-4">
        <span>হিসাবনামা · HISABNAMA</span>
        <span>দীর্ঘমেয়াদী ব্যক্তিগত ও পারিবারিক অ্যাকাউন্টিং সিস্টেম</span>
      </footer>
    </div>
  );
}
