import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import type {
  CallRecord,
  ChannelItem,
  ContactEntry,
  GroupItem,
  Language,
  UserProfile,
} from '../../shared/types';
import { formatDuration, formatShortDate } from '../lib/api';
import {
  getNativeContactsPermissionStatus,
  isNativeAndroidCapacitor,
  openNativeAppSettings,
  readNativeDeviceContacts,
  requestNativeContactsPermission,
} from '../lib/capacitorScreenBridge';
import {
  createChannel,
  createGroup,
  lookupUserByPhone,
  subscribeChannels,
  subscribeGroups,
  toggleFollowChannel,
} from '../lib/firestoreStore';
import {
  dedupePhoneBookEntries,
  parseVCardText,
  type PhoneBookEntry,
} from '../lib/phoneContacts';
import { Avatar } from './Avatar';

interface MatchedPhoneContact {
  entry: PhoneBookEntry;
  registeredUser: UserProfile | null;
}

interface PhoneContactsPanelProps {
  me: UserProfile;
  language: Language;
  contacts: ContactEntry[];
  calls?: CallRecord[];
  onlineIds: Set<string>;
  searchQuery: string;
  isDemoPreview?: boolean;
  onAddByNumber: () => void;
  onOpenChat: (peer: UserProfile) => void;
  onStartCall: (peer: UserProfile, type: 'audio' | 'video') => void;
  onSaveMatchedContact: (peer: UserProfile, savedName?: string) => Promise<void>;
  onNotify?: (msg: string) => void;
}

const STORAGE_CONTACTS_PERM = 'imo_alpha_contacts_perm';
const STORAGE_PHONEBOOK_CACHE = 'imo_alpha_phonebook_cache';

