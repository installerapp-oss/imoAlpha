import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Ban,
  Bell,
  BellOff,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  CloudUpload,
  Copy,
  Crown,
  Diamond,
  Download,
  FileText,
  Forward,
  Gem,
  Gift,
  HardDrive,
  Home,
  IdCard,
  Image as ImageIcon,
  Info,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquare,
  Mic,
  Moon,
  Music,
  Palette,
  Pencil,
  Phone,
  Plus,
  Radio,
  RotateCcw,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  TrendingUp,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  getNativeContactsPermissionStatus,
  isNativeAndroidCapacitor,
  openNativeAppSettings,
  requestNativeContactsPermission,
} from '../lib/capacitorScreenBridge';
import type {
  AutoDownloadMode,
  DarkModePreference,
  FamilyGroup,
  LinkedDevice,
  MyFileItem,
  NotificationQuickMode,
  StoryAlbumItem,
  UserProfile,
  UserSettings,
  VoiceRoomItem,
} from '../../shared/types';
import { formatShortDate } from '../lib/api';
import { formatBytesCompact } from '../lib/linkPreview';
import {
  buildAccountExportJson,
  CALLER_TUNES,
  computeAchievementTitle,
  DECORATION_FRAMES,
  formatImoId,
  isValidPinCode,
  PROFILE_BACKGROUNDS,
  SUPPORTED_LANGUAGES,
} from '../lib/profileHelpers';
import { Avatar } from './Avatar';

export interface ThemeTokens {
  dark: boolean;
  bn: boolean;
  bgCard: string;
  borderSub: string;
  divideSub: string;
  rowHover: string;
  textMuted: string;
  inputCls: string;
}

