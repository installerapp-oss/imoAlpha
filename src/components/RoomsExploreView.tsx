import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  Bell,
  ChevronRight,
  Crown,
  Flame,
  Gamepad2,
  MapPin,
  Mic,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import type { Language, UserProfile, VoiceRoomCategory, VoiceRoomItem } from '../../shared/types';
import {
  createVoiceRoom,
  deleteVoiceRoom,
  subscribeTopRankUsers,
  subscribeVoiceRooms,
} from '../lib/firestoreStore';
import { Avatar } from './Avatar';

interface RoomsExploreViewProps {
  me: UserProfile;
  language: Language;
  searchQuery: string;
  isDemoPreview?: boolean;
  onJoinRoom: (roomCode: string, callType: 'audio' | 'video') => void;
  onOpenProfile: () => void;
  onOpenSearch: () => void;
  onStartRoomLink: () => void;
  onNotify: (message: string) => void;
}

const ROOM_FILTERS: Array<{ id: 'trending' | 'nearby' | VoiceRoomCategory; label: string; labelBn: string }> = [
  { id: 'trending', label: 'Trending', labelBn: 'ট্রেন্ডিং' },
  { id: 'nearby', label: 'Nearby', labelBn: 'কাছাকাছি' },
  { id: 'ludo', label: 'Ludo', labelBn: 'লুডু' },
  { id: 'game', label: 'Game', labelBn: 'গেম' },
  { id: 'talent', label: 'Talent', labelBn: 'ট্যালেন্ট' },
];

const EXPLORE_FILTERS: Array<{ id: VoiceRoomCategory; label: string; labelBn: string }> = [
  { id: 'party', label: 'Party', labelBn: 'পার্টি' },
  { id: 'couple', label: 'Couple', labelBn: 'কাপল' },
  { id: 'music', label: 'Music', labelBn: 'সঙ্গীত' },
  { id: 'topic', label: 'Topic', labelBn: 'বিষয়' },
];

