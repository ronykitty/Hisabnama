import React, { useMemo, useState } from 'react';
import { Compass, Plus } from 'lucide-react';
import { useHisab } from '../context/HisabContext.tsx';
import { bdtToPaisa, formatBDT, formatDateBn, getDhakaDateStr, getDhakaNowIso } from '../lib/money.ts';
import { addTripExpense, createTrip } from '../lib/ledgerService.ts';
import type { TripExpenseCategory } from '../types/accounting.ts';

const TRIP_EXPENSE_CATS: { value: TripExpenseCategory; labelBn: string }[] = [
  { value: 'Accommodation', labelBn: 'আবাসন (হোটেল/রিসোর্ট)' },
  { value: 'Food', labelBn: 'খাবার ও নাস্তা' },
  { value: 'Tickets', labelBn: 'টিকিট (ট্রেন/বাস/বিমান/লঞ্চ)' },
  { value: 'Local Transportation', labelBn: 'স্থানীয় যাতায়াত' },
  { value: 'Sightseeing', labelBn: 'দর্শনীয় স্থান ও এন্ট্রি ফি' },
  { value: 'Other', labelBn: 'অন্যান্য খরচ' },
];

export function TripsView() {
  const { firebaseUser, profile, trips, tripExpenses, accounts, useBengaliDigits, canAdd } = useHisab();

  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [country, setCountry] = useState('Bangladesh');
  const [city, setCity] = useState('');
  const [startDate, setStartDate] = useState(() => getDhakaDateStr());
  const [endDate, setEndDate] = useState(() => getDhakaDateStr());
  const [transportType, setTransportType] = useState('Train');
  const [notes, setNotes] = useState('');

  // Trip Expense Form
  const [expCat, setExpCat] = useState<TripExpenseCategory>('Tickets');
  const [expAmount, setExpAmount] = useState('');
  const [expAccountId, setExpAccountId] = useState('');
  const [expDate, setExpDate] = useState(() => getDhakaNowIso().slice(0, 16));
  const [expDesc, setExpDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const actor = firebaseUser && profile ? {
    uid: firebaseUser.uid,
    email: profile.email,
    ownerId: profile.workspaceOwnerUid,
  } : null;

  const activeTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) ?? trips[0] ?? null,
    [trips, selectedTripId]
  );

  const activeTripExpenses = useMemo(
    () =>
      activeTrip
        ? tripExpenses
            .filter((e) => e.tripId === activeTrip.id)
            .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        : [],
    [tripExpenses, activeTrip]
  );

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canAdd('trips')) return;
    setSaving(true);
    try {
      const id = await createTrip(actor, {
        name,
        destination,
        country,
        city,
        startDate,
        endDate,
        transportType,
        notes,
      });
      setSelectedTripId(id);
      setName('');
      setDestination('');
      setCity('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !activeTrip || !canAdd('trips')) return;
    setSaving(true);
    try {
      const amountPaisa = bdtToPaisa(expAmount);
      if (amountPaisa <= 0) return;
      await addTripExpense(actor, {
        tripId: activeTrip.id,
        category: expCat,
        amountPaisa,
        accountId: expAccountId || accounts[0]?.id || '',
        occurredAt: expDate.length === 16 ? `${expDate}:00+06:00` : expDate,
        description: expDesc,
      });
      setExpAmount('');
      setExpDesc('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">ভ্রমণ ও ট্রিপ ব্যবস্থাপনা (Trip Management)</h1>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          দেশে ও বিদেশে প্রতিটি ভ্রমণের আবাসন, খাবার, টিকিট ও স্থানীয় খরচের স্বয়ংক্রিয় হিসাব
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canAdd('trips') && (
          <form
            onSubmit={handleCreateTrip}
            className="lg:col-span-4 bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-3 h-fit"
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#0B5D4B] dark:text-emerald-400" />
              নতুন ট্রিপ তৈরি করুন
            </h2>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ট্রিপের নাম (যেমন: সিলেট ও জাফলং ভ্রমণ)"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
            <input
              type="text"
              required
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="গন্তব্য"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="দেশ"
                className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="শহর / জেলা"
                className="px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-stone-500">শুরুর তারিখ</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
              </div>
              <div>
                <label className="text-xs text-stone-500">শেষের তারিখ</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                />
              </div>
            </div>
            <select
              value={transportType}
              onChange={(e) => setTransportType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            >
              <option value="Train">ট্রেন (Train)</option>
              <option value="Bus">বাস (Bus)</option>
              <option value="Launch">লঞ্চ / নৌপথ (Launch)</option>
              <option value="Airplane">বিমান (Airplane)</option>
              <option value="Local Transport">স্থানীয় পরিবহন</option>
              <option value="Mixed">মিশ্র পরিবহন</option>
            </select>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="নোট (ঐচ্ছিক)"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-[#0B5D4B] hover:bg-[#094A3B] text-white text-sm font-semibold"
            >
              ট্রিপ সংরক্ষণ করুন
            </button>
          </form>
        )}

        <div className={`${canAdd('trips') ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
          {trips.length === 0 ? (
            <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-10 text-center text-sm text-stone-400">
              এখনো কোনো ভ্রমণ বা ট্রিপ যোগ করা হয়নি।
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {trips.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTripId(t.id)}
                    className={`text-left p-4 rounded-2xl border transition-colors ${
                      activeTrip?.id === t.id
                        ? 'bg-[#0B5D4B] text-white border-[#0B5D4B]'
                        : 'bg-white dark:bg-[#10211C] border-stone-200 dark:border-[#1E3A32]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm truncate">{t.name}</span>
                      <span className="font-numeric font-bold text-sm shrink-0">
                        {formatBDT(t.totalExpensePaisa, useBengaliDigits)}
                      </span>
                    </div>
                    <div
                      className={`text-xs mt-1 ${
                        activeTrip?.id === t.id ? 'text-emerald-100' : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {t.city}, {t.country} · {formatDateBn(t.startDate)} – {formatDateBn(t.endDate)} · {t.transportType}
                    </div>
                  </button>
                ))}
              </div>

              {activeTrip && (
                <div className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-[#1E3A32] pb-3">
                    <div>
                      <h3 className="text-lg font-bold">{activeTrip.name}</h3>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {activeTrip.destination} · {activeTrip.city}, {activeTrip.country}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-stone-500">মোট ট্রিপ ব্যয়</div>
                      <div className="text-xl font-bold font-numeric text-[#0B5D4B] dark:text-emerald-400">
                        {formatBDT(activeTrip.totalExpensePaisa, useBengaliDigits)}
                      </div>
                    </div>
                  </div>

                  {canAdd('trips') && (
                    <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                      <div>
                        <label className="block text-xs mb-1">খরচের খাত</label>
                        <select
                          value={expCat}
                          onChange={(e) => setExpCat(e.target.value as TripExpenseCategory)}
                          className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                        >
                          {TRIP_EXPENSE_CATS.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.labelBn}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs mb-1">টাকা (৳)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={expAmount}
                          onChange={(e) => setExpAmount(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs font-numeric"
                        />
                      </div>
                      <div>
                        <label className="block text-xs mb-1">অ্যাকাউন্ট</label>
                        <select
                          value={expAccountId || accounts[0]?.id || ''}
                          onChange={(e) => setExpAccountId(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                        >
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs mb-1">বিবরণ ও তারিখ</label>
                        <input
                          type="text"
                          value={expDesc}
                          onChange={(e) => setExpDesc(e.target.value)}
                          placeholder="বিস্তারিত"
                          className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="py-2 px-3 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> যোগ করুন
                      </button>
                    </form>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-stone-200 dark:border-[#1E3A32] text-xs text-stone-500">
                          <th className="py-2">তারিখ</th>
                          <th className="py-2">খাত</th>
                          <th className="py-2">বিবরণ</th>
                          <th className="py-2 text-right">পরিমাণ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-[#182E27]">
                        {activeTripExpenses.map((ex) => (
                          <tr key={ex.id}>
                            <td className="py-2.5 text-xs text-stone-500">{formatDateBn(ex.occurredAt)}</td>
                            <td className="py-2.5 text-xs font-semibold">{ex.category}</td>
                            <td className="py-2.5 text-xs text-stone-600 dark:text-stone-300">{ex.description}</td>
                            <td className="py-2.5 text-right font-numeric font-semibold">
                              {formatBDT(ex.amountPaisa, useBengaliDigits)}
                            </td>
                          </tr>
                        ))}
                        {activeTripExpenses.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-xs text-stone-400">
                              এই ট্রিপে এখনো কোনো খরচ যোগ করা হয়নি
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
