import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Ban,
  ChevronRight,
  Image as ImageIcon,
  MessageSquareWarning,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  Pin,
  PinOff,
  Trash2,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ConversationSummary, Language, UserProfile } from '../../shared/types';
import {
  describeCallEvent,
  formatBadgeCount,
  formatCompactChatDate,
} from '../lib/chatListHelpers';
import { Avatar } from './Avatar';

interface ChatListRowProps {
  conversation: ConversationSummary;
  selected: boolean;
  isTyping: boolean;
  language: Language;
  yesterdayLabel: string;
  onOpenChat: (peer: UserProfile) => void;
  onQuickCall: (peer: UserProfile) => void;
  onTogglePin?: (conversation: ConversationSummary) => void;
  onToggleArchive?: (conversation: ConversationSummary) => void;
  onDeleteForMe?: (conversation: ConversationSummary) => void;
  onDeleteForEveryone?: (conversation: ConversationSummary) => void;
}

export function ChatListRow({
  conversation,
  selected,
  isTyping,
  language,
  yesterdayLabel,
  onOpenChat,
  onQuickCall,
  onTogglePin,
  onToggleArchive,
  onDeleteForMe,
  onDeleteForEveryone,
}: ChatListRowProps) {
  const { peer, lastMessage, unreadCount, pinned, archived } = conversation;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const locale = language === 'bn' ? 'bn-BD' : 'en-US';
  const timeText = formatCompactChatDate(lastMessage.createdAt, yesterdayLabel, Date.now(), locale);
  const badgeText = formatBadgeCount(unreadCount, 99);
  const hasActions = Boolean(onTogglePin || onToggleArchive || onDeleteForMe || onDeleteForEveryone);

  const callMeta =
    lastMessage.kind === 'call_event'
      ? describeCallEvent(
          lastMessage.callType,
          lastMessage.callOutcome,
          lastMessage.mediaDuration,
          language === 'bn'
            ? {
                audioCall: 'অডিও কল',
                videoCall: 'ভিডিও কল',
                missedAudio: 'মিসড অডিও কল',
                missedVideo: 'মিসড ভিডিও কল',
                declinedAudio: 'ব্লকড / বাতিল অডিও কল',
                declinedVideo: 'ব্লকড / বাতিল ভিডিও কল',
                busyAudio: 'ব্যস্ত অডিও কল',
                busyVideo: 'ব্যস্ত ভিডিও কল',
              }
            : {
                audioCall: 'Audio Call',
                videoCall: 'Video Call',
                missedAudio: 'Missed Audio Call',
                missedVideo: 'Missed Video Call',
                declinedAudio: 'Blocked Audio Call',
                declinedVideo: 'Blocked Video Call',
                busyAudio: 'Busy Audio Call',
                busyVideo: 'Busy Video Call',
              }
        )
      : null;

  return (
    <div
      className={`group relative flex items-center gap-2 pl-3.5 pr-1.5 py-2.5 min-h-[72px] transition-colors ${
        selected ? 'bg-sky-50/90' : 'bg-white hover:bg-slate-50'
      }`}
    >
      {/* Inset hairline divider aligned to text start */}
      <span
        className="pointer-events-none absolute bottom-0 left-[78px] right-0 h-px bg-slate-100"
        aria-hidden="true"
      />

      {/* Main row open-chat trigger */}
      <button
        type="button"
        onClick={() => onOpenChat(peer)}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E96FC] rounded-xl"
      >
        <Avatar
          name={peer.displayName}
          color={peer.avatarColor}
          imageUrl={peer.avatarUrl}
          size="md"
          online={peer.online}
          className="w-[52px] h-[52px] [&>div]:w-[52px] [&>div]:h-[52px] [&>div]:text-[17px]"
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-[15.5px] font-semibold text-slate-900 truncate leading-snug">
              {peer.displayName}
            </p>
            {pinned && (
              <Pin
                className="w-3.5 h-3.5 text-[#1E96FC] shrink-0 rotate-45"
                aria-label={language === 'bn' ? 'পিন করা চ্যাট' : 'Pinned chat'}
              />
            )}
          </div>

          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-snug truncate">
            {isTyping ? (
              <span className="text-[#1E96FC] font-medium">
                {language === 'bn' ? 'টাইপ করছেন...' : 'typing...'}
              </span>
            ) : lastMessage.deletedForEveryone ? (
              <>
                <Ban className="w-[13px] h-[13px] text-slate-400 shrink-0" />
                <span className="text-slate-400 italic truncate">
                  {language === 'bn' ? 'মেসেজটি ডিলিট করা হয়েছে' : 'This message was deleted'}
                </span>
              </>
            ) : callMeta ? (
              <>
                {callMeta.iconKind === 'audio_missed' && (
                  <PhoneMissed className="w-[15px] h-[15px] text-[#E5484D] shrink-0" />
                )}
                {callMeta.iconKind === 'video_missed' && (
                  <VideoOff className="w-[15px] h-[15px] text-[#E5484D] shrink-0" />
                )}
                {callMeta.iconKind === 'audio_normal' && (
                  <PhoneIncoming className="w-[14px] h-[14px] text-emerald-600 shrink-0" />
                )}
                {callMeta.iconKind === 'video_normal' && (
                  <Video className="w-[14px] h-[14px] text-emerald-600 shrink-0" />
                )}
                <span className="text-slate-500 truncate">{callMeta.label}</span>
              </>
            ) : lastMessage.kind === 'image' ? (
              <>
                <ImageIcon className="w-[14px] h-[14px] text-slate-400 shrink-0" />
                <span className="text-slate-500 truncate">
                  {language === 'bn' ? 'ছবি' : 'Photo'}
                </span>
              </>
            ) : lastMessage.kind === 'voice' ? (
              <>
                <Mic className="w-[14px] h-[14px] text-slate-400 shrink-0" />
                <span className="text-slate-500 truncate">
                  {language === 'bn' ? 'ভয়েস মেসেজ' : 'Voice message'}
                </span>
              </>
            ) : lastMessage.kind === 'file' ? (
              <>
                <Paperclip className="w-[14px] h-[14px] text-slate-400 shrink-0" />
                <span className="text-slate-500 truncate">
                  {lastMessage.text || (language === 'bn' ? 'ফাইল' : 'File')}
                </span>
              </>
            ) : (
              <span className="text-slate-500 truncate">{lastMessage.text}</span>
            )}
          </p>
        </div>

        {/* Timestamp & Green Unread Badge */}
        <div className="shrink-0 flex flex-col items-end justify-center gap-1.5 pl-1 pr-0.5 min-w-[50px]">
          <span className="text-[11.5px] text-slate-400 tabular-nums whitespace-nowrap leading-none">
            {timeText}
          </span>
          {badgeText ? (
            <span className="min-w-[21px] h-[21px] px-1.5 rounded-full bg-[#3FD24D] text-[#052E16] text-[11px] font-bold leading-none tabular-nums inline-flex items-center justify-center">
              {badgeText}
            </span>
          ) : (
            <span className="h-[21px]" aria-hidden="true" />
          )}
        </div>
      </button>

      {/* Right-aligned Solid imo-blue Call Icon */}
      <button
        type="button"
        onClick={() => onQuickCall(peer)}
        aria-label={`${language === 'bn' ? 'অডিও কল করুন' : 'Call'} ${peer.displayName}`}
        className="w-[38px] h-[38px] rounded-full hover:bg-sky-50 active:scale-95 text-[#1E96FC] flex items-center justify-center shrink-0 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E96FC]"
      >
        <Phone className="w-[19px] h-[19px]" fill="currentColor" strokeWidth={1.2} />
      </button>

      {/* Chat List Actions Menu: Pin, Archive, Delete for me, Delete for everyone */}
      {hasActions && (
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            aria-label={language === 'bn' ? 'চ্যাট অপশন' : 'Chat actions'}
            className="w-[32px] h-[38px] rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <MoreVertical className="w-[17px] h-[17px]" />
          </button>

          {menuOpen && (
            <div
              className="absolute right-0 top-full mt-1 z-40 w-52 rounded-xl bg-white border border-slate-200 shadow-xl py-1 text-sm text-slate-800"
              role="menu"
            >
              {onTogglePin && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onTogglePin(conversation);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-slate-50 text-left cursor-pointer"
                >
                  {pinned ? (
                    <PinOff className="w-4 h-4 text-[#1E96FC]" />
                  ) : (
                    <Pin className="w-4 h-4 text-[#1E96FC]" />
                  )}
                  <span>
                    {pinned
                      ? language === 'bn'
                        ? 'আনপিন করুন'
                        : 'Unpin chat'
                      : language === 'bn'
                        ? 'পিন করুন'
                        : 'Pin chat'}
                  </span>
                </button>
              )}

              {onToggleArchive && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleArchive(conversation);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-slate-50 text-left cursor-pointer"
                >
                  {archived ? (
                    <ArchiveRestore className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Archive className="w-4 h-4 text-slate-600" />
                  )}
                  <span>
                    {archived
                      ? language === 'bn'
                        ? 'আনআর্কাইভ করুন'
                        : 'Unarchive'
                      : language === 'bn'
                        ? 'আর্কাইভ করুন'
                        : 'Archive chat'}
                  </span>
                </button>
              )}

              {onDeleteForMe && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteForMe(conversation);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-rose-50 text-rose-600 text-left cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {language === 'bn' ? 'আমার থেকে ডিলিট' : 'Delete for me'}
                  </span>
                </button>
              )}

              {onDeleteForEveryone && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteForEveryone(conversation);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-rose-50 text-rose-700 font-medium text-left cursor-pointer border-t border-slate-100"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {language === 'bn' ? 'সবার জন্য ডিলিট' : 'Delete for everyone'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface SpamChatRowProps {
  previewText: string;
  senderName: string;
  createdAt: number;
  language: Language;
  yesterdayLabel: string;
  hasNew: boolean;
  onClick: () => void;
}

export function SpamChatRow({
  previewText,
  senderName,
  createdAt,
  language,
  yesterdayLabel,
  hasNew,
  onClick,
}: SpamChatRowProps) {
  const locale = language === 'bn' ? 'bn-BD' : 'en-US';
  const timeText = formatCompactChatDate(createdAt, yesterdayLabel, Date.now(), locale);

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full relative flex items-center gap-3 pl-3.5 pr-3 py-2.5 min-h-[72px] bg-white hover:bg-slate-50 transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:bg-sky-50/50"
    >
      <span
        className="w-[52px] h-[52px] rounded-full bg-[#FFC107] text-white flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <MessageSquareWarning className="w-[26px] h-[26px] fill-white text-[#FFC107]" />
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-[15.5px] font-semibold text-slate-900 truncate leading-snug">
          {language === 'bn' ? 'স্প্যাম চ্যাট' : 'Spam Chat'}
        </p>
        <p className="mt-0.5 text-[13px] text-slate-500 truncate">
          {senderName}: {previewText}
        </p>
      </div>

      <div className="shrink-0 flex flex-col items-end justify-center gap-1.5 pr-1">
        <span className="text-[11.5px] text-slate-400 tabular-nums whitespace-nowrap leading-none">
          {timeText}
        </span>
        {hasNew && (
          <span className="px-2 h-[20px] rounded-full bg-[#3FD24D] text-[#052E16] text-[10.5px] font-bold leading-none inline-flex items-center justify-center">
            {language === 'bn' ? 'নতুন' : 'New'}
          </span>
        )}
      </div>

      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
    </button>
  );
}