export function SubToggleRow({
  label,
  description,
  checked,
  icon,
  onToggle,
  tokens,
}: {
  label: string;
  description?: string;
  checked: boolean;
  icon?: ReactNode;
  onToggle: () => void;
  tokens: ThemeTokens;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer ${tokens.rowHover}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && <span className="shrink-0 text-slate-400">{icon}</span>}
        <div className="min-w-0">
          <p className="text-[14.5px] font-medium truncate">{label}</p>
          {description && (
            <p className={`text-xs truncate ${tokens.textMuted}`}>{description}</p>
          )}
        </div>
      </div>
      <span
        className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors flex items-center ${
          checked ? 'bg-[#1E96FC] justify-end' : tokens.dark ? 'bg-slate-600 justify-start' : 'bg-slate-300 justify-start'
        }`}
      >
        <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
      </span>
    </button>
  );
}

/* ---------------- 1. PROFILE PAGE (Screenshot 050025) ---------------- */
export function ProfilePageScreen({
  me,
  tokens,
  unreadCount,
  voiceRooms,
  stories,
  onPickAvatar,
  onOpenEdit,
  onOpenShare,
  onOpenVoiceRoom,
  onCreateVoiceRoom,
  onPostStory,
  onDeleteStory,
  onCopy,
}: {
  me: UserProfile;
  tokens: ThemeTokens;
  unreadCount: number;
  voiceRooms: VoiceRoomItem[];
  stories: StoryAlbumItem[];
  onPickAvatar: () => void;
  onOpenEdit: () => void;
  onOpenShare: () => void;
  onOpenVoiceRoom: (code: string) => void;
  onCreateVoiceRoom: () => void;
  onPostStory: (caption: string) => Promise<void>;
  onDeleteStory: (storyId: string) => Promise<void>;
  onCopy: (text: string, label: string) => void;
}) {
  const [storyDraft, setStoryDraft] = useState('');
  const [addingStory, setAddingStory] = useState(false);
  const imoId = formatImoId(me.id, me.imoId);
  const bgObj = PROFILE_BACKGROUNDS.find((b) => b.id === me.profileBg);
  const frameObj = DECORATION_FRAMES.find((f) => f.id === me.decorationFrame);

  return (
    <div className="p-4 space-y-4">
      <div
        className={`rounded-2xl p-5 text-center border ${tokens.borderSub} relative overflow-hidden`}
        style={{ background: bgObj?.css || (tokens.dark ? '#1A2026' : '#ffffff') }}
      >
        {unreadCount > 0 && (
          <div className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
            <Bell className="w-3 h-3" />
            <span>{unreadCount}</span>
          </div>
        )}
        <div className="relative inline-flex">
          <Avatar
            name={me.displayName}
            color={me.avatarColor}
            imageUrl={me.avatarUrl}
            size="xl"
            className={frameObj?.ringClass || ''}
          />
          <button
            type="button"
            onClick={onPickAvatar}
            aria-label={tokens.bn ? 'ছবি পরিবর্তন' : 'Change photo'}
            className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-slate-900 text-white border-2 border-white flex items-center justify-center shadow cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-1.5">
          <h3 className={`text-lg font-bold ${me.profileBg && me.profileBg !== 'clean' && me.profileBg !== 'sky' ? 'text-white' : ''}`}>
            {me.displayName}
          </h3>
          <button
            type="button"
            onClick={onOpenEdit}
            aria-label={tokens.bn ? 'এডিট' : 'Edit name'}
            className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>

        {me.musicTrack && (
          <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/10 text-xs font-medium">
            <Music className="w-3.5 h-3.5 text-[#1E96FC]" />
            <span className="truncate max-w-[200px]">{me.musicTrack}</span>
          </div>
        )}
      </div>

      {/* imo ID row */}
      <button
        type="button"
        onClick={() => onCopy(imoId, 'imo ID')}
        className={`w-full ${tokens.bgCard} rounded-2xl border ${tokens.borderSub} px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
      >
        <Users className="w-5 h-5 text-[#1E96FC] shrink-0" />
        <span className="flex-1 text-sm font-mono truncate">imo ID: {imoId}</span>
        <Copy className={`w-4 h-4 shrink-0 ${tokens.textMuted}`} />
      </button>

      {/* VoiceClub card */}
      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 space-y-3`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-[#1E96FC]" />
            <span className="text-sm font-semibold">VoiceClub</span>
          </div>
          <button
            type="button"
            onClick={onCreateVoiceRoom}
            className="text-xs font-semibold text-[#1E96FC] cursor-pointer"
          >
            {tokens.bn ? 'সব দেখুন' : 'Manage'}
          </button>
        </div>
        <div className="flex items-start gap-2.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={onCreateVoiceRoom}
            className={`w-[72px] shrink-0 flex flex-col items-center gap-1 cursor-pointer`}
          >
            <span className={`w-[72px] h-[72px] rounded-xl flex items-center justify-center border border-dashed ${tokens.dark ? 'bg-white/5 border-slate-700' : 'bg-slate-50 border-slate-300'}`}>
              <Plus className="w-6 h-6" />
            </span>
            <span className={`text-[11px] ${tokens.textMuted}`}>{tokens.bn ? 'তৈরি' : 'Create'}</span>
          </button>

          {voiceRooms.slice(0, 4).map((room) => (
            <button
              key={room.id}
              type="button"
              onClick={() => onOpenVoiceRoom(room.roomCode)}
              className="w-[72px] shrink-0 flex flex-col items-center gap-1 cursor-pointer"
            >
              <span
                className="w-[72px] h-[72px] rounded-xl flex flex-col items-center justify-center text-white relative font-bold"
                style={{ backgroundColor: room.hostAvatarColor }}
              >
                <Mic className="w-5 h-5" />
                <span className="absolute bottom-1 right-1 px-1 rounded bg-black/50 text-[9px] font-mono">
                  {room.roomCode.slice(0, 3)}
                </span>
              </span>
              <span className="text-[11px] truncate w-full text-center">{room.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Story Albums card */}
      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 space-y-3`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-[#1E96FC]" />
            <span className="text-sm font-semibold">
              {tokens.bn ? 'স্টোরি অ্যালবাম' : 'Story Albums'} ({stories.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAddingStory((v) => !v)}
            className="text-xs font-semibold text-[#1E96FC] cursor-pointer"
          >
            {addingStory ? (tokens.bn ? 'বন্ধ' : 'Cancel') : (tokens.bn ? '+ যোগ করুন' : '+ Add')}
          </button>
        </div>

        {addingStory && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!storyDraft.trim()) return;
              await onPostStory(storyDraft.trim());
              setStoryDraft('');
              setAddingStory(false);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={storyDraft}
              onChange={(e) => setStoryDraft(e.target.value)}
              placeholder={tokens.bn ? 'নতুন স্টোরি লিখুন...' : 'Write a story album note...'}
              maxLength={280}
              className={`flex-1 h-9 px-3 rounded-lg border text-xs ${tokens.inputCls}`}
            />
            <button
              type="submit"
              className="px-3 h-9 rounded-lg bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
            >
              {tokens.bn ? 'পোস্ট' : 'Post'}
            </button>
          </form>
        )}

        {stories.length === 0 ? (
          <p className={`text-xs ${tokens.textMuted}`}>
            {tokens.bn ? 'এখনো কোনো স্টোরি অ্যালবাম নেই।' : 'No stories saved yet.'}
          </p>
        ) : (
          <div className={`divide-y ${tokens.divideSub}`}>
            {stories.map((s) => (
              <div key={s.id} className="py-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs">{s.caption}</p>
                  <p className={`text-[10.5px] ${tokens.textMuted}`}>
                    {formatShortDate(s.createdAt, 'Today', 'Yesterday')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteStory(s.id)}
                  className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  aria-label="Delete story"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Share & Edit Buttons */}
      <div className="grid grid-cols-2 gap-3 pt-1">
        <button
          type="button"
          onClick={onOpenShare}
          className="min-h-[44px] rounded-xl bg-sky-500/15 text-[#1E96FC] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Forward className="w-4 h-4" />
          <span>{tokens.bn ? 'শেয়ার' : 'Share'}</span>
        </button>
        <button
          type="button"
          onClick={onOpenEdit}
          className="min-h-[44px] rounded-xl bg-sky-500/15 text-[#1E96FC] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
          <span>{tokens.bn ? 'এডিট' : 'Edit'}</span>
        </button>
      </div>
    </div>
  );
}

/* ---------------- 2. EDIT PROFILE (Screenshot 050042) ---------------- */
export function EditProfileScreen({
  me,
  tokens,
  onPickAvatar,
  onSaveExtras,
  onOpenPrivacy,
}: {
  me: UserProfile;
  tokens: ThemeTokens;
  onPickAvatar: () => void;
  onSaveExtras: (patch: {
    displayName?: string;
    imoId?: string;
    profileBg?: string;
    musicTrack?: string;
  }) => Promise<void>;
  onOpenPrivacy: () => void;
}) {
  const [name, setName] = useState(me.displayName);
  const [customId, setCustomId] = useState(formatImoId(me.id, me.imoId));
  const [music, setMusic] = useState(me.musicTrack || '');
  const [selectedBg, setSelectedBg] = useState(me.profileBg || 'sky');
  const [editField, setEditField] = useState<'none' | 'name' | 'id' | 'bg' | 'music'>('none');
  const [saving, setSaving] = useState(false);

  const commit = async (patch: {
    displayName?: string;
    imoId?: string;
    profileBg?: string;
    musicTrack?: string;
  }) => {
    setSaving(true);
    try {
      await onSaveExtras(patch);
      setEditField('none');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 space-y-3">
      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <button
          type="button"
          onClick={onPickAvatar}
          className={`w-full px-4 py-3.5 flex items-center gap-3 cursor-pointer ${tokens.rowHover}`}
        >
          <Users className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-left text-sm font-medium">Avatar</span>
          <Avatar name={me.displayName} color={me.avatarColor} imageUrl={me.avatarUrl} size="sm" />
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        <button
          type="button"
          onClick={() => setEditField(editField === 'name' ? 'none' : 'name')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 cursor-pointer ${tokens.rowHover}`}
        >
          <IdCard className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-left text-sm font-medium">Username</span>
          <span className={`text-sm truncate max-w-[140px] ${tokens.textMuted}`}>{me.displayName}</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        {editField === 'name' && (
          <div className="p-3 flex gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={48}
              className={`flex-1 h-9 px-3 rounded-lg border text-sm ${tokens.inputCls}`}
            />
            <button
              type="button"
              disabled={saving || !name.trim()}
              onClick={() => void commit({ displayName: name.trim() })}
              className="px-3 h-9 rounded-lg bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
            >
              Save
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setEditField(editField === 'id' ? 'none' : 'id')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 cursor-pointer ${tokens.rowHover}`}
        >
          <AtSign className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-left text-sm font-medium">imo ID</span>
          <span className={`text-xs font-mono truncate max-w-[150px] ${tokens.textMuted}`}>
            {formatImoId(me.id, me.imoId)}
          </span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        {editField === 'id' && (
          <div className="p-3 flex gap-2">
            <input
              type="text"
              value={customId}
              onChange={(e) => setCustomId(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24))}
              className={`flex-1 h-9 px-3 rounded-lg border text-xs font-mono ${tokens.inputCls}`}
            />
            <button
              type="button"
              disabled={saving || customId.length < 6}
              onClick={() => void commit({ imoId: customId })}
              className="px-3 h-9 rounded-lg bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
            >
              Save
            </button>
          </div>
        )}
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <button
          type="button"
          onClick={() => setEditField(editField === 'bg' ? 'none' : 'bg')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 cursor-pointer ${tokens.rowHover}`}
        >
          <Palette className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-left text-sm font-medium">Background</span>
          <span
            className="w-6 h-6 rounded border border-slate-300"
            style={{
              background:
                PROFILE_BACKGROUNDS.find((b) => b.id === selectedBg)?.css || '#e0f2fe',
            }}
          />
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        {editField === 'bg' && (
          <div className="p-3 grid grid-cols-3 gap-2">
            {PROFILE_BACKGROUNDS.map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => {
                  setSelectedBg(bg.id);
                  void commit({ profileBg: bg.id });
                }}
                className={`h-12 rounded-xl border-2 text-[10px] font-semibold flex items-end justify-center p-1 cursor-pointer ${
                  selectedBg === bg.id ? 'border-[#1E96FC]' : 'border-transparent'
                } ${bg.id === 'midnight' || bg.id === 'ocean' ? 'text-white' : 'text-slate-800'}`}
                style={{ background: bg.css }}
              >
                {bg.label}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => setEditField(editField === 'music' ? 'none' : 'music')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 cursor-pointer ${tokens.rowHover}`}
        >
          <Music className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-left text-sm font-medium">Music Widget</span>
          <span className={`text-xs truncate max-w-[130px] ${tokens.textMuted}`}>
            {me.musicTrack || 'Off'}
          </span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        {editField === 'music' && (
          <div className="p-3 flex gap-2">
            <input
              type="text"
              value={music}
              onChange={(e) => setMusic(e.target.value)}
              placeholder="Song title · Artist"
              maxLength={80}
              className={`flex-1 h-9 px-3 rounded-lg border text-xs ${tokens.inputCls}`}
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void commit({ musicTrack: music.trim() })}
              className="px-3 h-9 rounded-lg bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
            >
              Save
            </button>
          </div>
        )}
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className={`w-full px-4 py-3.5 flex items-center gap-3 cursor-pointer ${tokens.rowHover}`}
        >
          <Lock className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-left text-sm font-medium">Privacy Setting</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>
    </div>
  );
}

/* ---------------- 3. NOTIFICATIONS (Screenshot 050128) ---------------- */
export function NotificationsScreen({
  settings,
  tokens,
  onPatch,
}: {
  settings: UserSettings;
  tokens: ThemeTokens;
  onPatch: (p: Partial<UserSettings>) => void;
}) {
  const quickOptions: Array<{ id: NotificationQuickMode; label: string; icon: ReactNode }> = [
    { id: 'all', label: 'All', icon: <Bell className="w-5 h-5" /> },
    { id: 'communication', label: 'Communication', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'none', label: 'None', icon: <BellOff className="w-5 h-5" /> },
  ];

  const applyQuick = (mode: NotificationQuickMode) => {
    if (mode === 'all') {
      onPatch({
        notifQuickMode: 'all',
        notifCalls: true,
        notifFriendMessages: true,
        notifGroupMessages: true,
        notifFriendsActivity: true,
        notifVoiceClub: true,
        notifStory: true,
        notifServiceChannel: true,
        notifTrending: true,
      });
    } else if (mode === 'communication') {
      onPatch({
        notifQuickMode: 'communication',
        notifCalls: true,
        notifFriendMessages: true,
        notifGroupMessages: true,
        notifFriendsActivity: false,
        notifVoiceClub: false,
        notifStory: false,
        notifServiceChannel: false,
        notifTrending: false,
      });
    } else {
      onPatch({
        notifQuickMode: 'none',
        notifCalls: false,
        notifFriendMessages: false,
        notifGroupMessages: false,
        notifFriendsActivity: false,
        notifVoiceClub: false,
        notifStory: false,
        notifServiceChannel: false,
        notifTrending: false,
      });
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div className="space-y-2">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>
          Quick Setting: What Notifications to Receive
        </p>
        <div className="grid grid-cols-3 gap-2">
          {quickOptions.map((opt) => {
            const active = settings.notifQuickMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => applyQuick(opt.id)}
                className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'border-[#1E96FC] bg-sky-500/10 text-[#1E96FC]'
                    : `${tokens.bgCard} ${tokens.borderSub}`
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Communication</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          <SubToggleRow
            label="Calls"
            icon={<Phone className="w-4 h-4" />}
            checked={settings.notifCalls}
            onToggle={() => onPatch({ notifCalls: !settings.notifCalls })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Friend's Messages"
            icon={<MessageCircle className="w-4 h-4" />}
            checked={settings.notifFriendMessages}
            onToggle={() => onPatch({ notifFriendMessages: !settings.notifFriendMessages })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Group Messages"
            description="Includes private and public groups"
            icon={<Users className="w-4 h-4" />}
            checked={settings.notifGroupMessages}
            onToggle={() => onPatch({ notifGroupMessages: !settings.notifGroupMessages })}
            tokens={tokens}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Function</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          <SubToggleRow
            label="Friends' Activity"
            icon={<UserCheck className="w-4 h-4" />}
            checked={settings.notifFriendsActivity}
            onToggle={() => onPatch({ notifFriendsActivity: !settings.notifFriendsActivity })}
            tokens={tokens}
          />
          <SubToggleRow
            label="VoiceClub"
            icon={<Radio className="w-4 h-4" />}
            checked={settings.notifVoiceClub}
            onToggle={() => onPatch({ notifVoiceClub: !settings.notifVoiceClub })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Story"
            icon={<Camera className="w-4 h-4" />}
            checked={settings.notifStory}
            onToggle={() => onPatch({ notifStory: !settings.notifStory })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Service Channel"
            icon={<Star className="w-4 h-4" />}
            checked={settings.notifServiceChannel}
            onToggle={() => onPatch({ notifServiceChannel: !settings.notifServiceChannel })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Trending"
            icon={<TrendingUp className="w-4 h-4" />}
            checked={settings.notifTrending}
            onToggle={() => onPatch({ notifTrending: !settings.notifTrending })}
            tokens={tokens}
          />
        </div>
      </div>
    </div>
  );
}

/* ---------------- 4. FUNCTIONS (Screenshot 050153) ---------------- */
export function FunctionsScreen({
  settings,
  tokens,
  onPatch,
}: {
  settings: UserSettings;
  tokens: ThemeTokens;
  onPatch: (p: Partial<UserSettings>) => void;
}) {
  const isNativeAndroid = isNativeAndroidCapacitor();
  const [contactsStatus, setContactsStatus] = useState<'granted' | 'denied' | 'prompt'>('prompt');

  useEffect(() => {
    if (!isNativeAndroid) return;
    let active = true;
    const check = async () => {
      const res = await getNativeContactsPermissionStatus();
      if (!active) return;
      setContactsStatus(res.granted ? 'granted' : res.state);
    };
    void check();
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void check();
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [isNativeAndroid]);

  const handleContactsPermissionTap = async () => {
    if (!isNativeAndroid) return;
    if (contactsStatus === 'granted') {
      await openNativeAppSettings();
      return;
    }
    const res = await requestNativeContactsPermission();
    setContactsStatus(res.granted ? 'granted' : res.state);
    if (!res.granted) {
      await openNativeAppSettings();
    }
  };

  return (
    <div className="p-4 space-y-4">
      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Tabs</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          <SubToggleRow
            label="Show Calls"
            description="When enabled, a Calls tab will appear on your homepage"
            checked={settings.showCallsTab}
            onToggle={() => onPatch({ showCallsTab: !settings.showCallsTab })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Show VoiceClub"
            checked={settings.showVoiceClub}
            onToggle={() => onPatch({ showVoiceClub: !settings.showVoiceClub })}
            tokens={tokens}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Planet</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
          <SubToggleRow
            label="Planet"
            checked={settings.showPlanet}
            onToggle={() => onPatch({ showPlanet: !settings.showPlanet })}
            tokens={tokens}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Chats</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
          <SubToggleRow
            label="Press Enter to Send"
            description="Enter key will send your message"
            checked={settings.pressEnterToSend}
            onToggle={() => onPatch({ pressEnterToSend: !settings.pressEnterToSend })}
            tokens={tokens}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Contacts</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          <SubToggleRow
            label="People you may know"
            description="Recommend contacts to each other"
            checked={settings.peopleYouMayKnow}
            onToggle={() => onPatch({ peopleYouMayKnow: !settings.peopleYouMayKnow })}
            tokens={tokens}
          />
          {isNativeAndroid && (
            <button
              type="button"
              onClick={() => void handleContactsPermissionTap()}
              className={`w-full px-4 py-3.5 flex items-center gap-3 text-left ${tokens.rowHover} cursor-pointer`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${contactsStatus === 'granted' ? 'text-emerald-500' : 'text-[#1E96FC]'}`}
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Phone Contacts Permission</p>
                <p className={`text-[11px] ${tokens.textMuted}`}>
                  {contactsStatus === 'granted'
                    ? 'Allowed — phonebook numbers sync automatically'
                    : 'Tap to allow Contacts access or open App Settings'}
                </p>
              </div>
              <span
                className={`text-[11px] font-semibold shrink-0 ${
                  contactsStatus === 'granted' ? 'text-emerald-600' : 'text-[#1E96FC]'
                }`}
              >
                {contactsStatus === 'granted' ? 'Allowed' : 'Allow'}
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Calls</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} px-4 py-3.5 flex items-center gap-3`}>
          <Music className="w-4 h-4 text-[#1E96FC] shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">Caller tune</p>
            <p className={`text-[11px] ${tokens.textMuted}`}>Contacts hear this when calling you</p>
          </div>
          <select
            value={settings.callerTune}
            onChange={(e) => onPatch({ callerTune: e.target.value })}
            className={`h-8 px-2 rounded-lg border text-xs ${tokens.inputCls}`}
          >
            {CALLER_TUNES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 5. CHATS SETTINGS (Screenshot 050224) ---------------- */
export function ChatsSettingsScreen({
  me,
  settings,
  tokens,
  contactsCount,
  filesCount,
  onPatch,
  onBackup,
  onClearHistory,
  onDeleteAllChats,
  onNotify,
}: {
  me: UserProfile;
  settings: UserSettings;
  tokens: ThemeTokens;
  contactsCount: number;
  filesCount: number;
  onPatch: (p: Partial<UserSettings>) => void;
  onBackup: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onDeleteAllChats: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [confirmAction, setConfirmAction] = useState<'none' | 'clear' | 'delete'>('none');

  const handleExportAccount = () => {
    const json = buildAccountExportJson({
      profile: me,
      settings,
      contactsCount,
      filesCount,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `imo-alpha-account-${me.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Account info exported.');
  };

  return (
    <div className="p-4 space-y-4">
      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Display</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} px-4 py-3.5 flex items-center gap-3`}>
          <Moon className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Dark Mode</span>
          <select
            value={settings.darkModePref}
            onChange={(e) => {
              const pref = e.target.value as DarkModePreference;
              const prefersDark =
                pref === 'dark' ||
                (pref === 'system' &&
                  window.matchMedia?.('(prefers-color-scheme: dark)').matches);
              onPatch({ darkModePref: pref, theme: prefersDark ? 'dark' : 'light' });
            }}
            className={`h-8 px-2 rounded-lg border text-xs ${tokens.inputCls}`}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">System</option>
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Chat Settings</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          <SubToggleRow
            label="Auto-Save after Receive"
            checked={settings.autoSaveReceive}
            onToggle={() => onPatch({ autoSaveReceive: !settings.autoSaveReceive })}
            tokens={tokens}
          />
          <SubToggleRow
            label="Auto-Save after Send"
            description="Photo, Video"
            checked={settings.autoSaveSend}
            onToggle={() => onPatch({ autoSaveSend: !settings.autoSaveSend })}
            tokens={tokens}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>Chat Management</p>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          <button
            type="button"
            onClick={() => onNotify(`Transfer ID ready: ${formatImoId(me.id, me.imoId)}`)}
            className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
          >
            <Smartphone className="w-4 h-4 text-slate-400" />
            <span className="flex-1 text-sm font-medium">Transfer Data from Old Device</span>
            <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
          </button>

          <button
            type="button"
            onClick={() => void onBackup()}
            className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
          >
            <CloudUpload className="w-4 h-4 text-slate-400" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Chat Backup</p>
              {settings.lastBackupAt && (
                <p className={`text-[11px] ${tokens.textMuted}`}>
                  Last: {formatShortDate(settings.lastBackupAt, 'Today', 'Yesterday')}
                </p>
              )}
            </div>
            <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
          </button>

          <button
            type="button"
            onClick={handleExportAccount}
            className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
          >
            <FileText className="w-4 h-4 text-slate-400" />
            <span className="flex-1 text-sm font-medium">Request Account Info</span>
            <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
          </button>

          <button
            type="button"
            onClick={() => setConfirmAction('clear')}
            className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
          >
            <RotateCcw className="w-4 h-4 text-slate-400" />
            <span className="flex-1 text-sm font-medium">Clear All Chat History</span>
            <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
          </button>

          <button
            type="button"
            onClick={() => setConfirmAction('delete')}
            className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
          >
            <Trash2 className="w-4 h-4 text-rose-500" />
            <span className="flex-1 text-sm font-medium text-rose-500">Delete All Chats</span>
            <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
          </button>
        </div>
      </div>

      {confirmAction !== 'none' && (
        <div className={`${tokens.bgCard} rounded-2xl border border-rose-300 p-4 space-y-3`}>
          <p className="text-sm font-semibold text-rose-600">
            {confirmAction === 'clear' ? 'Clear all chat history?' : 'Delete all chats from your list?'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction('none')}
              className="min-h-[38px] rounded-xl border border-slate-300 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (confirmAction === 'clear') await onClearHistory();
                else await onDeleteAllChats();
                setConfirmAction('none');
              }}
              className="min-h-[38px] rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 6. STORAGE & DATA ---------------- */
export function StorageDataScreen({
  myFiles,
  settings,
  tokens,
  onPatch,
  onClearCache,
}: {
  myFiles: MyFileItem[];
  settings: UserSettings;
  tokens: ThemeTokens;
  onPatch: (p: Partial<UserSettings>) => void;
  onClearCache: () => void;
}) {
  const totalBytes = myFiles.reduce((a, f) => a + (f.fileSize || 0), 0);
  const photosCount = myFiles.filter((f) => f.kind === 'image').length;
  const voiceCount = myFiles.filter((f) => f.kind === 'voice').length;
  const docsCount = myFiles.filter((f) => f.kind === 'file').length;

  return (
    <div className="p-4 space-y-4">
      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 space-y-2`}>
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">Used Storage</span>
          <span className="text-sm font-bold text-[#1E96FC] tabular-nums">
            {formatBytesCompact(totalBytes) || '0 KB'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
          <div className={`p-2 rounded-xl ${tokens.dark ? 'bg-white/5' : 'bg-slate-50'}`}>
            <p className="font-bold tabular-nums">{photosCount}</p>
            <p className={tokens.textMuted}>Photos</p>
          </div>
          <div className={`p-2 rounded-xl ${tokens.dark ? 'bg-white/5' : 'bg-slate-50'}`}>
            <p className="font-bold tabular-nums">{voiceCount}</p>
            <p className={tokens.textMuted}>Voice</p>
          </div>
          <div className={`p-2 rounded-xl ${tokens.dark ? 'bg-white/5' : 'bg-slate-50'}`}>
            <p className="font-bold tabular-nums">{docsCount}</p>
            <p className={tokens.textMuted}>Files</p>
          </div>
        </div>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <div className="px-4 py-3.5 flex items-center justify-between">
          <span className="text-sm font-medium">Auto-Download Media</span>
          <select
            value={settings.autoDownloadMedia}
            onChange={(e) => onPatch({ autoDownloadMedia: e.target.value as AutoDownloadMode })}
            className={`h-8 px-2 rounded-lg border text-xs ${tokens.inputCls}`}
          >
            <option value="always">Always</option>
            <option value="wifi">Wi-Fi Only</option>
            <option value="never">Never</option>
          </select>
        </div>
        <button
          type="button"
          onClick={onClearCache}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <HardDrive className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Clear Local Cache</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>
    </div>
  );
}

/* ---------------- 7. LANGUAGES (Screenshot 050240) ---------------- */
export function LanguagesScreen({
  selectedCode,
  tokens,
  onSelect,
}: {
  selectedCode: string;
  tokens: ThemeTokens;
  onSelect: (code: string) => void;
}) {
  return (
    <div className={`${tokens.bgCard} divide-y ${tokens.divideSub}`}>
      {SUPPORTED_LANGUAGES.map((lang) => {
        const active = selectedCode === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            onClick={() => onSelect(lang.code)}
            className={`w-full px-4 py-3.5 flex items-center justify-between text-left cursor-pointer ${tokens.rowHover}`}
          >
            <div>
              <p className="text-[15px] font-medium">{lang.nativeName}</p>
              <p className={`text-xs ${tokens.textMuted}`}>{lang.englishName}</p>
            </div>
            <span
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                active ? 'border-[#1E96FC]' : 'border-slate-400'
              }`}
            >
              {active && <span className="w-2.5 h-2.5 rounded-full bg-[#1E96FC]" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- 8. ACCOUNT & SECURITY (Screenshot 050304) ---------------- */
export function AccountSecurityScreen({
  me,
  settings,
  tokens,
  onPatch,
  onSavePin,
  onSaveEmail,
  onChangePhone,
  onLogout,
  onDeleteAccount,
}: {
  me: UserProfile;
  settings: UserSettings;
  tokens: ThemeTokens;
  onPatch: (p: Partial<UserSettings>) => void;
  onSavePin: (pin: string) => Promise<void>;
  onSaveEmail: (email: string) => Promise<void>;
  onChangePhone: (newPhone: string) => Promise<void>;
  onLogout: () => void;
  onDeleteAccount: () => Promise<void>;
}) {
  const [subForm, setSubForm] = useState<'none' | 'pin' | 'email' | 'phone' | 'family' | 'delete'>('none');
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');

  return (
    <div className="p-4 space-y-3">
      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <button
          type="button"
          onClick={() => {
            if (settings.appLockEnabled) {
              onPatch({ appLockEnabled: false, appLockPinHash: undefined });
            } else {
              setDraft('');
              setErr('');
              setSubForm(subForm === 'pin' ? 'none' : 'pin');
            }
          }}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Lock className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Passcode Lock</span>
          <span className={`text-xs ${settings.appLockEnabled ? 'text-emerald-500 font-semibold' : tokens.textMuted}`}>
            {settings.appLockEnabled ? 'On' : 'Off'}
          </span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        <SubToggleRow
          label="Login Protection"
          icon={<ShieldCheck className="w-4 h-4" />}
          checked={settings.loginProtection}
          onToggle={() => onPatch({ loginProtection: !settings.loginProtection })}
          tokens={tokens}
        />

        <SubToggleRow
          label="Passkey"
          description="Passwordless login method"
          icon={<KeyRound className="w-4 h-4" />}
          checked={settings.passkeyEnabled}
          onToggle={() => onPatch({ passkeyEnabled: !settings.passkeyEnabled })}
          tokens={tokens}
        />

        <button
          type="button"
          onClick={() => {
            setDraft(me.email || '');
            setErr('');
            setSubForm(subForm === 'email' ? 'none' : 'email');
          }}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Mail className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Login Email</span>
          <span className={`text-xs truncate max-w-[130px] ${tokens.textMuted}`}>{me.email || 'Not set'}</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <button
          type="button"
          onClick={() => {
            setDraft(me.localNumber || '');
            setErr('');
            setSubForm(subForm === 'phone' ? 'none' : 'phone');
          }}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Phone className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Change Phone Number</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <button
          type="button"
          onClick={() => {
            setDraft(settings.familyGuardPhone || '');
            setErr('');
            setSubForm(subForm === 'family' ? 'none' : 'family');
          }}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Shield className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Family Guard</span>
          <span className={`text-xs ${tokens.textMuted}`}>{settings.familyGuardPhone || 'Off'}</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      {subForm !== 'none' && subForm !== 'delete' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            if (subForm === 'pin') {
              if (!isValidPinCode(draft)) {
                setErr('Enter exactly 4 digits.');
                return;
              }
              await onSavePin(draft);
            } else if (subForm === 'email') {
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.trim())) {
                setErr('Enter a valid email address.');
                return;
              }
              await onSaveEmail(draft.trim());
            } else if (subForm === 'phone') {
              if (draft.replace(/\D/g, '').length < 6) {
                setErr('Enter a valid phone number.');
                return;
              }
              await onChangePhone(draft.trim());
            } else if (subForm === 'family') {
              onPatch({ familyGuardPhone: draft.trim() || undefined });
            }
            setSubForm('none');
          }}
          className={`${tokens.bgCard} rounded-2xl border border-[#1E96FC]/50 p-4 space-y-2.5`}
        >
          <p className="text-sm font-semibold">
            {subForm === 'pin'
              ? 'Set 4-Digit Passcode'
              : subForm === 'email'
                ? 'Update Login Email'
                : subForm === 'phone'
                  ? 'Change Phone Number'
                  : 'Family Guard Phone'}
          </p>
          <input
            type={subForm === 'pin' ? 'password' : subForm === 'email' ? 'email' : 'tel'}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              subForm === 'pin'
                ? '••••'
                : subForm === 'email'
                  ? 'name@example.com'
                  : 'Phone number'
            }
            className={`w-full h-10 px-3 rounded-lg border text-sm ${tokens.inputCls}`}
          />
          {err && <p className="text-xs text-rose-500">{err}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSubForm('none')}
              className="min-h-[38px] rounded-xl border border-slate-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] rounded-xl bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      )}

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <button
          type="button"
          onClick={onLogout}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <LogOut className="w-4 h-4 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Log Out</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <button
          type="button"
          onClick={() => setSubForm('delete')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Trash2 className="w-4 h-4 text-rose-500" />
          <span className="flex-1 text-sm font-medium text-rose-500">Delete imo Account</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      {subForm === 'delete' && (
        <div className={`${tokens.bgCard} rounded-2xl border border-rose-300 p-4 space-y-2.5`}>
          <p className="text-xs text-rose-600 font-semibold">
            This permanently deletes your profile from the database.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSubForm('none')}
              className="min-h-[38px] rounded-xl border border-slate-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void onDeleteAccount()}
              className="min-h-[38px] rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      <div className={`px-1 text-xs flex items-center justify-between gap-2 ${tokens.textMuted}`}>
        <span>Auto-delete if inactive for {settings.inactivityMonths} months.</span>
        <select
          value={settings.inactivityMonths}
          onChange={(e) =>
            onPatch({ inactivityMonths: Number(e.target.value) as 3 | 6 | 12 | 24 })
          }
          className="text-[#1E96FC] font-semibold bg-transparent cursor-pointer"
        >
          <option value={3}>3 mo</option>
          <option value={6}>6 mo</option>
          <option value={12}>12 mo</option>
          <option value={24}>24 mo</option>
        </select>
      </div>
    </div>
  );
}

/* ---------------- 9. MANAGE DEVICES (Screenshot 050338) ---------------- */
export function ManageDevicesScreen({
  devices,
  settings,
  tokens,
  onPatch,
  onLinkDevice,
  onRemoveDevice,
}: {
  devices: LinkedDevice[];
  settings: UserSettings;
  tokens: ThemeTokens;
  onPatch: (p: Partial<UserSettings>) => void;
  onLinkDevice: () => Promise<void>;
  onRemoveDevice: (id: string) => Promise<void>;
}) {
  return (
    <div className="p-4 space-y-4">
      <div className="py-5 text-center space-y-2">
        <div className="inline-flex items-end justify-center gap-1 text-[#1E96FC]">
          <Laptop className="w-16 h-16" strokeWidth={1.6} />
          <Smartphone className="w-9 h-9 -ml-3 bg-white/80 dark:bg-[#12161A] rounded" strokeWidth={1.8} />
        </div>
        <p className={`text-xs ${tokens.textMuted}`}>Scan QR code to log in on desktop</p>
      </div>

      <button
        type="button"
        onClick={() => void onLinkDevice()}
        className="w-full min-h-[46px] rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <Plus className="w-5 h-5" />
        <span>Link Desktop Device</span>
      </button>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <SubToggleRow
          label="Multi-Device"
          checked={settings.multiDevice}
          onToggle={() => onPatch({ multiDevice: !settings.multiDevice })}
          tokens={tokens}
        />
      </div>

      <div className="space-y-2">
        <p className={`text-xs font-medium px-1 ${tokens.textMuted}`}>
          Linked Devices ({devices.length})
        </p>
        {devices.length === 0 ? (
          <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 text-xs text-center ${tokens.textMuted}`}>
            Only this current device is active.
          </div>
        ) : (
          <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
            {devices.map((d) => (
              <div key={d.id} className="px-4 py-3 flex items-center gap-3">
                <Laptop className="w-5 h-5 text-[#1E96FC] shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{d.label}</p>
                  <p className={`text-xs truncate ${tokens.textMuted}`}>
                    {d.platform} · {formatShortDate(d.lastActiveAt, 'Today', 'Yesterday')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRemoveDevice(d.id)}
                  className="text-xs font-semibold text-rose-500 px-2.5 py-1 rounded-lg hover:bg-rose-50 cursor-pointer"
                >
                  Log out
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 10. ABOUT (Screenshot 050349) ---------------- */
export function AboutScreen({
  tokens,
  onNotify,
}: {
  tokens: ThemeTokens;
  onNotify: (msg: string) => void;
}) {
  const [infoSheet, setInfoSheet] = useState<'none' | 'about' | 'privacy' | 'terms'>('none');

  return (
    <div className="p-4 space-y-5">
      <div className="py-8 text-center space-y-2.5">
        <div className="w-20 h-20 rounded-full border-4 border-[#1E96FC] text-[#1E96FC] flex items-center justify-center mx-auto text-2xl font-extrabold">
          imo
        </div>
        <p className={`text-xs font-mono ${tokens.textMuted}`}>imo alpha 2026.10.1048 (9332)</p>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <button
          type="button"
          onClick={() => onNotify('You are on the latest version: imo alpha 2026.10.1048')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <span className="flex-1 text-sm font-medium">Version Update</span>
          <span className="px-2 py-0.5 rounded-full bg-[#3FD24D] text-[#052E16] text-[10px] font-bold">
            New
          </span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
        <button
          type="button"
          onClick={() => setInfoSheet('about')}
          className={`w-full px-4 py-3.5 flex items-center justify-between text-sm font-medium cursor-pointer ${tokens.rowHover}`}
        >
          <span>About imo</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
        <button
          type="button"
          onClick={() => setInfoSheet('privacy')}
          className={`w-full px-4 py-3.5 flex items-center justify-between text-sm font-medium cursor-pointer ${tokens.rowHover}`}
        >
          <span>Privacy Policy</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
        <button
          type="button"
          onClick={() => setInfoSheet('terms')}
          className={`w-full px-4 py-3.5 flex items-center justify-between text-sm font-medium cursor-pointer ${tokens.rowHover}`}
        >
          <span>Terms of Service</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      {infoSheet !== 'none' && (
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 space-y-2`}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold flex items-center gap-1.5">
              <Info className="w-4 h-4 text-[#1E96FC]" />
              <span>
                {infoSheet === 'about'
                  ? 'About imo alpha'
                  : infoSheet === 'privacy'
                    ? 'Privacy Policy'
                    : 'Terms of Service'}
              </span>
            </p>
            <button type="button" onClick={() => setInfoSheet('none')} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className={`text-xs leading-relaxed ${tokens.textMuted}`}>
            {infoSheet === 'about'
              ? 'imo alpha delivers real-time messaging, voice notes, file sharing, rich link previews, and audio/video calls with Firebase live sync and Android Capacitor support.'
              : infoSheet === 'privacy'
                ? 'Your profile, contacts matching, and chat data are synchronized directly with your connected database. You can export your data or delete your account at any time inside Account & Security.'
                : 'Use imo alpha respectfully for lawful real-time communication. Accounts may be deleted immediately upon user request.'}
          </p>
        </div>
      )}
    </div>
  );
}

/* ---------------- 11. IMO VOICE HUB (Screenshot 050411) ---------------- */
export function VoiceHubScreen({
  me,
  settings,
  tokens,
  filesCount,
  voiceRooms,
  families,
  rankUsers,
  onClaimDailyTask,
  onCreateFamily,
  onSelectDecoration,
  onJoinRoom,
  onCreateRoom,
  onDeleteRoom,
}: {
  me: UserProfile;
  settings: UserSettings;
  tokens: ThemeTokens;
  filesCount: number;
  voiceRooms: VoiceRoomItem[];
  families: FamilyGroup[];
  rankUsers: Array<{ id: string; displayName: string; avatarColor: string; avatarUrl?: string; diamonds: number }>;
  onClaimDailyTask: () => Promise<void>;
  onCreateFamily: (name: string) => Promise<void>;
  onSelectDecoration: (frameId: string) => Promise<void>;
  onJoinRoom: (code: string) => void;
  onCreateRoom: (title: string) => Promise<void>;
  onDeleteRoom: (roomId: string) => Promise<void>;
}) {
  const [sub, setSub] = useState<'hub' | 'decoration' | 'family' | 'rank' | 'events'>('hub');
  const [familyName, setFamilyName] = useState('');
  const [roomTitle, setRoomTitle] = useState('');
  const todayKey = new Date().toISOString().slice(0, 10);
  const taskClaimed = settings.lastTaskClaimDate === todayKey;
  const diamonds = me.diamonds || 0;
  const achievement = computeAchievementTitle(diamonds, filesCount, voiceRooms.length);

  if (sub === 'decoration') {
    return (
      <div className="p-4 space-y-3">
        <button type="button" onClick={() => setSub('hub')} className="text-xs font-semibold text-[#1E96FC] inline-flex items-center gap-1 cursor-pointer">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to imo Voice
        </button>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} grid grid-cols-2 gap-3 p-4`}>
          {DECORATION_FRAMES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => void onSelectDecoration(f.id)}
              className={`p-3 rounded-xl border flex flex-col items-center gap-2 cursor-pointer ${
                (me.decorationFrame || 'none') === f.id ? 'border-[#1E96FC] bg-sky-500/10' : tokens.borderSub
              }`}
            >
              <Avatar name={me.displayName} color={me.avatarColor} imageUrl={me.avatarUrl} size="sm" className={f.ringClass} />
              <span className="text-xs font-semibold">{f.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (sub === 'family') {
    return (
      <div className="p-4 space-y-3">
        <button type="button" onClick={() => setSub('hub')} className="text-xs font-semibold text-[#1E96FC] inline-flex items-center gap-1 cursor-pointer">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to imo Voice
        </button>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!familyName.trim()) return;
            await onCreateFamily(familyName.trim());
            setFamilyName('');
          }}
          className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 flex gap-2`}
        >
          <input
            type="text"
            value={familyName}
            onChange={(e) => setFamilyName(e.target.value)}
            placeholder="Family group name..."
            className={`flex-1 h-9 px-3 rounded-lg border text-xs ${tokens.inputCls}`}
          />
          <button type="submit" className="px-3 h-9 rounded-lg bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer">
            Create
          </button>
        </form>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          {families.length === 0 ? (
            <p className={`p-4 text-xs text-center ${tokens.textMuted}`}>No family groups yet.</p>
          ) : (
            families.map((fam) => (
              <div key={fam.id} className="px-4 py-3 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-sm">{fam.name}</p>
                  <p className={tokens.textMuted}>Host: {fam.ownerName}</p>
                </div>
                <span className="font-bold text-[#1E96FC]">{fam.memberCount} member</span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (sub === 'rank') {
    return (
      <div className="p-4 space-y-3">
        <button type="button" onClick={() => setSub('hub')} className="text-xs font-semibold text-[#1E96FC] inline-flex items-center gap-1 cursor-pointer">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to imo Voice
        </button>
        <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
          {rankUsers.map((u, idx) => (
            <div key={u.id} className="px-4 py-3 flex items-center gap-3">
              <span className="w-6 text-center text-sm font-bold text-amber-500">#{idx + 1}</span>
              <Avatar name={u.displayName} color={u.avatarColor} imageUrl={u.avatarUrl} size="sm" />
              <span className="flex-1 text-sm font-medium truncate">{u.displayName}</span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-500 tabular-nums">
                <Diamond className="w-3.5 h-3.5" /> {u.diamonds}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (sub === 'events') {
    return (
      <div className="p-4 space-y-3">
        <button type="button" onClick={() => setSub('hub')} className="text-xs font-semibold text-[#1E96FC] inline-flex items-center gap-1 cursor-pointer">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to imo Voice
        </button>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onCreateRoom(roomTitle.trim() || `${me.displayName}'s Voice Event`);
            setRoomTitle('');
          }}
          className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 flex gap-2`}
        >
          <input
            type="text"
            value={roomTitle}
            onChange={(e) => setRoomTitle(e.target.value)}
            placeholder="Voice room / event title..."
            className={`flex-1 h-9 px-3 rounded-lg border text-xs ${tokens.inputCls}`}
          />
          <button type="submit" className="px-3 h-9 rounded-lg bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer">
            Start
          </button>
        </form>
        <div className="space-y-2">
          {voiceRooms.map((r) => (
            <div key={r.id} className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-3 flex items-center gap-3`}>
              <Avatar name={r.hostName} color={r.hostAvatarColor} size="sm" online />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{r.title}</p>
                <p className={`text-xs font-mono ${tokens.textMuted}`}>{r.roomCode}</p>
              </div>
              <button
                type="button"
                onClick={() => onJoinRoom(r.roomCode)}
                className="px-3 h-8 rounded-lg bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                Join
              </button>
              {r.hostId === me.id && (
                <button type="button" onClick={() => void onDeleteRoom(r.id)} className="text-rose-500 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center gap-3.5 pb-1">
        <Avatar name={me.displayName} color={me.avatarColor} imageUrl={me.avatarUrl} size="lg" />
        <div className="min-w-0">
          <p className="text-lg font-bold truncate">{me.displayName}</p>
          <span className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${tokens.dark ? 'bg-white/10' : 'bg-slate-200/70'}`}>
            <Star className="w-3 h-3 text-[#1E96FC]" />
            <span>{me.followersCount || 0} Follower</span>
          </span>
        </div>
      </div>

      {/* Task Center */}
      <button
        type="button"
        disabled={taskClaimed}
        onClick={() => void onClaimDailyTask()}
        className={`w-full ${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-4 flex items-center gap-3 text-left cursor-pointer disabled:opacity-75 ${tokens.rowHover}`}
      >
        <Calendar className="w-6 h-6 text-[#1E96FC] shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold italic text-[#1E96FC]">Task Center</p>
          <p className={`text-xs ${tokens.textMuted}`}>
            {taskClaimed ? 'Daily reward claimed (+15 Diamonds)!' : 'Tap to claim +15 daily Diamonds!'}
          </p>
        </div>
        <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
      </button>

      {/* Main Card */}
      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <div className="px-4 py-3.5 flex items-center gap-3">
          <Diamond className="w-5 h-5 text-sky-400" />
          <span className="flex-1 text-sm font-medium">My Diamonds</span>
          <span className="text-sm font-bold tabular-nums">{diamonds}</span>
        </div>
        <div className="px-4 py-3.5 flex items-center gap-3">
          <Trophy className="w-5 h-5 text-amber-500" />
          <span className="flex-1 text-sm font-medium">Achievement</span>
          <span className={`text-xs ${tokens.textMuted}`}>{achievement}</span>
        </div>
        <div className="px-4 py-3.5 flex items-center gap-3">
          <Gem className="w-5 h-5 text-indigo-400" />
          <span className="flex-1 text-sm font-medium">SVIP</span>
          <span className="px-2 py-0.5 rounded-full bg-[#3FD24D] text-[#052E16] text-[10px] font-bold">New</span>
        </div>
        <div className="px-4 py-3.5 flex items-center gap-3">
          <Crown className="w-5 h-5 text-amber-400" />
          <span className="flex-1 text-sm font-medium">Noble</span>
          <span className={`text-xs px-2 py-0.5 rounded ${me.premiumActive ? 'bg-amber-100 text-amber-700 font-bold' : tokens.dark ? 'bg-white/10' : 'bg-slate-100'}`}>
            {me.premiumActive ? 'Noble' : 'Non-Noble'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSub('decoration')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Sparkles className="w-5 h-5 text-pink-400" />
          <span className="flex-1 text-sm font-medium">Decoration</span>
          <span className={`text-xs ${tokens.textMuted}`}>★ {DECORATION_FRAMES.length - 1}</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub}`}>
        <button
          type="button"
          onClick={() => setSub('family')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Home className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Family</span>
          <span className={`text-xs ${tokens.textMuted}`}>{me.familyName || ''}</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} divide-y ${tokens.divideSub}`}>
        <button
          type="button"
          onClick={() => setSub('rank')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <TrendingUp className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-sm font-medium">Rank</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
        <button
          type="button"
          onClick={() => setSub('events')}
          className={`w-full px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${tokens.rowHover}`}
        >
          <Calendar className="w-5 h-5 text-slate-400" />
          <span className="flex-1 text-sm font-medium">My Event</span>
          <span className={`text-xs ${tokens.textMuted}`}>{voiceRooms.length}</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>
      </div>
    </div>
  );
}

/* ---------------- 12. PREMIUM MEMBER (Screenshot 050434) ---------------- */
export function PremiumScreen({
  me,
  tokens,
  onSetPremium,
}: {
  me: UserProfile;
  tokens: ThemeTokens;
  onSetPremium: (plan: 'monthly' | 'diamonds' | 'yearly', active: boolean, diamondCost: number) => Promise<void>;
}) {
  const [plan, setPlan] = useState<'monthly' | 'diamonds' | 'yearly'>(me.premiumPlan || 'monthly');
  const privileges = [
    { label: 'Remove Ads', icon: <Ban className="w-5 h-5" /> },
    { label: '25GB Cloud Storage', icon: <CloudUpload className="w-5 h-5" /> },
    { label: 'More Visitor History', icon: <Bell className="w-5 h-5" /> },
    { label: 'Premium Badge', icon: <Crown className="w-5 h-5" /> },
    { label: 'Contact Card', icon: <IdCard className="w-5 h-5" /> },
    { label: 'Premium Rebate', icon: <Diamond className="w-5 h-5" /> },
    { label: 'Gift Privilege', icon: <Gift className="w-5 h-5" /> },
    { label: 'Coming Soon', icon: <Sparkles className="w-5 h-5" /> },
  ];

  return (
    <div className="p-4 space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-[#FDE6B8] to-[#E6C17A] text-[#5C4110] p-5 flex items-center gap-3.5 shadow-sm">
        <Avatar name={me.displayName} color={me.avatarColor} imageUrl={me.avatarUrl} size="md" />
        <div>
          <p className="text-lg font-bold">{me.displayName}</p>
          <span className="mt-1 inline-block px-2.5 py-0.5 rounded-full border border-[#5C4110]/30 text-xs font-semibold">
            {me.premiumActive ? `Active · ${me.premiumPlan || 'monthly'}` : 'Inactive'}
          </span>
        </div>
      </div>

      <div className="space-y-3">
        <p className="text-center text-sm font-semibold text-amber-500">— Exclusive Privilege —</p>
        <div className="grid grid-cols-3 gap-3">
          {privileges.map((p) => (
            <div key={p.label} className="flex flex-col items-center text-center gap-1.5">
              <span className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-200 to-amber-400 text-[#69480C] flex items-center justify-center">
                {p.icon}
              </span>
              <span className="text-[11px] leading-tight">{p.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ['monthly', 'BDT 150/Mo', 'Popular'],
            ['diamonds', '42 Diamonds', 'In-app'],
            ['yearly', 'BDT 1,400/Yr', 'Save'],
          ] as const
        ).map(([id, title, tag]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPlan(id)}
            className={`relative p-2.5 rounded-xl border text-center cursor-pointer ${
              plan === id
                ? 'border-amber-400 bg-amber-400/15 text-amber-600'
                : `${tokens.bgCard} ${tokens.borderSub}`
            }`}
          >
            {id === 'monthly' && (
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 rounded-full bg-amber-400 text-[#4A3208] text-[9px] font-bold whitespace-nowrap">
                {tag}
              </span>
            )}
            <p className="text-[11.5px] font-bold">{title}</p>
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() =>
          void onSetPremium(plan, !me.premiumActive, plan === 'diamonds' ? 42 : 0)
        }
        className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#E6C17A] to-[#D4A74E] text-[#4A3208] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
      >
        <span>{me.premiumActive ? 'Manage / Disable Premium' : 'Go Premium'}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
      <p className={`text-[10.5px] text-center ${tokens.textMuted}`}>
        Syncs your in-app Premium badge live with the database. No real card is charged.
      </p>
    </div>
  );
}

/* ---------------- 13. CONTACT CARD (Screenshot 050450) ---------------- */
export function ContactCardScreen({
  me,
  tokens,
  onOpenPremium,
  onCopy,
  onShareLink,
}: {
  me: UserProfile;
  tokens: ThemeTokens;
  onOpenPremium: () => void;
  onCopy: (text: string, label: string) => void;
  onShareLink: (target: 'whatsapp' | 'facebook' | 'native') => void;
}) {
  const imoId = formatImoId(me.id, me.imoId);
  const url = `${window.location.origin}/?call=${encodeURIComponent(me.phone)}`;

  return (
    <div className="p-4 flex flex-col gap-5 min-h-full">
      <button
        type="button"
        onClick={onOpenPremium}
        className="w-full rounded-2xl bg-gradient-to-r from-amber-100 to-amber-200 text-amber-900 p-3 flex items-center gap-3 text-left cursor-pointer"
      >
        <Avatar name={me.displayName} color={me.avatarColor} imageUrl={me.avatarUrl} size="sm" />
        <span className="flex-1 text-xs font-semibold">Become premium to get exclusive ID card</span>
        <ChevronRight className="w-4 h-4 shrink-0" />
      </button>

      <div className={`${tokens.bgCard} rounded-2xl border ${tokens.borderSub} p-6 shadow-md space-y-3 my-4`}>
        <div className="flex items-center gap-3.5">
          <Avatar name={me.displayName} color={me.avatarColor} imageUrl={me.avatarUrl} size="lg" />
          <div className="min-w-0">
            <p className="text-lg font-bold truncate">{me.displayName}</p>
            <p className={`text-xs font-mono ${tokens.textMuted}`}>{imoId}</p>
            <p className={`text-xs tabular-nums ${tokens.textMuted}`}>{me.phone}</p>
          </div>
        </div>
      </div>

      <div className="mt-auto space-y-2.5 pt-2">
        <p className={`text-xs font-medium ${tokens.textMuted}`}>Share to</p>
        <div className="grid grid-cols-4 gap-2 text-center">
          <button
            type="button"
            onClick={() => onCopy(url, 'Invite link')}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-[#1E96FC] text-white flex items-center justify-center font-bold text-xs">
              imo
            </span>
            <span className="text-[10.5px]">Copy</span>
          </button>
          <button
            type="button"
            onClick={() => onShareLink('whatsapp')}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-emerald-500 text-white flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </span>
            <span className="text-[10.5px]">WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => onShareLink('facebook')}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-[#1877F2] text-white flex items-center justify-center font-bold text-base">
              f
            </span>
            <span className="text-[10.5px]">Facebook</span>
          </button>
          <button
            type="button"
            onClick={() => onShareLink('native')}
            className="flex flex-col items-center gap-1 cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-sky-500 text-white flex items-center justify-center">
              <Download className="w-5 h-5" />
            </span>
            <span className="text-[10.5px]">Share</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 14. SHARE IMO BOTTOM SHEET (Screenshot 050540) ---------------- */
export function ShareImoSheet({
  inviteUrl,
  tokens,
  onClose,
  onCopy,
}: {
  inviteUrl: string;
  tokens: ThemeTokens;
  onClose: () => void;
  onCopy: (text: string, label: string) => void;
}) {
  const shareText = encodeURIComponent(`Join me on imo alpha for free calls & chats: ${inviteUrl}`);
  const encodedUrl = encodeURIComponent(inviteUrl);

  const actions = [
    {
      label: 'WhatsApp',
      color: 'bg-emerald-500 text-white',
      icon: <MessageCircle className="w-5 h-5" />,
      href: `https://wa.me/?text=${shareText}`,
    },
    {
      label: 'Facebook',
      color: 'bg-[#1877F2] text-white',
      icon: <span className="font-bold text-lg">f</span>,
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    },
    {
      label: 'Messages',
      color: 'bg-sky-500 text-white',
      icon: <MessageSquare className="w-5 h-5" />,
      href: `sms:?body=${shareText}`,
    },
    {
      label: 'Email',
      color: 'bg-rose-500 text-white',
      icon: <Mail className="w-5 h-5" />,
      href: `mailto:?subject=Join%20imo%20alpha&body=${shareText}`,
    },
  ];

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-end justify-center" onClick={onClose}>
      <div
        className={`w-full sm:max-w-md rounded-t-3xl p-5 space-y-4 ${tokens.bgCard}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-slate-400/50 mx-auto" />
        <h3 className="text-base font-bold">Share imo</h3>

        <button
          type="button"
          onClick={() => onCopy(inviteUrl, 'Download / Invite link')}
          className={`w-full px-4 py-3 rounded-xl border ${tokens.borderSub} flex items-center gap-3 text-left text-xs font-medium cursor-pointer ${tokens.rowHover}`}
        >
          <UserPlus className="w-4 h-4 text-[#1E96FC] shrink-0" />
          <span className="flex-1">How to Download the Free Official imo App</span>
          <ChevronRight className={`w-4 h-4 ${tokens.textMuted}`} />
        </button>

        <div className="grid grid-cols-4 gap-3 text-center">
          {actions.map((a) => (
            <a
              key={a.label}
              href={a.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5"
            >
              <span className={`w-12 h-12 rounded-2xl flex items-center justify-center ${a.color}`}>
                {a.icon}
              </span>
              <span className="text-[11px]">{a.label}</span>
            </a>
          ))}
        </div>

        <button
          type="button"
          onClick={async () => {
            if (navigator.share) {
              try {
                await navigator.share({ title: 'imo alpha', url: inviteUrl });
                return;
              } catch {
                // fallback
              }
            }
            onCopy(inviteUrl, 'Share link');
          }}
          className="w-full min-h-[42px] rounded-xl bg-[#1E96FC] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          <span>Copy / Share Link</span>
        </button>
      </div>
    </div>
  );
}
