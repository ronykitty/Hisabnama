import { useState } from 'react';
import { ShieldCheck, BookOpen, Calculator, Users } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { BrandMark } from './BrandMark.tsx';

export function LoginScreen() {
  const { signInWithGoogle } = useHisab();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লগইন করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  };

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
                পূর্ণসংখ্যা হিসাব পদ্ধতি ও রিকনসিলিয়েশন সুরক্ষা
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
              <div className="text-sm font-semibold">রোল-ভিত্তিক নিরাপত্তা</div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                সুপার অ্যাডমিন নিয়ন্ত্রিত ডেটাবেস-স্তরের অনুমতি
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-8 space-y-6">
            <div className="flex items-center gap-3">
              <BrandMark size={48} variant="green" />
              <div>
                <h2 className="text-xl font-bold">খাতায় প্রবেশ করুন</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  আপনার যাচাইকৃত Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <button
              onClick={handleLogin}
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white font-semibold text-sm flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <ShieldCheck className="w-5 h-5" />
              {loading ? 'প্রবেশ করা হচ্ছে...' : 'Google দিয়ে সাইন ইন করুন'}
            </button>

            <div className="pt-2 border-t border-stone-100 dark:border-[#1E3A32] text-xs text-stone-500 dark:text-stone-400 space-y-1">
              <p>সকল ডেটা স্থায়ীভাবে সংরক্ষিত থাকে এবং অডিট লগসহ পরিচালিত হয়।</p>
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
