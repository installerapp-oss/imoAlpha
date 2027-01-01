import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Link2,
  Mic,
  Phone,
  Video,
  X,
} from 'lucide-react';
import type { CallType, Language, UserProfile } from '../../shared/types';
import { makeRoomCode } from '../lib/api';
import { lookupUserByPhone } from '../lib/firestoreStore';
import { getTranslations } from '../lib/i18n';

interface InviteDialModalProps {
  me: UserProfile;
  language: Language;
  initialTab?: 'dial' | 'room' | 'test';
  onClose: () => void;
  onStartDirectCall: (user: UserProfile, callType: CallType) => void;
  onJoinRoom: (roomCode: string, callType: CallType) => void;
}

export function InviteDialModal({
  me,
  language,
  initialTab = 'dial',
  onClose,
  onStartDirectCall,
  onJoinRoom,
}: InviteDialModalProps) {
  const t = getTranslations(language);
  const [tab, setTab] = useState<'dial' | 'room' | 'test'>(initialTab);
  const [dialPhone, setDialPhone] = useState('');
  const [dialError, setDialError] = useState('');
  const [dialBusy, setDialBusy] = useState(false);

  const [roomCode, setRoomCode] = useState(() => makeRoomCode());
  const [joinCode, setJoinCode] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Real camera & microphone test state
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');
  const [micPercent, setMicPercent] = useState(0);
  const testVideoRef = useRef<HTMLVideoElement | null>(null);
  const testStreamRef = useRef<MediaStream | null>(null);
  const testRafRef = useRef<number | null>(null);
  const testAudioCtxRef = useRef<AudioContext | null>(null);

  const personalLink = `${window.location.origin}/?call=${encodeURIComponent(me.phone)}`;
  const roomLink = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;

  const stopTest = () => {
    if (testRafRef.current) {
      cancelAnimationFrame(testRafRef.current);
      testRafRef.current = null;
    }
    testStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    testStreamRef.current = null;
    if (testVideoRef.current) {
      testVideoRef.current.srcObject = null;
    }
    if (testAudioCtxRef.current) {
      void testAudioCtxRef.current.close().catch(() => undefined);
      testAudioCtxRef.current = null;
    }
    setTesting(false);
    setMicPercent(0);
  };

  useEffect(() => {
    return () => stopTest();
  }, []);

  const handleCopy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDial = async (callType: CallType) => {
    setDialError('');
    const clean = dialPhone.trim();
    if (!clean) return;
    setDialBusy(true);
    try {
      const user = await lookupUserByPhone(clean);
      if (!user) {
        setDialError('No imo alpha user found for that phone number.');
        return;
      }
      if (user.id === me.id) {
        setDialError('Please enter another person’s number.');
        return;
      }
      onClose();
      onStartDirectCall(user, callType);
    } catch (err) {
      setDialError(err instanceof Error ? err.message : 'User not found');
    } finally {
      setDialBusy(false);
    }
  };

  const startTest = async () => {
    setTestError('');
    stopTest();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      testStreamRef.current = stream;
      if (testVideoRef.current) {
        testVideoRef.current.srcObject = stream;
      }
      setTesting(true);

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        testAudioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          const avg = sum / buf.length;
          setMicPercent(Math.min(100, Math.round((avg / 90) * 100)));
          testRafRef.current = requestAnimationFrame(tick);
        };
        tick();
      }
    } catch {
      setTestError(t.mediaErrorDesc);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        stopTest();
        onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">{t.inviteFriends}</h2>
          <button
            type="button"
            onClick={() => {
              stopTest();
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                stopTest();
                setTab('dial');
              }}
              className={`min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'dial' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.callByNumber}
            </button>
            <button
              type="button"
              onClick={() => {
                stopTest();
                setTab('room');
              }}
              className={`min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'room' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.instantRoomLabel}
            </button>
            <button
              type="button"
              onClick={() => setTab('test')}
              className={`min-h-[38px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'test' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.cameraPreview}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {tab === 'dial' && (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  {t.enterPhoneToCall}
                </label>
                <input
                  type="tel"
                  value={dialPhone}
                  onChange={(e) => {
                    setDialPhone(e.target.value);
                    setDialError('');
                  }}
                  placeholder="+8801711000000"
                  className="w-full h-12 px-4 rounded-xl border border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-sky-100 font-mono tabular-nums text-[15px] text-slate-900 focus:outline-none"
                />
                {dialError && <p className="mt-2 text-xs text-rose-600">{dialError}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={dialBusy || !dialPhone.trim()}
                  onClick={() => handleDial('audio')}
                  className="min-h-[46px] rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-800 inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Phone className="w-4 h-4 text-[#2563EB]" />
                  <span>{t.audioCall}</span>
                </button>
                <button
                  type="button"
                  disabled={dialBusy || !dialPhone.trim()}
                  onClick={() => handleDial('video')}
                  className="min-h-[46px] rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>{t.videoCall}</span>
                </button>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-500 mb-2">{t.personalLink}</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={personalLink}
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600 truncate"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(personalLink, 'personal')}
                    className="min-h-[40px] px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'personal' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'personal' ? t.copied : t.copyLink}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'room' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F4F8FD] border border-sky-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">{t.instantRoomLabel}</span>
                  <button
                    type="button"
                    onClick={() => setRoomCode(makeRoomCode())}
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    New code
                  </button>
                </div>
                <p className="mt-1 text-2xl font-mono font-semibold tracking-wider text-slate-900">
                  {roomCode}
                </p>
                <p className="mt-1.5 text-xs text-slate-500">{t.shareRoomHint}</p>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(roomLink, 'room')}
                    className="flex-1 min-h-[40px] px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'room' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'room' ? t.copied : t.copyLink}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJoinRoom(roomCode, 'video');
                    }}
                    className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>{t.videoCall}</span>
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder={t.joinRoomPlaceholder}
                    className="flex-1 min-w-0 h-11 px-3.5 rounded-xl border border-slate-300 font-mono text-sm uppercase focus:border-[#2563EB] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!joinCode.trim()}
                    onClick={() => {
                      onClose();
                      onJoinRoom(joinCode.trim(), 'video');
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                  >
                    {t.joinRoom}
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-500">{t.openInNewTabHint}</p>
            </div>
          )}

          {tab === 'test' && (
            <div className="space-y-4">
              <div className="relative aspect-video rounded-xl bg-slate-900 overflow-hidden flex items-center justify-center">
                <video
                  ref={testVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover -scale-x-100 ${testing ? 'opacity-100' : 'opacity-0'}`}
                />
                {!testing && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2">
                    <Camera className="w-8 h-8 opacity-60" />
                    <span className="text-xs">{t.cameraPreview}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" />
                    <span>{t.micLevel}</span>
                  </span>
                  <span className="font-mono tabular-nums">{micPercent}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-[#28A745] transition-all duration-75"
                    style={{ width: `${micPercent}%` }}
                  />
                </div>
              </div>

              {testError && <p className="text-xs text-rose-600">{testError}</p>}

              <button
                type="button"
                onClick={testing ? stopTest : startTest}
                className={`w-full min-h-[46px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  testing
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                }`}
              >
                {testing ? t.stopTest : t.testMicCamera}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