export function RoomsExploreView({
  me,
  language,
  searchQuery,
  isDemoPreview = false,
  onJoinRoom,
  onOpenProfile,
  onOpenSearch,
  onStartRoomLink,
  onNotify,
}: RoomsExploreViewProps) {
  const bn = language === 'bn';
  const [subTab, setSubTab] = useState<'room' | 'explore'>('explore');
  const [roomFilter, setRoomFilter] = useState<'trending' | 'nearby' | VoiceRoomCategory>('trending');
  const [exploreFilter, setExploreFilter] = useState<VoiceRoomCategory>('party');
  const [rooms, setRooms] = useState<VoiceRoomItem[]>([]);
  const [rankUsers, setRankUsers] = useState<
    Array<{ id: string; displayName: string; avatarColor: string; avatarUrl?: string; diamonds: number }>
  >([]);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [roomTitle, setRoomTitle] = useState('');
  const [roomCategory, setRoomCategory] = useState<VoiceRoomCategory>('party');
  const [roomPk, setRoomPk] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (isDemoPreview) return;
    const u1 = subscribeVoiceRooms(setRooms);
    const u2 = subscribeTopRankUsers(setRankUsers);
    return () => {
      u1();
      u2();
    };
  }, [isDemoPreview]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const title = roomTitle.trim() || `${me.displayName}'s Room`;
      if (isDemoPreview) {
        setRooms((prev) => [
          {
            id: `demo_${Date.now()}`,
            title,
            roomCode: 'DEMO01',
            hostId: me.id,
            hostName: me.displayName,
            hostAvatarColor: me.avatarColor,
            hostAvatarUrl: me.avatarUrl,
            category: roomCategory,
            memberCount: 1,
            isPk: roomPk,
            createdAt: Date.now(),
          },
          ...prev,
        ]);
        setCreateOpen(false);
        setRoomTitle('');
        onNotify(bn ? 'ভয়েস রুম চালু হয়েছে!' : 'Voice room created!');
        return;
      }
      const created = await createVoiceRoom({
        title,
        category: roomCategory,
        isPk: roomPk,
        host: me,
      });
      setCreateOpen(false);
      setRoomTitle('');
      onNotify(bn ? 'ভয়েস রুম চালু হয়েছে!' : 'Voice room created!');
      onJoinRoom(created.roomCode, 'audio');
    } catch {
      onNotify(bn ? 'রুম তৈরি করা যায়নি।' : 'Could not create room.');
    } finally {
      setCreating(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const visibleRooms = rooms.filter((r) => {
    if (q && !r.title.toLowerCase().includes(q) && !r.hostName.toLowerCase().includes(q)) return false;
    return true;
  });

  const myRooms = visibleRooms.filter((r) => r.hostId === me.id);
  const filteredRoomTab = visibleRooms.filter((r) => {
    if (roomFilter === 'trending' || roomFilter === 'nearby') return true;
    return (r.category || 'party') === roomFilter;
  });
  const filteredExploreTab = visibleRooms.filter((r) => {
    if (exploreFilter === 'party') return true;
    return (r.category || 'party') === exploreFilter;
  });

  const topRoom = visibleRooms[0];
  const topGifter = rankUsers[0];
  const popularUser = rankUsers[1] || rankUsers[0];

  /* ---------------- FULL RANKING SUB-VIEW ---------------- */
  if (rankingOpen) {
    return (
      <div className="bg-white min-h-full">
        <div className="px-2 h-12 border-b border-slate-100 flex items-center gap-1 sticky top-0 bg-white z-10">
          <button
            type="button"
            onClick={() => setRankingOpen(false)}
            className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 text-slate-700" />
          </button>
          <span className="text-[16px] font-semibold text-slate-900">
            {bn ? 'র‍্যাংকিং লিডারবোর্ড' : 'Ranking Leaderboard'}
          </span>
        </div>
        {rankUsers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              {bn ? 'এখনো কোনো র‍্যাংকিং ডেটা নেই' : 'No ranking data yet'}
            </p>
            <p className="text-xs text-slate-500">
              {bn ? 'imo Voice Task Center থেকে ডায়মন্ড সংগ্রহ করুন।' : 'Claim Diamonds in imo Voice Task Center to appear here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rankUsers.map((u, idx) => (
              <div key={u.id} className="px-4 py-3 flex items-center gap-3">
                <span
                  className={`w-7 text-center text-sm font-extrabold tabular-nums ${
                    idx === 0
                      ? 'text-amber-500'
                      : idx === 1
                        ? 'text-slate-400'
                        : idx === 2
                          ? 'text-orange-500'
                          : 'text-slate-500'
                  }`}
                >
                  #{idx + 1}
                </span>
                <Avatar name={u.displayName} color={u.avatarColor} imageUrl={u.avatarUrl} size="sm" />
                <span className="flex-1 text-sm font-semibold text-slate-900 truncate">{u.displayName}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-[#1E96FC] text-xs font-bold tabular-nums">
                  💎 {u.diamonds}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white min-h-full pb-6">
      {/* Sub-navigation bar: Room | Explore + Search, Bell, Profile */}
      <div className="px-3.5 h-12 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-20">
        <div className="flex items-center gap-5 h-full">
          <button
            type="button"
            onClick={() => setSubTab('room')}
            className={`relative h-full flex items-center text-[16px] transition-colors cursor-pointer ${
              subTab === 'room' ? 'font-bold text-slate-900' : 'font-medium text-slate-500'
            }`}
          >
            <span>Room</span>
            {subTab === 'room' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-[3px] rounded-full bg-[#1E96FC]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('explore')}
            className={`relative h-full flex items-center text-[16px] transition-colors cursor-pointer ${
              subTab === 'explore' ? 'font-bold text-slate-900' : 'font-medium text-slate-500'
            }`}
          >
            <span>Explore</span>
            {subTab === 'explore' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-[3px] rounded-full bg-[#1E96FC]" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search rooms"
            className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer"
          >
            <Search className="w-[19px] h-[19px]" />
          </button>
          <button
            type="button"
            onClick={() => onNotify(bn ? 'কোনো নতুন রুম নোটিফিকেশন নেই' : 'No new room notifications')}
            aria-label="Room notifications"
            className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer"
          >
            <Bell className="w-[19px] h-[19px]" />
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Profile"
            className="relative w-9 h-9 rounded-full hover:bg-slate-100 text-slate-800 flex items-center justify-center cursor-pointer"
          >
            <UserCircle2 className="w-[21px] h-[21px]" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#3FD24D] ring-1 ring-white" />
          </button>
        </div>
      </div>

      {/* ================= ROOM SUB-TAB (Screenshot 8) ================= */}
      {subTab === 'room' && (
        <div className="px-3.5 pt-3.5 space-y-5">
          {/* My Room Strip */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-slate-900">My Room</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Create Room"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-start gap-3 overflow-x-auto pb-1 imo-scroll">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="w-[84px] shrink-0 flex flex-col items-center gap-1.5 cursor-pointer"
              >
                <span className="w-[84px] h-[84px] rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-slate-100 flex items-center justify-center transition-colors">
                  <Plus className="w-7 h-7 text-slate-700" strokeWidth={1.8} />
                </span>
                <span className="text-[12px] font-medium text-slate-700">Create</span>
              </button>

              {myRooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onJoinRoom(r.roomCode, 'audio')}
                  className="w-[84px] shrink-0 flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <span
                    className="w-[84px] h-[84px] rounded-2xl relative flex items-center justify-center text-white font-bold overflow-hidden shadow-xs"
                    style={{ backgroundColor: r.hostAvatarColor }}
                  >
                    {r.hostAvatarUrl ? (
                      <img src={r.hostAvatarUrl} alt={r.title} className="w-full h-full object-cover" />
                    ) : (
                      <Mic className="w-7 h-7" />
                    )}
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-black/55 text-[10px] font-semibold inline-flex items-center gap-0.5">
                      <Users className="w-2.5 h-2.5" />
                      {r.memberCount || 1}
                    </span>
                  </span>
                  <span className="text-[12px] text-slate-800 truncate w-full text-center">{r.title}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Recommended Room Chips */}
          <section className="space-y-3">
            <h3 className="text-[15px] font-bold text-slate-900">Recommended Room</h3>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 imo-scroll">
              {ROOM_FILTERS.map((chip) => {
                const active = roomFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setRoomFilter(chip.id)}
                    className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium shrink-0 inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {chip.id === 'trending' && <Flame className="w-3.5 h-3.5 text-orange-400" />}
                    {chip.id === 'nearby' && <MapPin className="w-3.5 h-3.5 text-rose-400" />}
                    {chip.id === 'game' && <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />}
                    {chip.id === 'talent' && <Mic className="w-3.5 h-3.5 text-sky-400" />}
                    <span>{bn ? chip.labelBn : chip.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Growth Task Banner */}
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-full rounded-2xl bg-gradient-to-r from-[#38BDF8] via-[#1E96FC] to-[#2563EB] p-4 text-left text-white flex items-center justify-between gap-3 shadow-xs cursor-pointer"
            >
              <div>
                <p className="text-[15px] font-extrabold italic tracking-wide">NEWBIE GROWTH TASK</p>
                <p className="text-xs text-white/90 mt-0.5">
                  {bn ? 'প্রতিদিন Task Center থেকে +১৫ ডায়মন্ড নিন' : 'Claim +15 daily Diamonds in imo Voice'}
                </p>
              </div>
              <Sparkles className="w-8 h-8 text-amber-200 shrink-0" />
            </button>

            {/* Live Room Cards */}
            {filteredRoomTab.length === 0 ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-8 text-center space-y-2.5">
                <Mic className="w-8 h-8 text-[#1E96FC] mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  {bn ? 'এখনো কোনো লাইভ রুম চালু নেই' : 'No live rooms right now'}
                </p>
                <p className="text-xs text-slate-500">
                  {bn ? 'প্রথম অডিও/ভিডিও রুম তৈরি করে বন্ধুদের আমন্ত্রণ জানান।' : 'Start the first live room and invite friends to join.'}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="px-4 h-9 rounded-xl bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
                  >
                    + {bn ? 'রুম তৈরি করুন' : 'Create Room'}
                  </button>
                  <button
                    type="button"
                    onClick={onStartRoomLink}
                    className="px-4 h-9 rounded-xl bg-sky-50 text-[#1E96FC] text-xs font-semibold cursor-pointer"
                  >
                    {bn ? 'লিংক কল' : 'Room Link'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRoomTab.map((room) => (
                  <div
                    key={room.id}
                    className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          name={room.hostName}
                          color={room.hostAvatarColor}
                          imageUrl={room.hostAvatarUrl}
                          size="xs"
                          online
                        />
                        <span className="text-xs font-semibold text-slate-700 truncate">{room.hostName}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 tabular-nums">
                        <Users className="w-3 h-3" /> {room.memberCount || 1}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onJoinRoom(room.roomCode, 'audio')}
                      className="w-full text-left cursor-pointer"
                    >
                      <p className="text-[15px] font-bold text-slate-900 line-clamp-2">{room.title}</p>
                      <p className="text-[11.5px] font-mono text-slate-400 mt-0.5">
                        #{room.roomCode} · {room.category || 'party'}
                      </p>
                    </button>

                    <div className="flex items-center justify-between pt-0.5">
                      <button
                        type="button"
                        onClick={() => onJoinRoom(room.roomCode, 'audio')}
                        className="px-3.5 h-8 rounded-full bg-[#1E96FC] hover:bg-[#0D84EA] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <AudioLines className="w-3.5 h-3.5" />
                        <span>{bn ? 'জয়েন করুন' : 'Join'}</span>
                      </button>
                      {room.hostId === me.id && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isDemoPreview) void deleteVoiceRoom(room.id);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                          aria-label="Delete room"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================= EXPLORE SUB-TAB (Screenshots 3–7) ================= */}
      {subTab === 'explore' && (
        <div className="px-3.5 pt-3.5 space-y-5">
          {/* Trending Events */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-slate-900">Trending Events</h3>
              <button
                type="button"
                onClick={() => setSubTab('room')}
                className="text-slate-400 cursor-pointer"
                aria-label="See all events"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1 imo-scroll">
              {(visibleRooms.length > 0 ? visibleRooms.slice(0, 4) : []).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onJoinRoom(r.roomCode, 'audio')}
                  className="w-[146px] shrink-0 text-left space-y-1.5 cursor-pointer"
                >
                  <div
                    className="h-[88px] rounded-xl relative overflow-hidden flex items-center justify-center text-white"
                    style={{ background: `linear-gradient(135deg, ${r.hostAvatarColor}, #0F172A)` }}
                  >
                    <Mic className="w-7 h-7 opacity-85" />
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                      <AudioLines className="w-3 h-3 text-emerald-400" /> Live
                    </span>
                  </div>
                  <p className="text-[12.5px] font-medium text-slate-800 truncate">{r.title}</p>
                </button>
              ))}

              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="w-[146px] shrink-0 text-left space-y-1.5 cursor-pointer"
              >
                <div className="h-[88px] rounded-xl border border-dashed border-sky-300 bg-sky-50/70 flex flex-col items-center justify-center gap-1 text-[#1E96FC]">
                  <Plus className="w-6 h-6" />
                  <span className="text-[11px] font-semibold">{bn ? 'ইভেন্ট চালু করুন' : 'Start Live Event'}</span>
                </div>
                <p className="text-[12.5px] font-medium text-slate-600 truncate">
                  {bn ? 'নতুন ভয়েস রুম' : 'Create Voice Room'}
                </p>
              </button>
            </div>
          </section>

          {/* Ranking Section (Official Screenshot 3 Grid) */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-slate-900">Ranking</h3>
              <button
                type="button"
                onClick={() => setRankingOpen(true)}
                className="text-xs font-medium text-slate-400 hover:text-slate-600 inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>More</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Left Tall Gold Card: Popular Rooms */}
              <button
                type="button"
                onClick={() => (topRoom ? onJoinRoom(topRoom.roomCode, 'audio') : setCreateOpen(true))}
                className="row-span-2 rounded-2xl bg-gradient-to-br from-[#FACC15] via-[#F59E0B] to-[#EAB308] p-3.5 text-left text-white flex flex-col justify-between min-h-[156px] cursor-pointer shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-white/95">Popular Rooms</span>
                  <Trophy className="w-4 h-4 text-amber-100" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold leading-snug line-clamp-2">
                    {topRoom ? topRoom.title : bn ? 'প্রথম লাইভ রুম চালু করুন' : 'Host the #1 room'}
                  </p>
                  <p className="text-[11px] text-white/85 truncate">
                    {topRoom ? topRoom.hostName : bn ? 'ট্যাপ করে শুরু করুন' : 'Tap to create now'}
                  </p>
                </div>
              </button>

              {/* Right Top Blue Card: Top Gifters */}
              <button
                type="button"
                onClick={() => setRankingOpen(true)}
                className="rounded-2xl bg-gradient-to-r from-[#38BDF8] to-[#0EA5E9] p-3 text-left text-white flex flex-col justify-between min-h-[72px] cursor-pointer shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold">Top Gifters</span>
                  <Crown className="w-3.5 h-3.5 text-amber-200" />
                </div>
                <p className="text-xs font-bold truncate">
                  {topGifter ? `${topGifter.displayName} · 💎 ${topGifter.diamonds}` : '—'}
                </p>
              </button>

              {/* Right Bottom Purple Card: Popular Users */}
              <button
                type="button"
                onClick={() => setRankingOpen(true)}
                className="rounded-2xl bg-gradient-to-r from-[#A855F7] to-[#7C3AED] p-3 text-left text-white flex flex-col justify-between min-h-[72px] cursor-pointer shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold">Popular Users</span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                </div>
                <p className="text-xs font-bold truncate">
                  {popularUser ? popularUser.displayName : '—'}
                </p>
              </button>
            </div>

            {/* Channel Rank Wide Banner */}
            <button
              type="button"
              onClick={() => setRankingOpen(true)}
              className="w-full rounded-2xl bg-gradient-to-r from-[#F0F9FF] via-[#E0F2FE] to-[#DBEAFE] border border-sky-100 px-4 py-3.5 flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <p className="text-[16px] font-extrabold text-slate-900">Channel Rank</p>
                <p className="text-xs text-slate-500 mt-0.5">Tap to view all rankings</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-white/80 text-[#1E96FC] flex items-center justify-center shadow-xs">
                <Trophy className="w-5 h-5" />
              </div>
            </button>
          </section>

          {/* Recommended Room 2-Column Grid */}
          <section className="space-y-3">
            <h3 className="text-[15px] font-bold text-slate-900">Recommended Room</h3>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 imo-scroll">
              {EXPLORE_FILTERS.map((chip) => {
                const active = exploreFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setExploreFilter(chip.id)}
                    className={`px-4 py-1.5 rounded-full text-[13px] font-medium shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {bn ? chip.labelBn : chip.label}
                  </button>
                );
              })}
            </div>

            {filteredExploreTab.length === 0 ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-8 text-center space-y-2.5">
                <p className="text-sm font-semibold text-slate-800">
                  {bn ? 'এই ক্যাটাগরিতে এখনো কোনো রুম নেই' : 'No live rooms in this category yet'}
                </p>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="px-4 h-9 rounded-xl bg-[#1E96FC] text-white text-xs font-semibold cursor-pointer"
                >
                  + {bn ? 'নতুন রুম তৈরি করুন' : 'Create Voice Room'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {filteredExploreTab.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => onJoinRoom(room.roomCode, 'audio')}
                    className="rounded-2xl border border-slate-200/80 bg-white p-2.5 text-left space-y-2 hover:border-sky-200 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold overflow-hidden shrink-0"
                        style={{ backgroundColor: room.hostAvatarColor }}
                      >
                        {room.hostAvatarUrl ? (
                          <img src={room.hostAvatarUrl} alt={room.hostName} className="w-full h-full object-cover" />
                        ) : (
                          room.hostName.slice(0, 2).toUpperCase()
                        )}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10.5px] font-semibold inline-flex items-center gap-0.5 tabular-nums">
                        <AudioLines className="w-3 h-3" /> {room.memberCount || 1}
                      </span>
                    </div>
                    <p className="text-[13px] font-medium text-slate-900 line-clamp-2 min-h-[34px]">
                      {room.title}
                    </p>
                    {room.isPk && (
                      <span className="inline-block px-1.5 py-0.5 rounded bg-fuchsia-50 text-fuchsia-600 text-[10px] font-extrabold italic">
                        PK
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Create Room Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setCreateOpen(false)}
        >
          <form
            onSubmit={(e) => void handleCreateRoom(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {bn ? 'নতুন ভয়েস রুম তৈরি করুন' : 'Create Live Voice Room'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              placeholder={bn ? 'রুমের নাম...' : 'Room title...'}
              maxLength={60}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:border-[#1E96FC] focus:bg-white focus:outline-none"
            />
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-500">{bn ? 'ক্যাটাগরি' : 'Category'}</p>
              <div className="flex flex-wrap gap-1.5">
                {(['party', 'couple', 'music', 'topic', 'ludo', 'game', 'talent'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setRoomCategory(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-medium capitalize cursor-pointer ${
                      roomCategory === cat ? 'bg-[#1E96FC] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={roomPk}
                onChange={(e) => setRoomPk(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>{bn ? 'PK রুম ব্যাজ দেখান' : 'Show PK badge on room card'}</span>
            </label>
            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[44px] rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {creating ? (bn ? 'চালু হচ্ছে...' : 'Starting...') : bn ? 'রুম শুরু করুন' : 'Start Room'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
