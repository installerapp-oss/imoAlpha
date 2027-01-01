import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Bell,
  BadgeCheck,
  Camera,
  ChevronRight,
  Circle,
  Crown,
  Download,
  ExternalLink,
  Folder,
  Forward,
  Globe,
  IdCard,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Lock,
  MessageCircle,
  MessageSquareText,
  Mic,
  Moon,
  PieChart,
  Plus,
  QrCode,
  Radio,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import type {
  FamilyGroup,
  FeedbackEntry,
  Language,
  LinkedDevice,
  MyFileItem,
  PrivacyVisibility,
  SavedAccountEntry,
  StoryAlbumItem,
  UserProfile,
  UserSettings,
  VoiceRoomItem,
} from '../../shared/types';
import { api, formatShortDate } from '../lib/api';
import {
  changeUserPhoneNumber,
  claimDailyTaskDiamonds,
  clearAllChatHistory,
  createOrJoinFamily,
  createVoiceRoom,
  deleteAllChatsForUser,
  deleteMessageForEveryone,
  deleteMessageForMe,
  deleteUserAccount,
  deleteUserStory,
  deleteVoiceRoom,
  hashPhoneDigits,
  registerLinkedDevice,
  removeLinkedDevice,
  saveChatBackup,
  saveUserStory,
  setUserPremiumStatus,
  submitFeedback,
  subscribeBlockedUsers,
  subscribeFamilies,
  subscribeFeedback,
  subscribeLinkedDevices,
  subscribeMyFiles,
  subscribeTopRankUsers,
  subscribeUserStories,
  subscribeVoiceRooms,
  unblockUser,
  updateProfileExtras,
  updateUserAvatarUrl,
  updateUserSettings,
} from '../lib/firestoreStore';
import { formatBytesCompact } from '../lib/linkPreview';
import { DECORATION_FRAMES, formatImoId } from '../lib/profileHelpers';
import { Avatar } from './Avatar';
import { LiveQrModal } from './LiveQrModal';
import { MyQrCodeScreen } from './MyQrCodeScreen';
import {
  AboutScreen,
  AccountSecurityScreen,
  ChatsSettingsScreen,
  ContactCardScreen,
  EditProfileScreen,
  FunctionsScreen,
  LanguagesScreen,
  ManageDevicesScreen,
  NotificationsScreen,
  PremiumScreen,
  ProfilePageScreen,
  ShareImoSheet,
  StorageDataScreen,
  SubToggleRow,
  VoiceHubScreen,
  type ThemeTokens,
} from './ProfileSubViews';

type ProfilePanel =
  | 'main'
  | 'profile_page'
  | 'edit'
  | 'switch'
  | 'security'
  | 'settings'
  | 'notifications'
  | 'functions'
  | 'chats_settings'
  | 'storage'
  | 'languages'
  | 'account_security'
  | 'devices'
  | 'about'
  | 'voice'
  | 'premium'
  | 'files'
  | 'ibubble'
  | 'feedback'
  | 'contact_card';

const SETTINGS_CHILD_PANELS: ReadonlySet<ProfilePanel> = new Set([
  'notifications',
  'functions',
  'chats_settings',
  'storage',
  'languages',
  'account_security',
  'devices',
  'about',
]);

interface ProfileViewProps {
  me: UserProfile;
  language: Language;
  soundEnabled: boolean;
  settings: UserSettings;
  savedAccounts: SavedAccountEntry[];
  isDemoPreview?: boolean;
  unreadCount?: number;
  contactsCount?: number;
  conversationIds?: string[];
  onChangeLanguage: (lang: Language) => void;
  onToggleSound: () => void;
  onProfileUpdated: (user: UserProfile) => void;
  onSettingsUpdated: (next: UserSettings) => void;
  onSwitchAccount: (account: SavedAccountEntry) => Promise<void>;
  onAddAnotherAccount: () => void;
  onRemoveSavedAccount: (userId: string) => void;
  onJoinVoiceRoom: (roomCode: string, callType: 'audio' | 'video') => void;
  onSignOut: () => void;
  onNotify: (message: string) => void;
  onClose?: () => void;
}