type ContactsPickerNavigator = Navigator & {
  contacts?: {
    select: (
      props: string[],
      opts?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
};

type AndroidContactsWindow = Window & {
  AndroidContactsBridge?: {
    hasPermission?: () => boolean;
    requestPermission?: () => boolean | Promise<boolean>;
    getContacts?: () => string | Array<{ name?: string; phone?: string }>;
  };
};

export function PhoneContactsPanel({
  me,
  language,
  contacts,
  calls = [],
  onlineIds,
  searchQuery,
  isDemoPreview = false,
  onAddByNumber,
  onOpenChat,
  onStartCall,
  onSaveMatchedContact,
  onNotify,
}: PhoneContactsPanelProps) {
  const bn = language === 'bn';
  const [subView, setSubView] = useState<'main' | 'call_history' | 'groups' | 'channels' | 'new_group'>('main');
  const [sortMode, setSortMode] = useState<'status' | 'name'>('status');

  // Groups & Channels real RTDB state
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedGroupPeers, setSelectedGroupPeers] = useState<string[]>([]);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [creating, setCreating] = useState(false);

  // Phonebook sync state
  const isNativeAndroid = isNativeAndroidCapacitor();
  const [permissionGranted, setPermissionGranted] = useState<boolean>(() => {
    if (isNativeAndroidCapacitor()) return false;
    try {
      return localStorage.getItem(STORAGE_CONTACTS_PERM) === 'granted';
    } catch {
      return false;
    }
  });
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [phoneBook, setPhoneBook] = useState<PhoneBookEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PHONEBOOK_CACHE);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as PhoneBookEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [matched, setMatched] = useState<MatchedPhoneContact[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState('');
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const matchRunIdRef = useRef(0);
  const lastAutoMatchedRef = useRef(false);

  useEffect(() => {
    if (isDemoPreview) return;
    if (subView === 'groups' || subView === 'new_group') {
      return subscribeGroups(setGroups);
    }
    if (subView === 'channels') {
      return subscribeChannels(setChannels);
    }
    return undefined;
  }, [subView, isDemoPreview]);

  const matchEntriesAgainstDatabase = useCallback(
    async (entries: PhoneBookEntry[]) => {
      const runId = ++matchRunIdRef.current;
      if (entries.length === 0) {
        setMatched([]);
        return;
      }
      // Immediately show saved phonebook entries so the list is never blank while verifying
      setMatched((prev) => {
        const prevMap = new Map(prev.map((m) => [m.entry.digits, m.registeredUser]));
        return entries.map((entry) => ({
          entry,
          registeredUser: prevMap.get(entry.digits) ?? null,
        }));
      });

      setSyncing(true);
      try {
        const target = entries.slice(0, 500);
        const results: MatchedPhoneContact[] = entries.map((entry) => ({
          entry,
          registeredUser: null,
        }));
        const chunkSize = 8;
        for (let i = 0; i < target.length; i += chunkSize) {
          if (matchRunIdRef.current !== runId) return;
          const slice = target.slice(i, i + chunkSize);
          const resolved = await Promise.all(
            slice.map(async (entry) => {
              try {
                const found = await lookupUserByPhone(entry.phone);
                return found && found.id !== me.id ? found : null;
              } catch {
                return null;
              }
            })
          );
          resolved.forEach((user, idx) => {
            results[i + idx] = { entry: target[i + idx], registeredUser: user };
          });
        }
        if (matchRunIdRef.current !== runId) return;
        results.sort((a, b) => {
          if (a.registeredUser && !b.registeredUser) return -1;
          if (!a.registeredUser && b.registeredUser) return 1;
          return a.entry.name.localeCompare(b.entry.name);
        });
        setMatched(results);
      } finally {
        if (matchRunIdRef.current === runId) {
          setSyncing(false);
        }
      }
    },
    [me.id]
  );

  const persistPhoneBook = useCallback(
    (entries: PhoneBookEntry[]) => {
      const clean = dedupePhoneBookEntries(entries);
      setPhoneBook(clean);
      try {
        localStorage.setItem(STORAGE_PHONEBOOK_CACHE, JSON.stringify(clean.slice(0, 500)));
      } catch {
        // ignore quota errors
      }
      void matchEntriesAgainstDatabase(clean);
    },
    [matchEntriesAgainstDatabase]
  );

  const syncNativeDeviceContacts = useCallback(
    async (showEmptyNotice = false) => {
      setSyncing(true);
      try {
        const res = await readNativeDeviceContacts();
        if (!res.granted) {
          setPermissionGranted(false);
          setSyncing(false);
          return false;
        }
        setPermissionGranted(true);
        setPermissionDenied(false);
        try {
          localStorage.setItem(STORAGE_CONTACTS_PERM, 'granted');
        } catch {
          // ignore
        }
        if (res.contacts.length > 0) {
          persistPhoneBook(res.contacts);
          setNotice(
            bn
              ? `${res.contacts.length}টি ফোনবুক নম্বর সিঙ্ক হয়েছে।`
              : `Synced ${res.contacts.length} phonebook contacts.`
          );
        } else {
          persistPhoneBook([]);
          if (showEmptyNotice) {
            setNotice(
              bn
                ? 'ফোনবুকে কোনো সেভ থাকা নম্বর পাওয়া যায়নি।'
                : 'No saved phone numbers found on this device.'
            );
          }
        }
        return true;
      } catch {
        setNotice(
          bn
            ? 'ফোনবুক কন্টাক্ট পড়তে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
            : 'Could not read phone contacts. Please try again.'
        );
        return false;
      } finally {
        setSyncing(false);
      }
    },
    [bn, persistPhoneBook]
  );

  // Check real OS Contacts permission on mount and whenever returning from Android Settings
  useEffect(() => {
    if (!isNativeAndroid) return;
    let active = true;
    const checkAndSync = async () => {
      const status = await getNativeContactsPermissionStatus();
      if (!active) return;
      if (status.granted) {
        setPermissionGranted(true);
        setPermissionDenied(false);
        await syncNativeDeviceContacts(false);
      } else {
        setPermissionGranted(false);
        setPermissionDenied(status.state === 'denied');
        try {
          localStorage.removeItem(STORAGE_CONTACTS_PERM);
        } catch {
          // ignore
        }
      }
    };
    void checkAndSync();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void checkAndSync();
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [isNativeAndroid, syncNativeDeviceContacts]);

  // Web fallback: run match once for cached phonebook when already granted
  useEffect(() => {
    if (isNativeAndroid || lastAutoMatchedRef.current) return;
    if (permissionGranted && phoneBook.length > 0) {
      lastAutoMatchedRef.current = true;
      void matchEntriesAgainstDatabase(phoneBook);
    }
  }, [isNativeAndroid, matchEntriesAgainstDatabase, permissionGranted, phoneBook]);

  const handleOpenSettings = async () => {
    const opened = await openNativeAppSettings();
    if (!opened) {
      setNotice(
        bn
          ? 'ফোনের Settings → Apps → imo alpha → Permissions → Contacts চালু করুন।'
          : 'Open Settings → Apps → imo alpha → Permissions → Contacts to enable access.'
      );
    }
  };

  const handleEnableContactsPermission = async () => {
    setNotice('');
    if (isNativeAndroid) {
      const status = await requestNativeContactsPermission();
      if (status.granted) {
        setPermissionGranted(true);
        setPermissionDenied(false);
        await syncNativeDeviceContacts(true);
        return;
      }
      setPermissionGranted(false);
      setPermissionDenied(true);
      setNotice(
        bn
          ? 'কন্টাক্ট পারমিশন বন্ধ আছে। নিচের "সেটিংস খুলুন" বাটনে চাপ দিয়ে Contacts অনুমতি চালু করুন।'
          : 'Contacts permission is off. Tap "Open Settings" below to enable Contacts access.'
      );
      return;
    }

    try {
      localStorage.setItem(STORAGE_CONTACTS_PERM, 'granted');
    } catch {
      // ignore
    }
    setPermissionGranted(true);
    const w = window as AndroidContactsWindow;
    if (w.AndroidContactsBridge) {
      try {
        if (typeof w.AndroidContactsBridge.requestPermission === 'function') {
          await w.AndroidContactsBridge.requestPermission();
        }
        const raw = w.AndroidContactsBridge.getContacts?.();
        const parsed =
          typeof raw === 'string'
            ? (JSON.parse(raw) as Array<{ name?: string; phone?: string }>)
            : Array.isArray(raw)
              ? raw
              : [];
        if (parsed.length > 0) {
          persistPhoneBook(
            parsed.map((item, idx) => ({
              id: `native_${idx}`,
              name: item.name || item.phone || '',
              phone: item.phone || '',
              digits: (item.phone || '').replace(/\D/g, ''),
            }))
          );
          return;
        }
      } catch {
        // fallback to Web Contact Picker
      }
    }
    await handlePickFromDevice();
  };

  const handlePickFromDevice = async () => {
    setNotice('');
    if (isNativeAndroid) {
      const status = await getNativeContactsPermissionStatus();
      if (!status.granted) {
        setPermissionGranted(false);
        setPermissionDenied(status.state === 'denied');
        await handleEnableContactsPermission();
        return;
      }
      await syncNativeDeviceContacts(true);
      return;
    }

    const nav = navigator as ContactsPickerNavigator;
    if (nav.contacts && typeof nav.contacts.select === 'function') {
      try {
        const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
        const entries: PhoneBookEntry[] = [];
        picked.forEach((p, idx) => {
          const name = p.name?.[0] || '';
          (p.tel || []).forEach((tel, tIdx) => {
            entries.push({
              id: `pick_${idx}_${tIdx}`,
              name: name || tel,
              phone: tel,
              digits: tel.replace(/\D/g, ''),
            });
          });
        });
        if (entries.length > 0) {
          persistPhoneBook([...phoneBook, ...entries]);
          setNotice(bn ? `${entries.length}টি কন্টাক্ট সিঙ্ক হয়েছে।` : `Synced ${entries.length} contacts.`);
        }
        return;
      } catch {
        // cancelled or unavailable
      }
    }
    setNotice(
      bn
        ? 'আপনার ফোনের কন্টাক্টস থেকে .vcf ফাইল ইম্পোর্ট করুন অথবা New Contacts দিয়ে নম্বর যোগ করুন।'
        : 'Import a .vcf file from your phone contacts or tap New Contacts to add a number.'
    );
  };

  const handleVcfChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const entries = parseVCardText(text);
      if (entries.length === 0) {
        setNotice(bn ? 'এই ফাইলে কোনো ভ্যালিড ফোন নম্বর পাওয়া যায়নি।' : 'No valid phone numbers found in this file.');
        return;
      }
      persistPhoneBook([...phoneBook, ...entries]);
      setNotice(bn ? `${entries.length}টি ফোনবুক নম্বর যাচাই করা হচ্ছে।` : `Checking ${entries.length} phonebook numbers.`);
    } catch {
      setNotice(bn ? 'কন্টাক্ট ফাইল পড়তে সমস্যা হয়েছে।' : 'Could not read contact file.');
    }
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreating(true);
    try {
      if (isDemoPreview) {
        setGroups((prev) => [
          {
            id: `grp_${Date.now()}`,
            name: newGroupName.trim(),
            ownerId: me.id,
            ownerName: me.displayName,
            avatarColor: '#0D9488',
            memberIds: [me.id, ...selectedGroupPeers],
            memberCount: 1 + selectedGroupPeers.length,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
      } else {
        await createGroup(me, newGroupName.trim(), selectedGroupPeers);
      }
      setNewGroupName('');
      setSelectedGroupPeers([]);
      setSubView('groups');
      onNotify?.(bn ? 'নতুন গ্রুপ তৈরি হয়েছে!' : 'Group created!');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateChannelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    setCreating(true);
    try {
      if (isDemoPreview) {
        setChannels((prev) => [
          {
            id: `ch_${Date.now()}`,
            name: newChannelName.trim(),
            description: newChannelDesc.trim() || undefined,
            ownerId: me.id,
            ownerName: me.displayName,
            avatarColor: '#6366F1',
            followers: { [me.id]: true },
            followerCount: 1,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
      } else {
        await createChannel(me, newChannelName.trim(), newChannelDesc.trim());
      }
      setNewChannelName('');
      setNewChannelDesc('');
      onNotify?.(bn ? 'নতুন চ্যানেল তৈরি হয়েছে!' : 'Channel created!');
    } finally {
      setCreating(false);
    }
  };

  /* ---------------- SUB-VIEW: CALL HISTORY ---------------- */
  if (subView === 'call_history') {
    return (
      <div className="bg-white min-h-full">
        <div className="px-2 h-12 border-b border-slate-100 flex items-center gap-1 sticky top-0 bg-white z-10">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 text-slate-700" />
          </button>
          <span className="text-[16px] font-semibold text-slate-900">
            {bn ? 'কল হিস্ট্রি' : 'Call History'}
          </span>
        </div>
        {calls.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Phone className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">{bn ? 'কোনো কল রেকর্ড নেই' : 'No call history yet'}</p>
            <p className="text-xs text-slate-500">{bn ? 'আপনার অডিও ও ভিডিও কলগুলো এখানে দেখাবে।' : 'Your audio and video calls will appear here.'}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {calls.map((call) => {
              const peer = call.peer;
              if (!peer) return null;
              const isMissed = call.outcome === 'missed' || call.outcome === 'declined';
              const DirIcon = isMissed ? PhoneMissed : call.direction === 'outgoing' ? PhoneOutgoing : PhoneIncoming;
              return (
                <div key={call.id} className="px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50">
                  <Avatar name={peer.displayName} color={peer.avatarColor} imageUrl={peer.avatarUrl} size="md" online={onlineIds.has(peer.id)} />
                  <button
                    type="button"
                    onClick={() => onOpenChat(peer)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className={`text-[15px] font-semibold truncate ${isMissed ? 'text-rose-600' : 'text-slate-900'}`}>
                      {peer.displayName}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1">
                      <DirIcon className={`w-3.5 h-3.5 ${isMissed ? 'text-rose-500' : 'text-emerald-600'}`} />
                      <span>{call.outcome === 'answered' ? formatDuration(call.durationSec) : call.outcome}</span>
                      <span>·</span>
                      <span>{formatShortDate(call.startedAt, bn ? 'আজ' : 'Today', bn ? 'গতকাল' : 'Yesterday')}</span>
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(peer, call.callType)}
                    className="w-10 h-10 rounded-full hover:bg-sky-50 text-[#1E96FC] flex items-center justify-center cursor-pointer"
                  >
                    {call.callType === 'video' ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" fill="currentColor" strokeWidth={1.1} />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  /* ---------------- SUB-VIEW: NEW GROUP ---------------- */
  if (subView === 'new_group') {
    return (
      <div className="bg-white min-h-full">
        <div className="px-2 h-12 border-b border-slate-100 flex items-center gap-1 sticky top-0 bg-white z-10">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 text-slate-700" />
          </button>
          <span className="text-[16px] font-semibold text-slate-900">{bn ? 'নতুন গ্রুপ' : 'New Group'}</span>
        </div>
        <form onSubmit={(e) => void handleCreateGroupSubmit(e)} className="p-4 space-y-4">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder={bn ? 'গ্রুপের নাম লিখুন...' : 'Enter group name...'}
            maxLength={50}
            className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:border-[#1E96FC] focus:bg-white focus:outline-none"
          />
          {contacts.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">{bn ? 'সদস্য নির্বাচন করুন' : 'Select Members'}</p>
              <div className="rounded-xl border border-slate-100 divide-y divide-slate-100">
                {contacts.map((c) => {
                  const checked = selectedGroupPeers.includes(c.user.id);
                  return (
                    <button
                      key={c.user.id}
                      type="button"
                      onClick={() =>
                        setSelectedGroupPeers((prev) =>
                          prev.includes(c.user.id) ? prev.filter((id) => id !== c.user.id) : [...prev, c.user.id]
                        )
                      }
                      className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-slate-50 cursor-pointer text-left"
                    >
                      <Avatar name={c.savedName || c.user.displayName} color={c.user.avatarColor} imageUrl={c.user.avatarUrl} size="sm" />
                      <span className="flex-1 text-sm font-medium text-slate-800 truncate">{c.savedName || c.user.displayName}</span>
                      <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${checked ? 'border-[#1E96FC] bg-[#1E96FC]' : 'border-slate-300'}`}>
                        {checked && <span className="w-2 h-2 rounded-full bg-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={creating || !newGroupName.trim()}
            className="w-full min-h-[44px] rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {bn ? 'গ্রুপ তৈরি করুন' : 'Create Group'}
          </button>
        </form>
      </div>
    );
  }

  /* ---------------- SUB-VIEW: GROUPS ---------------- */
  if (subView === 'groups') {
    return (
      <div className="bg-white min-h-full">
        <div className="px-2 h-12 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSubView('main')}
              className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 text-slate-700" />
            </button>
            <span className="text-[16px] font-semibold text-slate-900">{bn ? 'গ্রুপসমূহ' : 'Groups'}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubView('new_group')}
            className="px-3 h-8 rounded-full bg-sky-50 text-[#1E96FC] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer mr-1"
          >
            <Plus className="w-3.5 h-3.5" /> {bn ? 'নতুন' : 'New'}
          </button>
        </div>
        {groups.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-teal-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">{bn ? 'এখনো কোনো গ্রুপ নেই' : 'No groups yet'}</p>
            <button
              type="button"
              onClick={() => setSubView('new_group')}
              className="mt-2 px-4 h-9 rounded-xl bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
            >
              {bn ? 'প্রথম গ্রুপ তৈরি করুন' : 'Create First Group'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {groups.map((g) => (
              <div key={g.id} className="px-4 py-3 flex items-center gap-3">
                <Avatar name={g.name} color={g.avatarColor} size="md" />
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-semibold text-slate-900 truncate">{g.name}</p>
                  <p className="text-xs text-slate-500">{g.memberCount} {bn ? 'সদস্য' : 'members'} · {g.ownerName}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ---------------- SUB-VIEW: CHANNELS ---------------- */
  if (subView === 'channels') {
    return (
      <div className="bg-white min-h-full">
        <div className="px-2 h-12 border-b border-slate-100 flex items-center gap-1 sticky top-0 bg-white z-10">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 text-slate-700" />
          </button>
          <span className="text-[16px] font-semibold text-slate-900">{bn ? 'চ্যানেলসমূহ' : 'Channels'}</span>
        </div>
        <form onSubmit={(e) => void handleCreateChannelSubmit(e)} className="p-4 border-b border-slate-100 space-y-2.5 bg-slate-50/70">
          <input
            type="text"
            value={newChannelName}
            onChange={(e) => setNewChannelName(e.target.value)}
            placeholder={bn ? 'নতুন চ্যানেলের নাম...' : 'New channel name...'}
            maxLength={50}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:border-[#1E96FC] focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={newChannelDesc}
              onChange={(e) => setNewChannelDesc(e.target.value)}
              placeholder={bn ? 'বিবরণ (ঐচ্ছিক)' : 'Description (optional)'}
              maxLength={120}
              className="flex-1 h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs focus:border-[#1E96FC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating || !newChannelName.trim()}
              className="px-4 h-10 rounded-xl bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {bn ? 'তৈরি' : 'Create'}
            </button>
          </div>
        </form>
        {channels.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bookmark className="w-8 h-8 text-indigo-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">{bn ? 'এখনো কোনো চ্যানেল নেই' : 'No channels yet'}</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {channels.map((ch) => {
              const following = Boolean(ch.followers?.[me.id]);
              return (
                <div key={ch.id} className="px-4 py-3 flex items-center gap-3">
                  <Avatar name={ch.name} color={ch.avatarColor} size="md" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-semibold text-slate-900 truncate">{ch.name}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {ch.followerCount} {bn ? 'ফলোয়ার' : 'followers'} {ch.description ? `· ${ch.description}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isDemoPreview) void toggleFollowChannel(ch.id, me.id, !following);
                    }}
                    className={`px-3 h-8 rounded-full text-xs font-semibold cursor-pointer ${
                      following ? 'bg-slate-100 text-slate-600' : 'bg-[#1E96FC] text-white'
                    }`}
                  >
                    {following ? (bn ? 'ফলোড' : 'Joined') : (bn ? 'ফলো' : 'Follow')}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  /* ---------------- MAIN CONTACTS VIEW (Official Screenshot 2) ---------------- */
  const q = searchQuery.trim().toLowerCase();
  const filteredSavedContacts = contacts
    .filter(
      (c) =>
        !q ||
        (c.savedName || '').toLowerCase().includes(q) ||
        c.user.displayName.toLowerCase().includes(q) ||
        c.user.phone.toLowerCase().includes(q)
    )
    .sort((a, b) => {
      if (sortMode === 'status') {
        const ao = onlineIds.has(a.user.id) ? 1 : 0;
        const bo = onlineIds.has(b.user.id) ? 1 : 0;
        if (ao !== bo) return bo - ao;
      }
      return (a.savedName || a.user.displayName).localeCompare(b.savedName || b.user.displayName);
    });

  const filteredMatched = matched.filter(
    (m) =>
      !q ||
      m.entry.name.toLowerCase().includes(q) ||
      m.entry.phone.toLowerCase().includes(q) ||
      (m.registeredUser?.displayName || '').toLowerCase().includes(q)
  );
  const registeredCount = matched.filter((m) => Boolean(m.registeredUser)).length;

  return (
    <div className="bg-[#F5F7FA] min-h-full pb-4">
      {/* Quick Actions Card 1: New Contacts & New Group */}
      <div className="bg-white divide-y divide-slate-100">
        <button
          type="button"
          onClick={onAddByNumber}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="w-9 h-9 flex items-center justify-center text-[#1E96FC] shrink-0">
            <UserPlus className="w-[22px] h-[22px]" strokeWidth={1.9} />
          </span>
          <span className="flex-1 text-[16px] font-medium text-slate-900">
            {bn ? 'নতুন কন্টাক্ট' : 'New Contacts'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setSubView('new_group')}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="w-9 h-9 flex items-center justify-center text-[#1E96FC] shrink-0">
            <MessageSquarePlus className="w-[22px] h-[22px]" strokeWidth={1.9} />
          </span>
          <span className="flex-1 text-[16px] font-medium text-slate-900">
            {bn ? 'নতুন গ্রুপ' : 'New Group'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
        </button>
      </div>

      {/* Quick Actions Card 2: Call History, Groups, Channels (pastel circle icons) */}
      <div className="mt-2 bg-white divide-y divide-slate-100">
        <button
          type="button"
          onClick={() => setSubView('call_history')}
          className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-full bg-sky-50 text-[#1E96FC] flex items-center justify-center shrink-0">
            <Phone className="w-[19px] h-[19px]" fill="currentColor" strokeWidth={1.2} />
          </span>
          <span className="flex-1 text-[16px] font-medium text-slate-900">
            {bn ? 'কল হিস্ট্রি' : 'Call History'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setSubView('groups')}
          className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-full bg-teal-50 text-teal-500 flex items-center justify-center shrink-0">
            <Users className="w-[20px] h-[20px]" fill="currentColor" strokeWidth={1.2} />
          </span>
          <span className="flex-1 text-[16px] font-medium text-slate-900">
            {bn ? 'গ্রুপ' : 'Groups'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setSubView('channels')}
          className="w-full px-4 py-3 flex items-center gap-3.5 hover:bg-slate-50 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-500 flex items-center justify-center shrink-0">
            <Bookmark className="w-[19px] h-[19px]" fill="currentColor" strokeWidth={1.2} />
          </span>
          <span className="flex-1 text-[16px] font-medium text-slate-900">
            {bn ? 'চ্যানেল' : 'Channels'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
        </button>
      </div>

      {/* Contacts List Header + Sort Toggle */}
      <div className="mt-2 bg-white">
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-slate-100">
          <span className="text-[13.5px] font-medium text-slate-500">
            {sortMode === 'status'
              ? bn
                ? 'স্ট্যাটাস অনুযায়ী সাজানো'
                : 'Sort by status'
              : bn
                ? 'নাম অনুযায়ী সাজানো'
                : 'Sort by name'}
          </span>
          <button
            type="button"
            onClick={() => setSortMode((m) => (m === 'status' ? 'name' : 'status'))}
            aria-label="Toggle sort mode"
            className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
        </div>

        {/* Self Row: (You) Message yourself */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-slate-100 hover:bg-slate-50 transition-colors">
          <button
            type="button"
            onClick={() => onOpenChat(me)}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
          >
            <Avatar
              name={me.displayName}
              color={me.avatarColor}
              imageUrl={me.avatarUrl}
              size="md"
              online
            />
            <div className="min-w-0">
              <p className="text-[15.5px] font-semibold text-slate-900 truncate">
                {me.displayName} (You)
              </p>
              <p className="text-[12.5px] text-slate-500 truncate">
                {bn ? 'নিজেকে মেসেজ করুন' : 'Message yourself'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenChat(me)}
            aria-label="Message yourself"
            className="w-10 h-10 rounded-full hover:bg-sky-50 text-[#1E96FC] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Phone className="w-[19px] h-[19px]" fill="currentColor" strokeWidth={1.1} />
          </button>
        </div>

        {/* Saved Personal Contacts */}
        {filteredSavedContacts.length > 0 && (
          <div className="divide-y divide-slate-100">
            {filteredSavedContacts.map((entry) => {
              const isOnline = onlineIds.has(entry.user.id);
              return (
                <div
                  key={entry.contactUserId}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors min-h-[68px]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenChat(entry.user)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Avatar
                      name={entry.savedName || entry.user.displayName}
                      color={entry.user.avatarColor}
                      imageUrl={entry.user.avatarUrl}
                      size="md"
                      online={isOnline}
                    />
                    <div className="min-w-0">
                      <p className="text-[15.5px] font-semibold text-slate-900 truncate">
                        {entry.savedName || entry.user.displayName}
                      </p>
                      <p className={`text-[12.5px] truncate ${isOnline ? 'text-emerald-600 font-medium' : 'text-slate-500'}`}>
                        {isOnline
                          ? bn
                            ? 'অনলাইন'
                            : 'Online'
                          : entry.user.phone || entry.user.about}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(entry.user, 'audio')}
                    className="w-10 h-10 rounded-full hover:bg-sky-50 text-[#1E96FC] flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label={bn ? 'অডিও কল' : 'Audio call'}
                  >
                    <Phone className="w-[19px] h-[19px]" fill="currentColor" strokeWidth={1.1} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Phonebook Permission / Sync Strip */}
        {!permissionGranted ? (
          <div className="p-4 border-t border-slate-100">
            <div className="rounded-2xl border border-sky-100 bg-sky-50/60 p-4 text-center">
              <div className="w-10 h-10 rounded-full bg-white text-[#1E96FC] border border-sky-100 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <p className="mt-2.5 text-sm font-semibold text-slate-900">
                {bn ? 'ফোনবুক কন্টাক্ট পারমিশন চালু করুন' : 'Enable Phone Contacts Access'}
              </p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {bn
                  ? 'পারমিশন দিলে আপনার ফোনে সেভ থাকা সব নম্বর কন্টাক্ট লিস্টে দেখাবে এবং ভেরিফাইড অ্যাকাউন্টগুলো ম্যাচ হবে।'
                  : 'Allow access to display your saved phonebook numbers and match verified imo alpha accounts.'}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleEnableContactsPermission()}
                  className="min-h-[38px] px-4 rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  <span>{bn ? 'পারমিশন চালু করুন' : 'Allow Contacts Access'}</span>
                </button>
                {isNativeAndroid && permissionDenied && (
                  <button
                    type="button"
                    onClick={() => void handleOpenSettings()}
                    className="min-h-[38px] px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>{bn ? 'সেটিংস খুলুন' : 'Open Settings'}</span>
                  </button>
                )}
              </div>
              {notice && <p className="mt-2.5 text-[11px] text-rose-600">{notice}</p>}
            </div>
          </div>
        ) : (
          <div className="px-4 py-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                {bn
                  ? `ফোনবুক (${phoneBook.length}টি নম্বর · ${registeredCount} imo-তে)`
                  : `Phonebook (${phoneBook.length} saved · ${registeredCount} on imo)`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePickFromDevice()}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{bn ? 'সিঙ্ক' : 'Sync'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => vcfInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-xs font-medium text-[#1E96FC] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>.vcf</span>
                </button>
                <input
                  ref={vcfInputRef}
                  type="file"
                  accept=".vcf,text/vcard"
                  className="hidden"
                  onChange={(e) => void handleVcfChange(e)}
                />
              </div>
            </div>
            {notice && <p className="text-[11px] text-slate-500">{notice}</p>}
          </div>
        )}

        {/* Phonebook Matched List */}
        {permissionGranted && filteredMatched.length > 0 && (
          <div className="border-t border-slate-100 divide-y divide-slate-100">
            {filteredMatched.map(({ entry, registeredUser }) => (
              <div key={entry.id} className="px-4 py-2.5 flex items-center justify-between gap-2 min-h-[64px]">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Avatar
                    name={registeredUser?.displayName || entry.name}
                    color={registeredUser?.avatarColor || '#94A3B8'}
                    imageUrl={registeredUser?.avatarUrl}
                    size="md"
                    online={registeredUser ? onlineIds.has(registeredUser.id) : false}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[15px] font-semibold text-slate-900 truncate">{entry.name}</p>
                      {registeredUser && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">imo</span>
                      )}
                    </div>
                    <p className="text-[12px] font-mono text-slate-500 truncate">{entry.phone}</p>
                  </div>
                </div>
                {registeredUser ? (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void onSaveMatchedContact(registeredUser, entry.name);
                        onOpenChat(registeredUser);
                      }}
                      className="w-9 h-9 rounded-full hover:bg-sky-50 text-[#1E96FC] flex items-center justify-center cursor-pointer"
                    >
                      <MessageCircle className="w-[18px] h-[18px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onSaveMatchedContact(registeredUser, entry.name);
                        onStartCall(registeredUser, 'audio');
                      }}
                      className="w-9 h-9 rounded-full hover:bg-sky-50 text-[#1E96FC] flex items-center justify-center cursor-pointer"
                    >
                      <Phone className="w-[18px] h-[18px]" fill="currentColor" strokeWidth={1.1} />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400 shrink-0">{bn ? 'নেই' : 'Not joined'}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
