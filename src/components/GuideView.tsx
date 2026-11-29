import {
  ArrowLeftRight,
  ArrowRight,
  BookMarked,
  BookOpen,
  Compass,
  FileBarChart2,
  HandCoins,
  Landmark,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';

export type GuideTargetNav =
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

interface GuideSection {
  step: string;
  title: string;
  whenToUse: string;
  howToUse: string[];
  note: string;
  targetNav: GuideTargetNav;
  targetLabel: string;
  icon: typeof BookOpen;
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    step: '০১',
    title: 'শুরুতে অ্যাকাউন্ট ও প্রারম্ভিক ব্যালেন্স সেটআপ',
    whenToUse: 'অ্যাপ ব্যবহার শুরুর প্রথম দিন অথবা নতুন ব্যাংক/বিকাশ/নগদ অ্যাকাউন্ট খোলার সময়।',
    howToUse: [
      'ব্যাংক ও অ্যাকাউন্ট মেনুতে গিয়ে আপনার হাতে নগদ, বিকাশ, নগদ, রকেট এবং ব্যাংক/বাংলা QR অ্যাকাউন্টে বর্তমানে ঠিক কত টাকা আছে তা প্রারম্ভিক ব্যালেন্স হিসেবে সেট করুন।',
      'আসল হিসাব শুরুর আগে যদি ডেমো ডেটা মুছে ফেলতে চান, তবে "সেটিংস ও অনুমতি" থেকে "ডেমো / সকল হিসাব ক্লিয়ার করুন" চাপুন — এতে লেনদেন মুছে ব্যালেন্স ৳০ হবে কিন্তু ক্যাটাগরি ও বাজারের তালিকা ঠিক থাকবে।',
      'দুই অ্যাকাউন্টের মধ্যে টাকা সরালে (যেমন ব্যাংক থেকে ক্যাশ তোলা বা বিকাশে রিচার্জ) "অভ্যন্তরীণ ট্রান্সফার" ব্যবহার করুন — এটি আপনার আয় বা ব্যয় বাড়াবে না।',
    ],
    note: 'আপনার নিজস্ব টাকা + সোহাগ ভাইয়ের আমানত মিলিয়ে অ্যাকাউন্টের আসল স্থিতি দেখানো হয়, আর ড্যাশবোর্ডে সোহাগ ভাইয়ের অংশ বাদ দিয়ে আপনার নিট সম্পদ আলাদা দেখানো হয়।',
    targetNav: 'accounts',
    targetLabel: 'ব্যাংক ও অ্যাকাউন্ট খুলুন',
    icon: Landmark,
  },
  {
    step: '০২',
    title: 'ব্যক্তিগত আয়-ব্যয় ও মেডিক্যাল সংক্রান্ত খরচ',
    whenToUse: 'নিজের ফ্রিল্যান্সিং/বেতন/ব্যবসায়িক আয় এবং নিজের ব্যক্তিগত খরচ (ভাড়া, যাতায়াত, বই, খাবার, মেডিক্যাল ইত্যাদি) লিখতে।',
    howToUse: [
      'ব্যক্তিগত আয়-ব্যয় ট্যাবে গিয়ে "আয়" বা "ব্যয়" বেছে নিন।',
      'মেডিক্যাল বা ডাক্তার/ওষুধ/টেস্ট সংক্রান্ত ব্যক্তিগত খরচের জন্য "মেডিক্যাল সংক্রান্ত খরচ" খাত ও সাব-খাত নির্বাচন করুন।',
      'যদি খরচটি ভ্রমণকেন্দ্রিক হয়, তবে "ভ্রমণ ও ট্রিপ" মেনুতে নির্দিষ্ট ট্রিপের অধীনে এন্ট্রি দিন — তা স্বয়ংক্রিয়ভাবে ব্যক্তিগত খরচেও সমন্বয় হবে।',
    ],
    note: 'ভুল এন্ট্রি হয়ে গেলে ডিলিট আইকনে ক্লিক করে কনফার্মেশন পপ-আপ থেকে বাতিল করতে পারবেন, অথবা রিভার্সাল করতে পারবেন।',
    targetNav: 'personal',
    targetLabel: 'ব্যক্তিগত আয়-ব্যয় দেখুন',
    icon: BookOpen,
  },
  {
    step: '০৩',
    title: 'দৈনন্দিন বাজার, ফল, মেডিক্যাল, কাস্টম পণ্য ও মাসিক বিল',
    whenToUse: 'পরিবারের প্রতিদিনের কাঁচাবাজার, ফল কেনা, বাজার-খাতের মেডিক্যাল খরচ এবং মাসিক ইউটিলিটি বিল লিখতে।',
    howToUse: [
      '"মাসিক বাজার ও বিল → + বাজার এন্ট্রি" ট্যাবে তারিখ-সময় ও বাজারের নাম দিন। একসাথে একাধিক পণ্যে টিক দিয়ে নিচে পরিমাণ ও দর বসান।',
      'তালিকার বাইরের নতুন কিছু কিনলে "কাস্টম পণ্য (অটো-সেভ)" বা "+ কাস্টম সারি (অটো-সেভ)" ব্যবহার করুন — একবার এন্ট্রি দিলেই পণ্যটি ক্যাটালগে চিরস্থায়ীভাবে সেভ হয়ে থাকবে।',
      'কাঁচাবাজারের সব খরচ মাস শেষে স্বয়ংক্রিয়ভাবে একত্রে যোগ হবে; আর ফল কেনার খরচ, মেডিক্যাল সংক্রান্ত খরচ এবং ৬টি মাসিক বিল (গ্যাস, বিদ্যুৎ, ইন্টারনেট, রাহিমের বিল, কাজের মহিলার বিল, দুধ বিল) আলাদা গ্রুপে দেখাবে।',
      'একই বাজারে আংশিক ক্যাশ ও আংশিক বিকাশ/নগদ/বাংলা QR দিলে "ভাগ করে পেমেন্ট" বেছে নিন।',
    ],
    note: 'এই মডিউলের প্রতিটি খরচ সোহাগ ভাইয়ের মাসিক প্রদেয় ও নিষ্পত্তি হিসাবে যুক্ত হয়।',
    targetNav: 'grocery',
    targetLabel: 'মাসিক বাজার ও বিলে যান',
    icon: ShoppingBasket,
  },
  {
    step: '০৪',
    title: 'সোহাগ ভাইয়ের ফান্ড ও কাস্টোডিয়াল ব্যালেন্স (আমানত)',
    whenToUse: 'সোহাগ ভাই যখন কোনো নির্দিষ্ট কাজের (যেমন: ফাইয়াজের খরচ, সামিহার স্কুল) জন্য টাকা দেন, অথবা আপনার ব্যাংক অ্যাকাউন্টে নিজের টাকা আমানত রাখেন।',
    howToUse: [
      'নির্দিষ্ট কাজের খরচের জন্য "ডিরেক্ট ফান্ড" ট্যাবে প্রাপ্ত টাকা ও প্রতিটি খরচ লিখুন; কাজ শেষে উদ্বৃত্ত থাকলে "আয়ে যুক্ত" বা "ফেরত সম্পন্ন" করুন।',
      'সোহাগ ভাইয়ের যে টাকা আপনার ব্যাংক/ক্যাশ অ্যাকাউন্টে গচ্ছিত থাকে, তা "কাস্টোডিয়াল ব্যালেন্স" ট্যাবে জমা, উত্তোলন বা তাঁর পক্ষে পেমেন্ট হিসেবে লিখুন।',
    ],
    note: 'কাস্টোডিয়াল ব্যালেন্স আপনার ব্যাংক স্থিতিতে যোগ হলেও আপনার ব্যক্তিগত আয় হিসেবে গণ্য হয় না — ফলে আপনার আসল হিসাব কখনো গরমিল হবে না।',
    targetNav: 'sohag',
    targetLabel: 'সোহাগ ভাই ফান্ড খুলুন',
    icon: Wallet,
  },
  {
    step: '০৫',
    title: 'বিশেষ পারিবারিক খরচ ও ভ্রমণ ব্যবস্থাপনা',
    whenToUse: 'বড় পারিবারিক ইভেন্ট (কুরবানি, ঈদ, বাবার সফর, জরুরি মেডিক্যাল) অথবা দেশ-বিদেশ ভ্রমণের আলাদা বাজেট ও ব্যয় ট্র্যাক করতে।',
    howToUse: [
      '"বিশেষ পারিবারিক খরচ" সেকশনে মেডিক্যাল ও চিকিৎসা সংক্রান্ত খরচ, কুরবানি বা ঈদ-কেন্দ্রিক খরচ তারিখ ও অ্যাকাউন্টসহ সংরক্ষণ করুন।',
      '"ভ্রমণ ও ট্রিপ" সেকশনে নতুন ট্রিপ খুলে যাতায়াত, হোটেল ও খাওয়ার খরচ আলাদাভাবে যোগ করুন।',
    ],
    note: 'বিশেষ পারিবারিক খরচ ও ভ্রমণ হিসাব আপনার সার্বিক আর্থিক বিশ্লেষণে আলাদাভাবে চিহ্নিত থাকে।',
    targetNav: 'special',
    targetLabel: 'বিশেষ পারিবারিক খরচে যান',
    icon: Sparkles,
  },
  {
    step: '০৬',
    title: 'ক্যাশ এক্সচেঞ্জ ও পাওনা-দেনা-ঋণ',
    whenToUse: 'ভাবি বা সাকিনার সাথে বিকাশ/নগদ বনাম ক্যাশ বিনিময় করলে, অথবা কাউকে ধার দিলে/নিলে।',
    howToUse: [
      '"ক্যাশ এক্সচেঞ্জ" মেনুতে যে অ্যাকাউন্টে টাকা ঢুকছে এবং যে অ্যাকাউন্ট থেকে টাকা যাচ্ছে তা নির্বাচন করে এন্ট্রি দিন — উভয় ব্যালেন্স সাথে সাথে ঠিক হবে।',
      '"পাওনা, দেনা ও ঋণ" মেনুতে কার কাছে কত পাওনা বা দেনা তা লিখে রাখুন এবং কিস্তি বা পরিশোধ এন্ট্রি দিন।',
    ],
    note: 'প্রতিটি লেনদেনের তারিখ ও সময় (ঢাকা টাইমজোন অনুযায়ী) অডিট লগসহ সংরক্ষিত থাকে।',
    targetNav: 'exchange',
    targetLabel: 'ক্যাশ এক্সচেঞ্জ খুলুন',
    icon: ArrowLeftRight,
  },
  {
    step: '০৭',
    title: 'দৈনিক ও মাসিক প্রিন্ট, PDF, ব্যাকআপ এবং অনুমতি (RBAC)',
    whenToUse: 'প্রতিদিনের বাজারের হিসাব বা মাস শেষের স্টেটমেন্ট প্রিন্ট/PDF করতে, সোহাগ ভাইকে ভিউ এক্সেস দিতে বা ব্যাকআপ নিতে।',
    howToUse: [
      '"রিপোর্ট ও এক্সপোর্ট" সেকশনের নিচে প্রিন্টেবল স্টেটমেন্টে ৩টি মোড রয়েছে: (১) দৈনিক বাজার (নির্দিষ্ট দিন), (২) মাসের দিন-ভিত্তিক বিস্তারিত, এবং (৩) মাসিক সারসংক্ষেপ ও বিল।',
      'প্রিন্ট বা "লোগোসহ PDF" বাটনে চাপলেই হিসাবনামা লোগো ও বাংলা ফন্টসহ নিখুঁত A4 PDF তৈরি হবে।',
      '"সেটিংস ও অনুমতি" ট্যাব থেকে সোহাগ ভাই বা পরিবারের সদস্যের ইমেইল দিয়ে সীমিত ভিউ-অনলি অ্যাক্সেস দিতে এবং JSON ব্যাকআপ ডাউনলোড করতে পারবেন।',
    ],
    note: 'দ্রুত যেকোনো আয়, ব্যয় বা বাজার এন্ট্রি দিতে উপরের ডানদিকের "+ দ্রুত এন্ট্রি" বাটন ব্যবহার করুন।',
    targetNav: 'reports',
    targetLabel: 'রিপোর্ট ও প্রিন্টে যান',
    icon: FileBarChart2,
  },
];