export function ProfileView({
  me,
  language,
  soundEnabled,
  settings,
  savedAccounts,
  isDemoPreview = false,
  unreadCount = 0,
  contactsCount = 0,
  conversationIds = [],
  onChangeLanguage,
  onToggleSound,
  onProfileUpdated,
  onSettingsUpdated,
  onSwitchAccount,
  onAddAnotherAccount,
  onRemoveSavedAccount,
  onJoinVoiceRoom,
  onSignOut,
  onNotify,
  onClose,
}: ProfileViewProps) {
  const bn = language === 'bn';
  const dark = settings.theme === 'dark';
  const imoId = formatImoId(me.id, me.imoId);
  const personalInviteUrl = `${window.location.origin}/?call=${encodeURIComponent(me.phone)}`;
  const activeFrame = DECORATION_FRAMES.find((f) => f.id === me.decorationFrame);

  const [panel, setPanel] = useState<ProfilePanel>('main');
  const [myQrOpen, setMyQrOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Real-time sub-collections state
  const [blockedUsers, setBlockedUsers] = useState<
    Array<{ id: string; displayName: string; phone: string; avatarColor: string; blockedAt: number }>
  >([]);
  const [voiceRooms, setVoiceRooms] = useState<VoiceRoomItem[]>([]);
  const [stories, setStories] = useState<StoryAlbumItem[]>([]);
  const [devices, setDevices] = useState<LinkedDevice[]>([]);
  const [families, setFamilies] = useState<FamilyGroup[]>([]);
  const [rankUsers, setRankUsers] = useState<
    Array<{ id: string; displayName: string; avatarColor: string; avatarUrl?: string; diamonds: number }>
  >([]);
  const [myFiles, setMyFiles] = useState<MyFileItem[]>([]);
  const [fileFilter, setFileFilter] = useState<'all' | 'file' | 'image' | 'voice'>('all');
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>([]);
  const [fbCategory, setFbCategory] = useState<FeedbackEntry['category']>('bug');
  const [fbMessage, setFbMessage] = useState('');
  const [sendingFb, setSendingFb] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  // Subscribe only to active panel's live RTDB paths
  useEffect(() => {
    if (isDemoPreview) return;
    const unsubs: Array<() => void> = [];
    if (panel === 'security') {
      unsubs.push(subscribeBlockedUsers(me.id, setBlockedUsers));
    }
    if (panel === 'voice' || panel === 'profile_page') {
      unsubs.push(subscribeVoiceRooms(setVoiceRooms));
    }
    if (panel === 'profile_page') {
      unsubs.push(subscribeUserStories(me.id, setStories));
    }
    if (panel === 'voice') {
      unsubs.push(subscribeFamilies(setFamilies));
      unsubs.push(subscribeTopRankUsers(setRankUsers));
    }
    if (panel === 'devices') {
      unsubs.push(subscribeLinkedDevices(me.id, setDevices));
    }
    if (panel === 'files' || panel === 'storage' || panel === 'chats_settings' || panel === 'voice') {
      unsubs.push(subscribeMyFiles(me.id, setMyFiles));
    }
    if (panel === 'feedback') {
      unsubs.push(subscribeFeedback(me.id, setFeedbackList));
    }
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [panel, me.id, isDemoPreview]);

  const patchSettings = async (patch: Partial<UserSettings>) => {
    const optimistic: UserSettings = { ...settings, ...patch, updatedAt: Date.now() };
    onSettingsUpdated(optimistic);
    if (isDemoPreview) return;
    try {
      await updateUserSettings(me.id, patch);
    } catch {
      onNotify(bn ? 'সেটিংস সেভ করা যায়নি।' : 'Could not save setting.');
    }
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify(bn ? 'অনুগ্রহ করে একটি ছবি নির্বাচন করুন।' : 'Please select an image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify(bn ? 'ছবিটি ৫ MB এর কম হতে হবে।' : 'Photo must be under 5 MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_error'));
        reader.readAsDataURL(file);
      });
      const uploaded = await api.uploadDataUrl(dataUrl, file.name);
      if (!isDemoPreview) {
        await updateUserAvatarUrl(me.id, uploaded.url, me.phone);
      }
      onProfileUpdated({ ...me, avatarUrl: uploaded.url });
      onNotify(bn ? 'প্রোফাইল ছবি আপডেট হয়েছে!' : 'Profile photo updated!');
    } catch {
      onNotify(bn ? 'ছবি আপলোড ব্যর্থ হয়েছে।' : 'Could not upload photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(bn ? `${label} কপি হয়েছে` : `${label} copied`);
    } catch {
      onNotify(bn ? 'কপি করা যায়নি' : 'Copy failed');
    }
  };

  const handleSaveProfileExtras = async (patch: {
    displayName?: string;
    imoId?: string;
    email?: string;
    profileBg?: string;
    musicTrack?: string;
    decorationFrame?: string;
    familyName?: string;
    about?: string;
  }) => {
    try {
      if (!isDemoPreview) {
        await updateProfileExtras(me.id, patch);
      }
      onProfileUpdated({ ...me, ...patch });
      onNotify(bn ? 'প্রোফাইল আপডেট হয়েছে!' : 'Profile updated!');
    } catch {
      onNotify(bn ? 'প্রোফাইল সেভ করা যায়নি।' : 'Could not save profile.');
    }
  };

  const handleSavePin = async (pin: string) => {
    const pinHash = await hashPhoneDigits(`pin:${me.id}:${pin}`);
    await patchSettings({ appLockEnabled: true, appLockPinHash: pinHash });
    onNotify(bn ? '৪ সংখ্যার পাসকোড লক চালু হয়েছে' : '4-digit passcode lock enabled');
  };

  const handleChangePhone = async (newPhone: string) => {
    try {
      if (isDemoPreview) {
        onProfileUpdated({ ...me, localNumber: newPhone, phone: `${me.dialCode}${newPhone.replace(/\D/g, '')}` });
      } else {
        const updated = await changeUserPhoneNumber(me.id, me, newPhone);
        onProfileUpdated(updated);
      }
      onNotify(bn ? 'ফোন নম্বর আপডেট হয়েছে!' : 'Phone number updated!');
    } catch {
      onNotify(bn ? 'ফোন নম্বর পরিবর্তন করা যায়নি।' : 'Could not change phone number.');
    }
  };

  const handleDeleteAccount = async () => {
    if (isDemoPreview) {
      onSignOut();
      return;
    }
    try {
      await deleteUserAccount(me.id, me.phone);
      onNotify(bn ? 'আপনার অ্যাকাউন্ট ডাটাবেইজ থেকে ডিলিট হয়েছে' : 'Account deleted from database.');
      onSignOut();
    } catch {
      onNotify(bn ? 'অ্যাকাউন্ট ডিলিট করা যায়নি।' : 'Could not delete account.');
    }
  };

  const handlePostStory = async (caption: string) => {
    try {
      if (isDemoPreview) {
        setStories((prev) => [{ id: `s_${Date.now()}`, userId: me.id, caption, createdAt: Date.now() }, ...prev]);
      } else {
        await saveUserStory(me.id, caption);
      }
      onNotify(bn ? 'স্টোরি পোস্ট হয়েছে!' : 'Story posted!');
    } catch {
      onNotify(bn ? 'স্টোরি পোস্ট করা যায়নি।' : 'Could not post story.');
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      if (isDemoPreview) {
        setStories((prev) => prev.filter((s) => s.id !== storyId));
      } else {
        await deleteUserStory(me.id, storyId);
      }
      onNotify(bn ? 'স্টোরি ডিলিট হয়েছে' : 'Story deleted');
    } catch {
      onNotify(bn ? 'স্টোরি ডিলিট করা যায়নি' : 'Could not delete story');
    }
  };

  const handleLinkDevice = async () => {
    try {
      const label = /Mac/i.test(navigator.userAgent)
        ? 'Mac Desktop'
        : /Windows/i.test(navigator.userAgent)
          ? 'Windows Desktop'
          : 'Web Desktop';
      const platform = navigator.platform || 'Browser';
      if (isDemoPreview) {
        setDevices((prev) => [
          { id: `dev_${Date.now()}`, label, platform, createdAt: Date.now(), lastActiveAt: Date.now() },
          ...prev,
        ]);
      } else {
        await registerLinkedDevice(me.id, label, platform);
      }
      onNotify(bn ? 'নতুন ডিভাইস যুক্ত হয়েছে!' : 'Desktop device linked!');
    } catch {
      onNotify(bn ? 'ডিভাইস যুক্ত করা যায়নি।' : 'Could not link device.');
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    try {
      if (isDemoPreview) {
        setDevices((prev) => prev.filter((d) => d.id !== deviceId));
      } else {
        await removeLinkedDevice(me.id, deviceId);
      }
      onNotify(bn ? 'ডিভাইস লগ আউট হয়েছে' : 'Device logged out');
    } catch {
      onNotify(bn ? 'ডিভাইস সরানো যায়নি।' : 'Could not remove device.');
    }
  };

  const handleBackup = async () => {
    try {
      if (isDemoPreview) {
        onSettingsUpdated({ ...settings, lastBackupAt: Date.now(), updatedAt: Date.now() });
      } else {
        const ts = await saveChatBackup(me.id, conversationIds.length);
        onSettingsUpdated({ ...settings, lastBackupAt: ts, updatedAt: ts });
      }
      onNotify(bn ? 'চ্যাট ব্যাকআপ সফল হয়েছে!' : 'Chat backup saved to database!');
    } catch {
      onNotify(bn ? 'ব্যাকআপ নেওয়া যায়নি।' : 'Backup failed.');
    }
  };

  const handleClearAllHistory = async () => {
    try {
      if (!isDemoPreview) {
        await clearAllChatHistory(me.id, conversationIds);
      }
      onNotify(bn ? 'সকল চ্যাট হিস্ট্রি পরিষ্কার হয়েছে' : 'All chat history cleared.');
    } catch {
      onNotify(bn ? 'চ্যাট হিস্ট্রি পরিষ্কার করা যায়নি।' : 'Could not clear history.');
    }
  };

  const handleDeleteAllChats = async () => {
    try {
      if (!isDemoPreview) {
        await deleteAllChatsForUser(me.id, conversationIds);
      }
      onNotify(bn ? 'সকল চ্যাট তালিকা থেকে মুছে ফেলা হয়েছে' : 'All chats deleted from your list.');
    } catch {
      onNotify(bn ? 'চ্যাট ডিলিট করা যায়নি।' : 'Could not delete chats.');
    }
  };

  const handleClaimDailyTask = async () => {
    try {
      if (isDemoPreview) {
        const dateKey = new Date().toISOString().slice(0, 10);
        onProfileUpdated({ ...me, diamonds: (me.diamonds || 0) + 15 });
        onSettingsUpdated({ ...settings, lastTaskClaimDate: dateKey, updatedAt: Date.now() });
      } else {
        const res = await claimDailyTaskDiamonds(me.id, me.diamonds || 0, 15);
        onProfileUpdated({ ...me, diamonds: res.diamonds });
        onSettingsUpdated({ ...settings, lastTaskClaimDate: res.dateKey, updatedAt: Date.now() });
      }
      onNotify(bn ? '+১৫ ডায়মন্ড যোগ হয়েছে!' : '+15 Diamonds claimed!');
    } catch {
      onNotify(bn ? 'রিওয়ার্ড নেওয়া যায়নি।' : 'Could not claim reward.');
    }
  };

  const handleCreateFamily = async (name: string) => {
    try {
      if (isDemoPreview) {
        setFamilies((prev) => [
          {
            id: `fam_${Date.now()}`,
            name,
            ownerId: me.id,
            ownerName: me.displayName,
            memberCount: 1,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
        onProfileUpdated({ ...me, familyName: name });
      } else {
        await createOrJoinFamily(me, name);
        onProfileUpdated({ ...me, familyName: name });
      }
      onNotify(bn ? 'ফ্যামিলি গ্রুপ তৈরি হয়েছে!' : 'Family group created!');
    } catch {
      onNotify(bn ? 'ফ্যামিলি তৈরি করা যায়নি।' : 'Could not create family.');
    }
  };

  const handleCreateVoiceRoom = async (title: string) => {
    try {
      if (isDemoPreview) {
        onJoinVoiceRoom('DEMO01', 'audio');
        return;
      }
      const room = await createVoiceRoom({ title, host: me });
      onNotify(bn ? 'ভয়েস রুম চালু হয়েছে!' : 'Voice room created!');
      onJoinVoiceRoom(room.roomCode, 'audio');
      onClose?.();
    } catch {
      onNotify(bn ? 'ভয়েস রুম তৈরি করা যায়নি।' : 'Could not create voice room.');
    }
  };

  const handleSetPremium = async (
    plan: 'monthly' | 'diamonds' | 'yearly',
    active: boolean,
    diamondCost: number
  ) => {
    if (active && diamondCost > 0 && (me.diamonds || 0) < diamondCost) {
      onNotify(bn ? 'পর্যাপ্ত ডায়মন্ড নেই। Task Center থেকে ডায়মন্ড নিন!' : 'Not enough Diamonds. Claim daily rewards in imo Voice!');
      return;
    }
    try {
      if (!isDemoPreview) {
        await setUserPremiumStatus(me.id, active, plan, diamondCost, me.diamonds || 0);
      }
      onProfileUpdated({
        ...me,
        premiumActive: active,
        premiumPlan: active ? plan : undefined,
        badge: active ? 'vip' : undefined,
        diamonds: active && diamondCost > 0 ? Math.max(0, (me.diamonds || 0) - diamondCost) : me.diamonds,
      });
      onNotify(active ? (bn ? 'প্রিমিয়াম ব্যাজ চালু হয়েছে!' : 'Premium badge activated!') : bn ? 'প্রিমিয়াম বন্ধ করা হয়েছে' : 'Premium disabled');
    } catch {
      onNotify(bn ? 'প্রিমিয়াম আপডেট করা যায়নি।' : 'Could not update Premium status.');
    }
  };

  const handleSelectLanguageCode = (code: string) => {
    void patchSettings({ localeCode: code });
    if (code === 'bn') {
      onChangeLanguage('bn');
    } else if (code === 'en') {
      onChangeLanguage('en');
    }
    onNotify(bn ? 'ভাষা আপডেট হয়েছে' : 'Language updated');
  };

  const handleShareTarget = async (target: 'whatsapp' | 'facebook' | 'native') => {
    const shareText = bn
      ? `imo alpha-তে আমার সাথে রিয়েল-টাইম কল ও চ্যাট করুন: ${personalInviteUrl}`
      : `Join me on imo alpha for real-time calls & chats: ${personalInviteUrl}`;
    if (target === 'whatsapp') {
      const a = document.createElement('a');
      a.href = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }
    if (target === 'facebook') {
      const a = document.createElement('a');
      a.href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(personalInviteUrl)}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'imo alpha', text: shareText, url: personalInviteUrl });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy(personalInviteUrl, bn ? 'শেয়ার লিংক' : 'Invite link');
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbMessage.trim()) return;
    setSendingFb(true);
    try {
      if (!isDemoPreview) {
        await submitFeedback(me.id, fbCategory, fbMessage);
      }
      setFbMessage('');
      onNotify(bn ? 'আপনার মতামত ডাটাবেইজে জমা হয়েছে!' : 'Feedback submitted in real time!');
    } catch {
      onNotify(bn ? 'মতামত পাঠানো যায়নি।' : 'Could not submit feedback.');
    } finally {
      setSendingFb(false);
    }
  };

  const handleBack = () => {
    if (panel === 'main') {
      onClose?.();
    } else if (SETTINGS_CHILD_PANELS.has(panel)) {
      setPanel('settings');
    } else if (panel === 'edit' || panel === 'contact_card') {
      setPanel('profile_page');
    } else {
      setPanel('main');
    }
  };

  const filteredFiles = myFiles.filter((f) => fileFilter === 'all' || f.kind === fileFilter);

  const bgMain = dark ? 'bg-[#12161A] text-slate-100' : 'bg-[#F5F7FA] text-slate-900';
  const bgCard = dark ? 'bg-[#1A2026]' : 'bg-white';
  const borderSub = dark ? 'border-slate-800' : 'border-slate-100';
  const divideSub = dark ? 'divide-slate-800' : 'divide-slate-100';
  const rowHover = dark ? 'hover:bg-white/5' : 'hover:bg-slate-50';
  const textMuted = dark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = dark
    ? 'bg-[#12161A] border-slate-700 text-white placeholder:text-slate-500'
    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400';
  const headerCls = dark
    ? 'bg-[#1A2026] border-b border-slate-800 text-white'
    : 'bg-white border-b border-slate-200 text-slate-900';

  const tokens: ThemeTokens = {
    dark,
    bn,
    bgCard,
    borderSub,
    divideSub,
    rowHover,
    textMuted,
    inputCls,
  };

  const panelTitleMap: Record<ProfilePanel, string> = {
    main: bn ? 'আমি' : 'Me',
    profile_page: me.displayName,
    edit: bn ? 'প্রোফাইল এডিট' : 'Edit Profile',
    switch: bn ? 'অ্যাকাউন্ট পরিবর্তন' : 'Switch Account',
    security: bn ? 'সিকিউরিটি ও প্রাইভেসি' : 'Security & Privacy',
    settings: bn ? 'সেটিংস' : 'Settings',
    notifications: bn ? 'নোটিফিকেশন' : 'Notifications',
    functions: bn ? 'ফাংশন' : 'Functions',
    chats_settings: bn ? 'চ্যাট সেটিংস' : 'Chats',
    storage: bn ? 'স্টোরেজ ও ডেটা' : 'Storage & Data',
    languages: bn ? 'ভাষা' : 'Languages',
    account_security: bn ? 'অ্যাকাউন্ট ও সিকিউরিটি' : 'Account & Security',
    devices: bn ? 'ডিভাইস ম্যানেজ' : 'Manage Devices',
    about: bn ? 'সম্পর্কে' : 'About',
    voice: 'imo Voice',
    premium: bn ? 'প্রিমিয়াম মেম্বার' : 'Premium Member',
    files: bn ? 'আমার ফাইল' : 'My Files',
    ibubble: 'iBubble',
    feedback: bn ? 'সহায়তা ও মতামত' : 'Help & Feedback',
    contact_card: bn ? 'কন্টাক্ট কার্ড' : 'Contact Card',
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full sm:max-w-md h-[100dvh] sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col ${bgMain}`}
        dir={settings.localeCode === 'ar' ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hidden shared avatar file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleAvatarSelected(e)}
        />

        {/* Top Header */}
        <header className={`shrink-0 h-[56px] px-2 flex items-center justify-between pt-safe ${headerCls}`}>
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              aria-label={panel === 'main' ? (bn ? 'বন্ধ করুন' : 'Close') : (bn ? 'ফিরে যান' : 'Back')}
              className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${rowHover}`}
            >
              {panel === 'main' ? <X className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
            </button>
            <h2 className="text-[17px] font-semibold truncate">{panelTitleMap[panel]}</h2>
          </div>

          <div className="flex items-center gap-0.5 pr-1">
            {panel === 'main' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void patchSettings({
                      theme: dark ? 'light' : 'dark',
                      darkModePref: dark ? 'light' : 'dark',
                    })
                  }
                  aria-label={dark ? (bn ? 'হোয়াইট মোড' : 'Light mode') : (bn ? 'ডার্ক মোড' : 'Dark mode')}
                  title={dark ? (bn ? 'হোয়াইট মোড' : 'Light mode') : (bn ? 'ডার্ক মোড' : 'Dark mode')}
                  className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${rowHover}`}
                >
                  {dark ? <Sun className="w-[21px] h-[21px]" /> : <Moon className="w-[20px] h-[20px]" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMyQrOpen(true)}
                  aria-label={bn ? 'আমার QR কোড' : 'My QR Code'}
                  title={bn ? 'আমার QR কোড' : 'My QR Code'}
                  className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${rowHover}`}
                >
                  <QrCode className="w-[21px] h-[21px]" />
                </button>
              </>
            )}

            {panel === 'profile_page' && (
              <button
                type="button"
                onClick={() => setPanel('contact_card')}
                aria-label="Contact Card"
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${rowHover}`}
              >
                <IdCard className="w-5 h-5" />
              </button>
            )}

            {panel === 'voice' && (
              <button
                type="button"
                onClick={() => setPanel('settings')}
                aria-label="Settings"
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${rowHover}`}
              >
                <Settings className="w-5 h-5" />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto imo-scroll min-h-0 pb-safe">
          {/* --- 1. ME HOME (Screenshot 045700) --- */}
          {panel === 'main' && (
            <div className="pb-6">
              <div className={`${bgCard} px-4 py-4 flex items-center gap-3.5 border-b ${borderSub}`}>
                <div className="relative shrink-0">
                  <Avatar
                    name={me.displayName}
                    color={me.avatarColor}
                    imageUrl={me.avatarUrl}
                    size="lg"
                    className={activeFrame?.ringClass || ''}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    aria-label={bn ? 'ছবি পরিবর্তন করুন' : 'Change profile photo'}
                    className={`absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full border-2 flex items-center justify-center shadow cursor-pointer ${
                      dark
                        ? 'bg-[#2C343D] border-[#1A2026] text-white'
                        : 'bg-slate-900 border-white text-white'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setPanel('profile_page')}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-[17px] font-semibold truncate">{me.displayName}</p>
                    {(me.badge || me.premiumActive) && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase shrink-0">
                        {me.premiumActive ? 'VIP' : me.badge?.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <p className={`mt-1 text-[12.5px] font-mono truncate ${textMuted}`}>
                    imo ID: {imoId}
                  </p>
                  <div className={`mt-0.5 flex items-center gap-1.5 text-[12.5px] ${textMuted}`}>
                    <span className="tabular-nums truncate">Phone: {me.phone}</span>
                    {me.verified !== false && (
                      <BadgeCheck className="w-4 h-4 text-[#1E96FC] shrink-0" />
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPanel('profile_page')}
                  aria-label="Open Profile"
                  className={`p-1 rounded-full cursor-pointer ${textMuted}`}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              {/* Card 1: Switch Account */}
              <div className={`mt-2.5 ${bgCard} border-y ${borderSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('switch')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <ArrowLeftRight className="w-5 h-5 text-[#1E96FC] shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'অ্যাকাউন্ট পরিবর্তন' : 'Switch Account'}
                  </span>
                  <span className="min-w-[24px] h-[20px] px-1.5 rounded-full bg-[#3FD24D] text-[#052E16] text-[11px] font-bold tabular-nums inline-flex items-center justify-center">
                    {Math.max(1, savedAccounts.length)}
                  </span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>
              </div>

              {/* Card 2: Security & Privacy, Settings */}
              <div className={`mt-2.5 ${bgCard} border-y ${borderSub} divide-y ${divideSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('security')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <ShieldCheck className="w-5 h-5 text-[#1E96FC] shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'সিকিউরিটি ও প্রাইভেসি' : 'Security & Privacy'}
                  </span>
                  {settings.appLockEnabled && (
                    <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  )}
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setPanel('settings')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <Settings className="w-5 h-5 text-[#1E96FC] shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'সেটিংস' : 'Settings'}
                  </span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>
              </div>

              {/* Card 3: imo Voice, Premium, My Files */}
              <div className={`mt-2.5 ${bgCard} border-y ${borderSub} divide-y ${divideSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('voice')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <Radio className="w-5 h-5 text-[#1E96FC] shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">imo Voice</span>
                  <span className="flex items-center -space-x-1.5 mr-1" aria-hidden="true">
                    <span className="w-5 h-5 rounded-full bg-slate-700 text-amber-300 flex items-center justify-center ring-1 ring-white">
                      <Shield className="w-3 h-3" />
                    </span>
                    <span className="w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center ring-1 ring-white">
                      <Award className="w-3 h-3" />
                    </span>
                    <span className="w-5 h-5 rounded-full bg-amber-400 text-amber-950 flex items-center justify-center ring-1 ring-white">
                      <Crown className="w-3 h-3" />
                    </span>
                    <span className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center ring-1 ring-white">
                      <Mic className="w-3 h-3" />
                    </span>
                  </span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setPanel('premium')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <Crown className="w-5 h-5 text-amber-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">Premium</span>
                  {me.premiumActive && (
                    <span className="text-[11px] font-bold text-amber-600">Active</span>
                  )}
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setPanel('files')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <Folder className="w-5 h-5 text-amber-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'আমার ফাইল' : 'My Files'}
                  </span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>
              </div>

              {/* Card 4: iBubble, Share imo, Help & Feedback */}
              <div className={`mt-2.5 ${bgCard} border-y ${borderSub} divide-y ${divideSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('ibubble')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <Circle className="w-5 h-5 text-orange-500 shrink-0" strokeWidth={2.5} />
                  <span className="flex-1 text-[15px] font-medium">iBubble</span>
                  <span className={`text-xs ${settings.iBubbleEnabled ? 'text-emerald-500 font-medium' : textMuted}`}>
                    {settings.iBubbleEnabled ? (bn ? 'চালু' : 'On') : (bn ? 'বন্ধ' : 'Off')}
                  </span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setShareSheetOpen(true)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <Forward className="w-5 h-5 text-[#1E96FC] shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">Share imo</span>
                  <span className={`text-xs ${textMuted}`}>Share imo</span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setPanel('feedback')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition-colors ${rowHover}`}
                >
                  <MessageSquareText className="w-5 h-5 text-[#1E96FC] shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'সহায়তা ও মতামত' : 'Help & Feedback'}
                  </span>
                  <span className={`text-xs ${textMuted}`}>Get imo for Free</span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${textMuted}`} />
                </button>
              </div>
            </div>
          )}

          {/* --- 2. PROFILE PAGE (Screenshot 050025) --- */}
          {panel === 'profile_page' && (
            <ProfilePageScreen
              me={me}
              tokens={tokens}
              unreadCount={unreadCount}
              voiceRooms={voiceRooms}
              stories={stories}
              onPickAvatar={() => fileInputRef.current?.click()}
              onOpenEdit={() => setPanel('edit')}
              onOpenShare={() => setPanel('contact_card')}
              onOpenVoiceRoom={(code) => {
                onJoinVoiceRoom(code, 'audio');
                onClose?.();
              }}
              onCreateVoiceRoom={() => setPanel('voice')}
              onPostStory={handlePostStory}
              onDeleteStory={handleDeleteStory}
              onCopy={(t, l) => void handleCopy(t, l)}
            />
          )}

          {/* --- 3. EDIT PROFILE (Screenshot 050042) --- */}
          {panel === 'edit' && (
            <EditProfileScreen
              me={me}
              tokens={tokens}
              onPickAvatar={() => fileInputRef.current?.click()}
              onSaveExtras={handleSaveProfileExtras}
              onOpenPrivacy={() => setPanel('security')}
            />
          )}

          {/* --- 4. SETTINGS 3-CARD MENU (Screenshot 050111) --- */}
          {panel === 'settings' && (
            <div className="p-4 space-y-3">
              {/* Card 1 */}
              <div className={`${bgCard} rounded-2xl border ${borderSub} divide-y ${divideSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('notifications')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <Bell className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'নোটিফিকেশন' : 'Notifications'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('functions')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <LayoutGrid className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'ফাংশন' : 'Functions'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('chats_settings')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <MessageCircle className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'চ্যাট' : 'Chats'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('storage')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <PieChart className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'স্টোরেজ ও ডেটা' : 'Storage & Data'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('languages')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <Globe className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'ভাষা' : 'Language'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
              </div>

              {/* Card 2 */}
              <div className={`${bgCard} rounded-2xl border ${borderSub} divide-y ${divideSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('account_security')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <ShieldCheck className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'অ্যাকাউন্ট ও সিকিউরিটি' : 'Account & Security'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('devices')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <Smartphone className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'ডিভাইস ম্যানেজ' : 'Manage Devices'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
              </div>

              {/* Card 3 */}
              <div className={`${bgCard} rounded-2xl border ${borderSub}`}>
                <button
                  type="button"
                  onClick={() => setPanel('about')}
                  className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer ${rowHover}`}
                >
                  <Info className="w-5 h-5 text-slate-500 shrink-0" />
                  <span className="flex-1 text-[15px] font-medium">
                    {bn ? 'সম্পর্কে' : 'About'}
                  </span>
                  <ChevronRight className={`w-4 h-4 ${textMuted}`} />
                </button>
              </div>
            </div>
          )}

          {/* --- 5. NOTIFICATIONS (Screenshot 050128) --- */}
          {panel === 'notifications' && (
            <NotificationsScreen
              settings={settings}
              tokens={tokens}
              onPatch={(p) => void patchSettings(p)}
            />
          )}

          {/* --- 6. FUNCTIONS (Screenshot 050153) --- */}
          {panel === 'functions' && (
            <FunctionsScreen
              settings={settings}
              tokens={tokens}
              onPatch={(p) => void patchSettings(p)}
            />
          )}

          {/* --- 7. CHATS SETTINGS (Screenshot 050224) --- */}
          {panel === 'chats_settings' && (
            <ChatsSettingsScreen
              me={me}
              settings={settings}
              tokens={tokens}
              contactsCount={contactsCount}
              filesCount={myFiles.length}
              onPatch={(p) => void patchSettings(p)}
              onBackup={handleBackup}
              onClearHistory={handleClearAllHistory}
              onDeleteAllChats={handleDeleteAllChats}
              onNotify={onNotify}
            />
          )}

          {/* --- 8. STORAGE & DATA --- */}
          {panel === 'storage' && (
            <StorageDataScreen
              myFiles={myFiles}
              settings={settings}
              tokens={tokens}
              onPatch={(p) => void patchSettings(p)}
              onClearCache={() => {
                try {
                  localStorage.removeItem('imo_alpha_own_story');
                } catch {
                  // ignore
                }
                onNotify(bn ? 'ক্যাশ পরিষ্কার হয়েছে!' : 'Local cache cleared!');
              }}
            />
          )}

          {/* --- 9. LANGUAGES (Screenshot 050240) --- */}
          {panel === 'languages' && (
            <LanguagesScreen
              selectedCode={settings.localeCode || language}
              tokens={tokens}
              onSelect={handleSelectLanguageCode}
            />
          )}

          {/* --- 10. ACCOUNT & SECURITY (Screenshot 050304) --- */}
          {panel === 'account_security' && (
            <AccountSecurityScreen
              me={me}
              settings={settings}
              tokens={tokens}
              onPatch={(p) => void patchSettings(p)}
              onSavePin={handleSavePin}
              onSaveEmail={(email) => handleSaveProfileExtras({ email })}
              onChangePhone={handleChangePhone}
              onLogout={onSignOut}
              onDeleteAccount={handleDeleteAccount}
            />
          )}

          {/* --- 11. MANAGE DEVICES (Screenshot 050338) --- */}
          {panel === 'devices' && (
            <ManageDevicesScreen
              devices={devices}
              settings={settings}
              tokens={tokens}
              onPatch={(p) => void patchSettings(p)}
              onLinkDevice={handleLinkDevice}
              onRemoveDevice={handleRemoveDevice}
            />
          )}

          {/* --- 12. ABOUT (Screenshot 050349) --- */}
          {panel === 'about' && <AboutScreen tokens={tokens} onNotify={onNotify} />}

          {/* --- 13. IMO VOICE HUB (Screenshot 050411) --- */}
          {panel === 'voice' && (
            <VoiceHubScreen
              me={me}
              settings={settings}
              tokens={tokens}
              filesCount={myFiles.length}
              voiceRooms={voiceRooms}
              families={families}
              rankUsers={rankUsers}
              onClaimDailyTask={handleClaimDailyTask}
              onCreateFamily={handleCreateFamily}
              onSelectDecoration={(frameId) => handleSaveProfileExtras({ decorationFrame: frameId })}
              onJoinRoom={(code) => {
                onJoinVoiceRoom(code, 'audio');
                onClose?.();
              }}
              onCreateRoom={handleCreateVoiceRoom}
              onDeleteRoom={async (id) => {
                if (!isDemoPreview) await deleteVoiceRoom(id);
              }}
            />
          )}

          {/* --- 14. PREMIUM MEMBER (Screenshot 050434) --- */}
          {panel === 'premium' && (
            <PremiumScreen
              me={me}
              tokens={tokens}
              onSetPremium={handleSetPremium}
            />
          )}

          {/* --- 15. CONTACT CARD (Screenshot 050450) --- */}
          {panel === 'contact_card' && (
            <ContactCardScreen
              me={me}
              tokens={tokens}
              onOpenPremium={() => setPanel('premium')}
              onCopy={(t, l) => void handleCopy(t, l)}
              onShareLink={(target) => void handleShareTarget(target)}
            />
          )}

          {/* --- SWITCH ACCOUNT PANEL --- */}
          {panel === 'switch' && (
            <div className="p-4 space-y-3">
              <div className={`${bgCard} rounded-2xl border ${borderSub} divide-y ${divideSub} overflow-hidden`}>
                {(savedAccounts.length > 0
                  ? savedAccounts
                  : [
                      {
                        id: me.id,
                        phone: me.phone,
                        displayName: me.displayName,
                        avatarColor: me.avatarColor,
                        avatarUrl: me.avatarUrl,
                        verified: me.verified,
                        lastUsedAt: Date.now(),
                      },
                    ]
                ).map((acc) => {
                  const isCurrent = acc.id === me.id;
                  return (
                    <div key={acc.id} className="px-3.5 py-3 flex items-center gap-3">
                      <Avatar
                        name={acc.displayName}
                        color={acc.avatarColor}
                        imageUrl={acc.avatarUrl}
                        size="md"
                      />
                      <button
                        type="button"
                        disabled={isCurrent || switchingId === acc.id}
                        onClick={async () => {
                          setSwitchingId(acc.id);
                          try {
                            await onSwitchAccount(acc);
                            setPanel('main');
                          } finally {
                            setSwitchingId(null);
                          }
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer disabled:cursor-default"
                      >
                        <p className="text-sm font-semibold truncate">{acc.displayName}</p>
                        <p className={`text-xs font-mono truncate ${textMuted}`}>{acc.phone}</p>
                      </button>
                      {isCurrent ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-semibold">
                          {bn ? 'সক্রিয়' : 'Active'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRemoveSavedAccount(acc.id)}
                          aria-label={bn ? 'সরিয়ে ফেলুন' : 'Remove'}
                          className="p-2 rounded-full text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onAddAnotherAccount}
                className="w-full min-h-[44px] rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{bn ? 'নতুন অ্যাকাউন্ট যোগ করুন (OTP)' : 'Add Account (OTP Login)'}</span>
              </button>
            </div>
          )}

          {/* --- SECURITY & PRIVACY PANEL --- */}
          {panel === 'security' && (
            <div className="p-4 space-y-3">
              <div className={`${bgCard} rounded-2xl border ${borderSub} divide-y ${divideSub}`}>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">
                      {bn ? 'Last Seen ও অনলাইন স্ট্যাটাস' : 'Last Seen & Online'}
                    </p>
                    <p className={`text-xs ${textMuted}`}>
                      {bn ? 'কে আপনার স্ট্যাটাস দেখবে' : 'Who can see your activity'}
                    </p>
                  </div>
                  <select
                    value={settings.lastSeenVisibility}
                    onChange={(e) =>
                      void patchSettings({ lastSeenVisibility: e.target.value as PrivacyVisibility })
                    }
                    className={`h-9 px-2.5 rounded-lg border text-xs ${inputCls}`}
                  >
                    <option value="everyone">{bn ? 'সবাই' : 'Everyone'}</option>
                    <option value="contacts">{bn ? 'কন্টাক্ট' : 'Contacts'}</option>
                    <option value="nobody">{bn ? 'কেউ না' : 'Nobody'}</option>
                  </select>
                </div>

                <SubToggleRow
                  label={bn ? 'রিড রিসিপ্ট (Seen)' : 'Read Receipts'}
                  description={bn ? 'মেসেজ পড়ার টিক দেখাবে' : 'Show read checkmarks'}
                  checked={settings.readReceipts}
                  onToggle={() => void patchSettings({ readReceipts: !settings.readReceipts })}
                  tokens={tokens}
                />

                <SubToggleRow
                  label={bn ? 'স্ক্রিনশট সুরক্ষা' : 'Screenshot Guard'}
                  description={bn ? 'সংবেদনশীল স্ক্রিনে অতিরিক্ত সতর্কতা' : 'Extra privacy warning in chats'}
                  checked={settings.screenshotGuard}
                  onToggle={() => void patchSettings({ screenshotGuard: !settings.screenshotGuard })}
                  tokens={tokens}
                />

                <SubToggleRow
                  label={bn ? 'রিংটোন ও মেসেজ সাউন্ড' : 'Ringtone & Sounds'}
                  checked={soundEnabled}
                  onToggle={() => {
                    onToggleSound();
                    void patchSettings({ soundEnabled: !soundEnabled });
                  }}
                  tokens={tokens}
                />
              </div>

              <button
                type="button"
                onClick={() => setPanel('account_security')}
                className={`w-full ${bgCard} rounded-2xl border ${borderSub} px-4 py-3.5 flex items-center gap-3 text-left cursor-pointer ${rowHover}`}
              >
                <Lock className="w-4 h-4 text-[#1E96FC]" />
                <span className="flex-1 text-sm font-medium">
                  {bn ? 'পাসকোড, ইমেইল ও অ্যাকাউন্ট নিরাপত্তা' : 'Passcode, Email & Account Safety'}
                </span>
                <ChevronRight className={`w-4 h-4 ${textMuted}`} />
              </button>

              {/* Blocked Users */}
              <div className={`${bgCard} rounded-2xl border ${borderSub} p-3.5 space-y-2`}>
                <div className="flex items-center gap-2">
                  <UserX className="w-4 h-4 text-slate-500" />
                  <h3 className="text-sm font-semibold">
                    {bn ? 'ব্লক তালিকা' : 'Blocked Users'} ({blockedUsers.length})
                  </h3>
                </div>
                {blockedUsers.length === 0 ? (
                  <p className={`text-xs ${textMuted}`}>
                    {bn ? 'কোনো ব্লক করা ইউজার নেই।' : 'No blocked users.'}
                  </p>
                ) : (
                  <div className={`divide-y ${divideSub}`}>
                    {blockedUsers.map((b) => (
                      <div key={b.id} className="py-2 flex items-center gap-2.5">
                        <Avatar name={b.displayName} color={b.avatarColor} size="xs" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">{b.displayName}</p>
                          <p className={`text-[11px] font-mono truncate ${textMuted}`}>{b.phone}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void unblockUser(me.id, b.id)}
                          className="text-xs font-semibold text-[#1E96FC] px-2.5 py-1 rounded-lg hover:bg-sky-50 cursor-pointer"
                        >
                          {bn ? 'আনব্লক' : 'Unblock'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* --- MY FILES PANEL --- */}
          {panel === 'files' && (
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    ['all', bn ? 'সব' : 'All'],
                    ['file', bn ? 'ফাইল' : 'Files'],
                    ['image', bn ? 'ছবি' : 'Photos'],
                    ['voice', bn ? 'ভয়েস' : 'Voice'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFileFilter(key)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer ${
                      fileFilter === key
                        ? 'bg-[#1E96FC] text-white'
                        : dark
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredFiles.length === 0 ? (
                <div className={`${bgCard} rounded-2xl border ${borderSub} p-8 text-center space-y-2`}>
                  <Folder className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-medium">{bn ? 'কোনো ফাইল পাওয়া যায়নি' : 'No files yet'}</p>
                  <p className={`text-xs ${textMuted}`}>
                    {bn
                      ? 'চ্যাটে পাঠানো ছবি, ভয়েস ও ফাইলগুলো এখানে রিয়েল-টাইমে জমা হবে।'
                      : 'Photos, voice notes, and files shared in your chats appear here in real time.'}
                  </p>
                </div>
              ) : (
                <div className={`${bgCard} rounded-2xl border ${borderSub} divide-y ${divideSub}`}>
                  {filteredFiles.map((file) => (
                    <div key={`${file.conversationId}_${file.id}`} className="p-3 flex items-center gap-3">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          file.kind === 'image'
                            ? 'bg-sky-50 text-[#1E96FC]'
                            : file.kind === 'voice'
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-amber-50 text-amber-600'
                        }`}
                      >
                        {file.kind === 'image' ? (
                          <ImageIcon className="w-5 h-5" />
                        ) : file.kind === 'voice' ? (
                          <Mic className="w-5 h-5" />
                        ) : (
                          <Folder className="w-5 h-5" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold truncate">{file.fileName}</p>
                        <p className={`text-[11px] truncate ${textMuted}`}>
                          {formatBytesCompact(file.fileSize) || file.kind} ·{' '}
                          {formatShortDate(file.createdAt, bn ? 'আজ' : 'Today', bn ? 'গতকাল' : 'Yesterday')}
                        </p>
                      </div>
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={file.fileName}
                        aria-label={bn ? 'ডাউনলোড' : 'Download'}
                        className="p-2 rounded-lg hover:bg-sky-50 text-[#1E96FC]"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          if (file.senderId === me.id) {
                            void deleteMessageForEveryone(file.conversationId, file.id, me.id);
                          } else {
                            void deleteMessageForMe(file.conversationId, file.id, me.id);
                          }
                          onNotify(bn ? 'ফাইল ডিলিট হয়েছে' : 'File removed');
                        }}
                        aria-label={bn ? 'ডিলিট' : 'Delete'}
                        className="p-2 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* --- iBUBBLE PANEL --- */}
          {panel === 'ibubble' && (
            <div className="p-4 space-y-4">
              <div className={`${bgCard} rounded-2xl border ${borderSub} p-5 text-center space-y-3`}>
                <div className="w-16 h-16 rounded-full bg-orange-50 text-orange-500 flex items-center justify-center mx-auto">
                  <Circle className="w-9 h-9" strokeWidth={2.5} />
                </div>
                <h3 className="text-base font-semibold">iBubble</h3>
                <p className={`text-xs leading-relaxed ${textMuted}`}>
                  {bn
                    ? 'চালু থাকলে অ্যাপের ভেতরে একটি ভাসমান বাবল থাকবে যা দিয়ে দ্রুত সর্বশেষ চ্যাটে ফিরে যেতে পারবেন।'
                    : 'Keep a quick-access floating chat bubble on screen to jump straight back into your latest conversation.'}
                </p>
                <div className={`rounded-xl border ${borderSub} overflow-hidden text-left`}>
                  <SubToggleRow
                    label={bn ? 'iBubble চালু করুন' : 'Enable iBubble'}
                    checked={settings.iBubbleEnabled}
                    onToggle={() =>
                      void patchSettings({ iBubbleEnabled: !settings.iBubbleEnabled })
                    }
                    tokens={tokens}
                  />
                </div>
              </div>
            </div>
          )}

          {/* --- HELP & FEEDBACK PANEL --- */}
          {panel === 'feedback' && (
            <div className="p-4 space-y-4">
              <div className={`${bgCard} rounded-2xl border ${borderSub} p-4 flex items-center justify-between gap-3`}>
                <div>
                  <p className="text-sm font-semibold">Get imo for Free</p>
                  <p className={`text-xs ${textMuted}`}>
                    {bn ? 'বন্ধুদের সাথে অ্যাপ লিংক শেয়ার করুন' : 'Share your direct call & chat link'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareSheetOpen(true)}
                  className="min-h-[36px] px-3 rounded-xl bg-[#1E96FC] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{bn ? 'শেয়ার' : 'Share'}</span>
                </button>
              </div>

              <form
                onSubmit={(e) => void handleSubmitFeedback(e)}
                className={`${bgCard} rounded-2xl border ${borderSub} p-4 space-y-3`}
              >
                <h3 className="text-sm font-semibold">
                  {bn ? 'মতামত বা সমস্যা জানান' : 'Submit Feedback'}
                </h3>
                <select
                  value={fbCategory}
                  onChange={(e) => setFbCategory(e.target.value as FeedbackEntry['category'])}
                  className={`w-full h-10 px-3 rounded-xl border text-xs ${inputCls}`}
                >
                  <option value="bug">{bn ? 'বাগ / সমস্যা' : 'Bug Report'}</option>
                  <option value="feature">{bn ? 'নতুন ফিচার' : 'Feature Request'}</option>
                  <option value="account">{bn ? 'অ্যাকাউন্ট / OTP' : 'Account / OTP'}</option>
                  <option value="other">{bn ? 'অন্যান্য' : 'Other'}</option>
                </select>
                <textarea
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder={bn ? 'বিস্তারিত লিখুন...' : 'Describe your feedback or issue...'}
                  className={`w-full p-3 rounded-xl border text-sm focus:border-[#1E96FC] focus:outline-none ${inputCls}`}
                />
                <button
                  type="submit"
                  disabled={sendingFb || !fbMessage.trim()}
                  className="w-full min-h-[42px] rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {sendingFb ? (bn ? 'পাঠানো হচ্ছে...' : 'Sending...') : (bn ? 'সাবমিট করুন' : 'Send Feedback')}
                </button>
              </form>

              {feedbackList.length > 0 && (
                <div className={`${bgCard} rounded-2xl border ${borderSub} p-3.5 space-y-2`}>
                  <p className={`text-xs font-semibold ${textMuted}`}>
                    {bn ? 'আপনার পাঠানো মতামত' : 'Recent Submissions'}
                  </p>
                  <div className={`divide-y ${divideSub}`}>
                    {feedbackList.slice(0, 5).map((fb) => (
                      <div key={fb.id} className="py-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold uppercase text-[#1E96FC]">{fb.category}</span>
                          <span className="text-emerald-600 font-medium">{fb.status}</span>
                        </div>
                        <p className="mt-0.5 text-xs">{fb.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {shareSheetOpen && (
        <ShareImoSheet
          inviteUrl={personalInviteUrl}
          tokens={tokens}
          onClose={() => setShareSheetOpen(false)}
          onCopy={(t, l) => void handleCopy(t, l)}
        />
      )}

      <MyQrCodeScreen
        open={myQrOpen}
        me={me}
        language={language}
        dark={dark}
        isDemoPreview={isDemoPreview}
        onClose={() => setMyQrOpen(false)}
        onOpenLiveQr={() => {
          setMyQrOpen(false);
          setQrOpen(true);
        }}
        onNotify={onNotify}
      />

      <LiveQrModal open={qrOpen} language={language} onClose={() => setQrOpen(false)} />
    </div>
  );
}
