import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  details?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  requireReason?: boolean;
  reasonPlaceholder?: string;
  busy?: boolean;
  onConfirm: (reason?: string) => Promise<void> | void;
  onClose: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  description,
  details,
  confirmLabel = 'হ্যাঁ, মুছে ফেলুন',
  cancelLabel = 'বাতিল করুন',
  tone = 'danger',
  requireReason = false,
  reasonPlaceholder = 'বাতিলের কারণ লিখুন (ঐচ্ছিক)',
  busy = false,
  onConfirm,
  onClose,
}: ConfirmActionModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (requireReason && !reason.trim()) {
      setError('অনুগ্রহ করে সংক্ষিপ্ত কারণ লিখুন।');
      return;
    }
    try {
      await onConfirm(reason.trim() || undefined);
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সম্পন্ন করতে সমস্যা হয়েছে।');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleConfirm}
        className="bg-white dark:bg-[#10211C] border border-stone-200 dark:border-[#1E3A32] rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                tone === 'danger'
                  ? 'bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400'
                  : 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-[#F2A93B]'
              }`}
            >
              {tone === 'danger' ? (
                <Trash2 className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-[#10211C] dark:text-[#EEF2EF]">{title}</h3>
              <p className="text-xs text-stone-600 dark:text-stone-300 mt-1 leading-relaxed">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100 dark:hover:bg-[#182E27]"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {details && (
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200/80 dark:border-[#1E3A32] text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
            {details}
          </div>
        )}

        {requireReason && (
          <div>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-[#1E3A32] bg-stone-50 dark:bg-[#0B1411] text-sm"
            />
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-xl border border-stone-200 dark:border-[#1E3A32] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-[#172D26]"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={busy}
            className={`px-4 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-50 ${
              tone === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {busy ? 'সম্পন্ন হচ্ছে...' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