export function GuideView({ onNavigate }: { onNavigate: (nav: GuideTargetNav) => void }) {
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <BrandMark size={44} />
          <div>
            <div className="flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
              <span className="text-xs font-bold tracking-wider text-[#0B5D4B] dark:text-emerald-400 uppercase">
                HISABNAMA README
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
              হিসাবনামা ব্যবহার নির্দেশিকা (ReadMe)
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
              কোন হিসাব কোথায় এন্ট্রি করবেন, কীভাবে দৈনিক ও মাসিক রিপোর্ট প্রিন্ট করবেন এবং ব্যালেন্স ঠিক রাখবেন — তার সহজ গাইড
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          ড্যাশবোর্ডে ফিরুন <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Cheat-Sheet Matrix */}
      <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold">এক নজরে: কোন লেনদেন কোথায় লিখবেন?</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
            <div className="font-bold text-[#0B5D4B] dark:text-emerald-400">প্রতিদিনের বাজার ও মাসিক বিল</div>
            <div className="text-stone-600 dark:text-stone-300 mt-1">
              মাসিক বাজার ও বিল → কাঁচাবাজার, ফল, মেডিক্যাল ও গ্যাস/বিদ্যুৎ/ইন্টারনেট/রাহিম/কাজের মহিলা/দুধ বিল
            </div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
            <div className="font-bold text-[#0B5D4B] dark:text-emerald-400">নিজের আয় ও ব্যক্তিগত খরচ</div>
            <div className="text-stone-600 dark:text-stone-300 mt-1">
              ব্যক্তিগত আয়-ব্যয় → ফ্রিল্যান্সিং/বেতন, বাসা ভাড়া, বই, ব্যক্তিগত মেডিক্যাল ও যাতায়াত
            </div>
          </div>
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32]">
            <div className="font-bold text-[#0B5D4B] dark:text-emerald-400">সোহাগ ভাইয়ের টাকা বা আমানত</div>
            <div className="text-stone-600 dark:text-stone-300 mt-1">
              সোহাগ ভাই ফান্ড → ডিরেক্ট ফান্ড (ফাইয়াজ/সামিহা) ও কাস্টোডিয়াল ব্যালেন্স (ব্যাংকে গচ্ছিত টাকা)
            </div>
          </div>
        </div>
      </div>

      {/* Step-by-step Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {GUIDE_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          return (
            <div
              key={sec.step}
              className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#0B5D4B]/10 dark:bg-emerald-950/60 text-[#0B5D4B] dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-[11px] font-bold text-[#0B5D4B] dark:text-emerald-400">
                        অধ্যায় {sec.step}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold leading-snug">{sec.title}</h3>
                    </div>
                  </div>
                </div>

                <div className="text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-semibold text-stone-700 dark:text-stone-200">কখন ব্যবহার করবেন:</span>{' '}
                  {sec.whenToUse}
                </div>

                <ul className="space-y-1.5 text-xs text-stone-700 dark:text-stone-300 list-disc pl-4 leading-relaxed">
                  {sec.howToUse.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>

                <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/70 dark:border-[#1E3A32] text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                  <span className="font-bold text-[#0B5D4B] dark:text-emerald-400">মনে রাখুন:</span> {sec.note}
                </div>
              </div>

              <div className="pt-2 border-t border-stone-100 dark:border-[#1E3A32] flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate(sec.targetNav)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400 hover:underline"
                >
                  {sec.targetLabel} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Access Footer */}
      <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-stone-500 dark:text-stone-400">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[#0B5D4B] dark:text-emerald-400" />
            ভ্রমণ ও ট্রিপ আলাদা ট্র্যাকিং
          </span>
          <span className="inline-flex items-center gap-1.5">
            <HandCoins className="w-3.5 h-3.5 text-[#0B5D4B] dark:text-emerald-400" />
            পাওনা-দেনা ও কিস্তি হিসাব
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0B5D4B] dark:text-emerald-400" />
            রোল-ভিত্তিক ডেটা নিরাপত্তা
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className="text-xs font-semibold text-[#0B5D4B] dark:text-emerald-400 hover:underline"
        >
          সেটিংস ও ডেমো ক্লিয়ার অপশন →
        </button>
      </div>
    </div>
  );
}
