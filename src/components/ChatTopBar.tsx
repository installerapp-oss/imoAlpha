import type { Language, UserProfile } from '../../shared/types';
import { formatBadgeCount } from '../lib/chatListHelpers';
import { Avatar } from './Avatar';

export type TopBarTab = 'chats' | 'calls' | 'contacts';

interface ChatTopBarProps {
  me: UserProfile;
  activeTab: TopBarTab;
  unreadTotal: number;
  contactsCount: number;
  language: Language;
  showCallsTab?: boolean;
  onSelectTab: (tab: TopBarTab) => void;
  onOpenProfile: () => void;
}

export function ChatTopBar({
  me,
  activeTab,
  unreadTotal,
  contactsCount,
  language,
  showCallsTab = true,
  onSelectTab,
  onOpenProfile,
}: ChatTopBarProps) {
  const unreadLabel = formatBadgeCount(unreadTotal, 99);
  const contactsBadge = formatBadgeCount(contactsCount, 99);

  return (
    <header className="shrink-0 bg-white border-b border-slate-200 pt-safe select-none">
      <div className="h-[56px] flex items-stretch">
      {/* Leftmost User Profile Avatar */}
      <div className="w-[62px] shrink-0 flex items-center justify-center pl-1">
        <button
          type="button"
          onClick={onOpenProfile}
          className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E96FC]"
          aria-label={language === 'bn' ? 'প্রোফাইল ও সেটিংস' : 'Profile & Settings'}
          title={me.displayName}
        >
          <Avatar
            name={me.displayName}
            color={me.avatarColor}
            imageUrl={me.avatarUrl}
            size="sm"
            className="w-[34px] h-[34px] [&>div]:w-[34px] [&>div]:h-[34px] [&>div]:text-xs"
          />
        </button>
      </div>

      {/* 3 Evenly Spaced imo-style Navigation Icon Tabs */}
      <nav
        aria-label={language === 'bn' ? 'মূল নেভিগেশন' : 'Primary Navigation'}
        className={`flex-1 grid ${showCallsTab ? 'grid-cols-3' : 'grid-cols-2'} items-stretch min-w-0`}
      >
        {/* Chats Tab */}
        <button
          type="button"
          onClick={() => onSelectTab('chats')}
          aria-label={language === 'bn' ? 'চ্যাট' : 'Chats'}
          aria-current={activeTab === 'chats' ? 'page' : undefined}
          className={`relative flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-sky-50/60 ${
            activeTab === 'chats' ? 'text-[#1E96FC]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="relative inline-flex items-center justify-center">
            {/* Solid imo-style speech bubble */}
            <svg
              viewBox="0 0 28 28"
              className="w-[27px] h-[27px]"
              fill={activeTab === 'chats' ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth={activeTab === 'chats' ? 0 : 2.1}
              aria-hidden="true"
            >
              <path
                d="M14 4C8.48 4 4 7.98 4 12.9c0 2.38 1.05 4.54 2.77 6.13-.26 1.62-1.08 3.16-1.92 4.13a.45.45 0 0 0 .35.75c2.22-.03 4.35-.86 5.95-2.06.92.22 1.88.34 2.85.34 5.52 0 10-3.98 10-8.9S19.52 4 14 4Z"
                strokeLinejoin="round"
              />
            </svg>
            {unreadLabel && (
              <span
                data-testid="topbar-unread-badge"
                className="absolute -top-2 -right-3.5 min-w-[20px] h-[19px] px-1.5 rounded-full bg-[#3FD24D] text-[#052E16] border-[1.5px] border-white text-[10.5px] font-bold leading-none tabular-nums inline-flex items-center justify-center"
              >
                {unreadLabel}
              </span>
            )}
          </span>
          {activeTab === 'chats' && (
            <span
              className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#1E96FC] rounded-t-full"
              aria-hidden="true"
            />
          )}
        </button>

        {/* Planet / Calls & Rooms Tab */}
        {showCallsTab && (
          <button
            type="button"
            onClick={() => onSelectTab('calls')}
            aria-label={language === 'bn' ? 'কল ও রুম' : 'Calls & Rooms'}
            aria-current={activeTab === 'calls' ? 'page' : undefined}
            className={`relative flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-sky-50/60 ${
              activeTab === 'calls' ? 'text-[#1E96FC]' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {/* imo-inspired Planet / Voice-Room broadcast icon */}
            <svg
              viewBox="0 0 32 28"
              className="w-[29px] h-[26px]"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M5 12.8C5 8.5 8.4 6 13 6c3.7 0 6.5 2 6.9 5.5.4 3.4-1.8 6.8-6.4 8.2-1.8.55-3.4.95-4.7 1.35-.75.23-1.45-.45-1.2-1.2l.45-1.4C6.1 17.3 5 15.2 5 12.8Zm6.3-.2a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 0 0-3.4 0Z" />
              <path
                d="M22.2 9.4a1 1 0 0 1 1.4.05c1.1 1.25 1.7 2.82 1.7 4.55 0 1.74-.6 3.31-1.7 4.56a1 1 0 0 1-1.5-1.32c.78-.88 1.2-2.01 1.2-3.24 0-1.22-.42-2.35-1.2-3.23a1 1 0 0 1 .1-1.37Z"
              />
              <path
                d="M25.4 6.6a1 1 0 0 1 1.41.07A10.7 10.7 0 0 1 29.6 14a10.7 10.7 0 0 1-2.79 7.33 1 1 0 0 1-1.48-1.34A8.7 8.7 0 0 0 27.6 14a8.7 8.7 0 0 0-2.27-5.99 1 1 0 0 1 .07-1.41Z"
              />
            </svg>
            {activeTab === 'calls' && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#1E96FC] rounded-t-full"
                aria-hidden="true"
              />
            )}
          </button>
        )}

        {/* Contacts Tab */}
        <button
          type="button"
          onClick={() => onSelectTab('contacts')}
          aria-label={language === 'bn' ? 'কন্টাক্ট' : 'Contacts'}
          aria-current={activeTab === 'contacts' ? 'page' : undefined}
          className={`relative flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-sky-50/60 ${
            activeTab === 'contacts' ? 'text-[#1E96FC]' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="relative inline-flex items-center justify-center">
            {/* Solid person + horizontal lines contacts icon */}
            <svg viewBox="0 0 28 28" className="w-[26px] h-[26px]" fill="currentColor" aria-hidden="true">
              <circle cx="11" cy="9.5" r="4" />
              <path d="M4.2 21.5c0-3.5 3.1-5.8 6.8-5.8s6.8 2.3 6.8 5.8v.5a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1v-.5Z" />
              <rect x="18.5" y="9" width="5.5" height="2" rx="1" />
              <rect x="18.5" y="13" width="5.5" height="2" rx="1" />
              <rect x="18.5" y="17" width="4.2" height="2" rx="1" />
            </svg>
            {contactsBadge && (
              <span className="absolute -top-2 -right-3 min-w-[19px] h-[19px] px-1 rounded-full bg-[#3FD24D] text-[#052E16] border-[1.5px] border-white text-[10.5px] font-bold leading-none tabular-nums inline-flex items-center justify-center">
                {contactsBadge}
              </span>
            )}
          </span>
          {activeTab === 'contacts' && (
            <span
              className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#1E96FC] rounded-t-full"
              aria-hidden="true"
            />
          )}
        </button>
      </nav>
      </div>
    </header>
  );
}
