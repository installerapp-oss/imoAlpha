import { Link2, Phone, QrCode, UserPlus, X } from 'lucide-react';
import type { Language } from '../../shared/types';

interface QuickActionsSheetProps {
  language: Language;
  onNewCall: () => void;
  onCreateRoom: () => void;
  onAddContact: () => void;
  onOpenQr: () => void;
  onClose: () => void;
}

export function QuickActionsSheet({
  language,
  onNewCall,
  onCreateRoom,
  onAddContact,
  onOpenQr,
  onClose,
}: QuickActionsSheetProps) {
  const items = [
    {
      label: language === 'bn' ? 'নম্বর দিয়ে কল' : 'Call by number',
      desc: language === 'bn' ? 'সরাসরি অডিও বা ভিডিও কল' : 'Direct audio or video call',
      icon: Phone,
      tint: 'bg-sky-50 text-[#1E96FC]',
      onClick: onNewCall,
    },
    {
      label: language === 'bn' ? 'কল রুম লিংক' : 'Instant call room link',
      desc: language === 'bn' ? 'লিংক শেয়ার করে কথা বলুন' : 'Share a link for instant video chat',
      icon: Link2,
      tint: 'bg-emerald-50 text-emerald-600',
      onClick: onCreateRoom,
    },
    {
      label: language === 'bn' ? 'কন্টাক্ট যোগ করুন' : 'Add contact',
      desc: language === 'bn' ? 'ফোন নম্বর দিয়ে বন্ধু খুঁজুন' : 'Save someone by phone number',
      icon: UserPlus,
      tint: 'bg-indigo-50 text-indigo-600',
      onClick: onAddContact,
    },
    {
      label: language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code',
      desc: language === 'bn' ? 'স্ক্যান করে দ্রুত যুক্ত হন' : 'Scan to share or connect quickly',
      icon: QrCode,
      tint: 'bg-amber-50 text-amber-600',
      onClick: onOpenQr,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-2.5 sm:hidden" />
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            {language === 'bn' ? 'নতুন অ্যাকশন' : 'New action'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
            className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="divide-y divide-slate-100 pb-safe">
          {items.map(({ label, desc, icon: Icon, tint, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                onClose();
                onClick();
              }}
              className="w-full px-5 py-3.5 flex items-center gap-3.5 hover:bg-slate-50 transition-colors text-left cursor-pointer"
            >
              <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tint}`}>
                <Icon className="w-5 h-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-slate-900 truncate">
                  {label}
                </span>
                <span className="block text-xs text-slate-500 truncate">{desc}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
