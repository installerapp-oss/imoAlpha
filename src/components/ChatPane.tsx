import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Send,
  Smile,
  Square,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import type {
  CallType,
  ChatMessage,
  Language,
  LinkPreviewData,
  UserProfile,
} from '../../shared/types';
import { api, formatDuration, formatTime } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import {
  buildFallbackLinkPreview,
  extractFirstUrl,
  formatBytesCompact,
  isMessageVisibleForUser,
  isSafeExternalUrl,
  normalizeUrlCandidate,
} from '../lib/linkPreview';
import {
  getFileBadgeLabel,
  isAudioAttachment,
  isImageAttachment,
  isVideoAttachment,
  resolveMediaUrl,
  resolveMimeType,
  saveAttachmentFile,
} from '../lib/mediaDownload';
import { Avatar } from './Avatar';
import { LinkPreviewCard } from './LinkPreviewCard';
import { StreamLinkModal } from './StreamLinkModal';

interface ChatPaneProps {
  me: UserProfile;
  peer: UserProfile;
  messages: ChatMessage[];
  language: Language;
  isTyping: boolean;
  isContact: boolean;
  onBack: () => void;
  onStartCall: (peer: UserProfile, callType: CallType) => void;
  onSendMessage: (payload: {
    kind: 'text' | 'image' | 'voice' | 'file';
    text: string;
    mediaUrl?: string;
    mediaDuration?: number;
    fileName?: string;
    fileSize?: number;
    fileMime?: string;
    linkPreview?: LinkPreviewData;
  }) => void;
  onDeleteMessageForMe?: (msg: ChatMessage) => void;
  onDeleteMessageForEveryone?: (msg: ChatMessage) => void;
  onTyping: (typing: boolean) => void;
  onAddContact: (peer: UserProfile) => void;
}

const QUICK_EMOJIS = ['😊', '👋', '❤️', '👍', '🙏', '😂', '🎉', '📞', '😍', '🔥', '✅', '✨'];

function renderTextWithLinks(text: string, isMine: boolean): ReactNode[] {
  const regex =
    /(https?:\/\/[^\s<>"'()]+|(?:www\.)?(?:facebook\.com|fb\.watch|fb\.com|m\.facebook\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|youtube\.com|youtu\.be|instagram\.com)\/[^\s<>"'()]+)/gi;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const safe = normalizeUrlCandidate(raw);
    if (safe && isSafeExternalUrl(safe)) {
      nodes.push(
        <a
          key={`lnk_${key++}`}
          href={safe}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline underline-offset-2 break-all ${
            isMine ? 'text-sky-100 hover:text-white' : 'text-[#1E96FC] hover:text-[#0D84EA]'
          }`}
        >
          {raw}
        </a>
      );
    } else {
      nodes.push(raw);
    }
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function ChatPane({
  me,
  peer,
  messages,
  language,
  isTyping,
  isContact,
  onBack,
  onStartCall,
  onSendMessage,
  onDeleteMessageForMe,
  onDeleteMessageForEveryone,
  onTyping,
  onAddContact,
}: ChatPaneProps) {
  const t = getTranslations(language);
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [streamLinkOpen, setStreamLinkOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxName, setLightboxName] = useState<string>('photo.jpg');
  const [mediaNotice, setMediaNotice] = useState('');
  const [draftPreview, setDraftPreview] = useState<LinkPreviewData | null>(null);
  const [dismissedPreviewUrl, setDismissedPreviewUrl] = useState<string | null>(null);
  const [activeMsgMenuId, setActiveMsgMenuId] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);
  const cancelRecordRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const typingSentRef = useRef(false);

  const visibleMessages = messages.filter((m) => isMessageVisibleForUser(m, me.id));

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [visibleMessages.length, isTyping]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      recordStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  // Close message action menu on outside click
  useEffect(() => {
    if (!activeMsgMenuId) return;
    const close = () => setActiveMsgMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [activeMsgMenuId]);

  // Live link preview detection while typing/pasting (Facebook, TikTok, YouTube, Instagram, Web)
  useEffect(() => {
    const detected = extractFirstUrl(text);
    if (!detected) {
      setDraftPreview(null);
      setDismissedPreviewUrl(null);
      return;
    }
    if (dismissedPreviewUrl === detected) {
      setDraftPreview(null);
      return;
    }
    const fallback = buildFallbackLinkPreview(detected);
    setDraftPreview(fallback);

    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .fetchLinkPreview(detected)
        .then((res) => {
          if (!cancelled && res?.preview) {
            setDraftPreview(res.preview);
          }
        })
        .catch(() => {
          // Keep branded fallback preview
        });
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, dismissedPreviewUrl]);

  const handleInputChange = (val: string) => {
    setText(val);
    if (!typingSentRef.current && val.trim()) {
      typingSentRef.current = true;
      onTyping(true);
    }
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      typingSentRef.current = false;
      onTyping(false);
    }, 1500);
  };

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    const detectedUrl = extractFirstUrl(clean);
    const previewToSend =
      draftPreview && (!detectedUrl || draftPreview.url === detectedUrl)
        ? draftPreview
        : detectedUrl && dismissedPreviewUrl !== detectedUrl
          ? buildFallbackLinkPreview(detectedUrl) || undefined
          : undefined;
    onSendMessage({
      kind: 'text',
      text: clean,
      ...(previewToSend ? { linkPreview: previewToSend } : {}),
    });
    setText('');
    setDraftPreview(null);
    setDismissedPreviewUrl(null);
    setShowEmoji(false);
    if (typingSentRef.current) {
      typingSentRef.current = false;
      onTyping(false);
    }
  };

  const handleSaveAttachment = async (rawUrl: string, fileName?: string, fileMime?: string) => {
    try {
      const saved = await saveAttachmentFile({
        url: rawUrl,
        fileName: fileName || 'attachment',
        mimeType: resolveMimeType(fileName || 'attachment', fileMime),
      });
      if (saved.location) {
        setMediaNotice(
          language === 'bn' ? `সেভ হয়েছে: ${saved.location}` : `Saved to ${saved.location}`
        );
      }
    } catch (err) {
      setMediaNotice(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const uploadAndSendAttachment = async (file: File) => {
    if (file.size <= 0) return;

    setUploading(true);
    setUploadPercent(2);
    setMediaNotice('');
    try {
      const resolvedMime = resolveMimeType(file.name, file.type);
      let uploaded: { url: string; fileName?: string; fileSize?: number; fileMime?: string };
      try {
        uploaded = await api.uploadStream(file, resolvedMime, (pct) => {
          setUploadPercent(pct);
        });
      } catch (streamErr) {
        if (file.size > 25 * 1024 * 1024) {
          throw new Error(
            language === 'bn'
              ? 'বড় ফাইলটি স্ট্রিম আপলোড করা যায়নি। নিচের লিংক বাটন দিয়ে Google Drive / Dropbox / ডিরেক্ট স্ট্রিম লিংক শেয়ার করুন।'
              : streamErr instanceof Error
                ? streamErr.message
                : 'Stream upload failed. Use the Stream Link button for large files.'
          );
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const raw = String(reader.result || '');
            if (
              raw.startsWith('data:;base64,') ||
              raw.startsWith('data:application/octet-stream;base64,')
            ) {
              const commaIdx = raw.indexOf(',');
              resolve(`data:${resolvedMime};base64,${raw.slice(commaIdx + 1)}`);
            } else {
              resolve(raw);
            }
          };
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
        uploaded = await api.uploadDataUrl(dataUrl, file.name);
      }

      const isImage = isImageAttachment(file.name, uploaded.fileMime || resolvedMime);
      onSendMessage({
        kind: isImage ? 'image' : 'file',
        text: isImage ? t.photoMessage : uploaded.fileName || file.name,
        mediaUrl: uploaded.url,
        fileName: uploaded.fileName || file.name,
        fileSize: uploaded.fileSize || file.size,
        fileMime: uploaded.fileMime || resolvedMime,
      });
    } catch (err) {
      setMediaNotice(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      setUploading(false);
      setUploadPercent(null);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAndSendAttachment(file);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAndSendAttachment(file);
  };

  const startVoiceRecording = async () => {
    setMediaNotice('');
    cancelRecordRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const elapsed = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        stream.getTracks().forEach((tr) => tr.stop());
        recordStreamRef.current = null;
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setRecording(false);
        setRecordSec(0);

        if (cancelRecordRef.current) return;
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setMediaNotice(t.voiceNoteTooShort);
          return;
        }
        setUploading(true);
        try {
          const cleanAudioMime = (recorder.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
          const voiceExt = cleanAudioMime.includes('mp4')
            ? 'm4a'
            : cleanAudioMime.includes('ogg')
              ? 'ogg'
              : cleanAudioMime.includes('mpeg')
                ? 'mp3'
                : 'webm';
          const voiceFileName = `voice-message-${Date.now()}.${voiceExt}`;
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to encode voice note'));
            reader.readAsDataURL(blob);
          });
          const uploaded = await api.uploadDataUrl(dataUrl, voiceFileName);
          onSendMessage({
            kind: 'voice',
            text: t.voiceMessage,
            mediaUrl: uploaded.url,
            mediaDuration: elapsed,
            fileName: uploaded.fileName || voiceFileName,
            fileSize: uploaded.fileSize || blob.size,
            fileMime: uploaded.fileMime || cleanAudioMime,
          });
        } catch (err) {
          setMediaNotice(err instanceof Error ? err.message : 'Voice upload failed');
        } finally {
          setUploading(false);
        }
      };

      recorder.start();
      recorderRef.current = recorder;
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      setMediaNotice(t.mediaErrorDesc);
    }
  };

  const stopVoiceRecording = (cancel = false) => {
    cancelRecordRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#F5F7FA] min-h-0">
      {/* Compact imo alpha Chat Header */}
      <header className="shrink-0 h-16 px-3 sm:px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-1 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <Avatar name={peer.displayName} color={peer.avatarColor} size="sm" online={peer.online} />
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-slate-900 truncate">
              {peer.displayName}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              {isTyping ? (
                <span className="text-[#2563EB] font-medium">{t.typing}</span>
              ) : peer.online ? (
                <span className="text-emerald-600">{t.online}</span>
              ) : (
                <span>
                  {t.lastSeen} {formatTime(peer.lastSeen)}
                </span>
              )}
              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums">{peer.phone}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {!isContact && (
            <button
              type="button"
              onClick={() => onAddContact(peer)}
              className="hidden sm:inline-flex min-h-[40px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 items-center gap-1.5 transition-colors cursor-pointer"
              title={t.addContact}
            >
              <UserPlus className="w-4 h-4 text-slate-500" />
              <span>{t.add}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onStartCall(peer, 'audio')}
            className="min-w-[44px] min-h-[44px] rounded-full hover:bg-sky-50 text-[#2563EB] flex items-center justify-center transition-colors cursor-pointer"
            aria-label={t.audioCall}
            title={t.audioCall}
          >
            <Phone className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onStartCall(peer, 'video')}
            className="min-w-[44px] min-h-[44px] rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center transition-colors shadow-sm cursor-pointer"
            aria-label={t.videoCall}
            title={t.videoCall}
          >
            <Video className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Scrollable Messages */}
      <div className="flex-1 overflow-y-auto imo-scroll px-3 sm:px-6 py-4 space-y-2.5 min-h-0">
        {visibleMessages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
            <Avatar name={peer.displayName} color={peer.avatarColor} size="lg" online={peer.online} />
            <h3 className="mt-4 text-base font-semibold text-slate-800">{peer.displayName}</h3>
            <p className="mt-1 text-sm font-mono tabular-nums text-slate-500">{peer.phone}</p>
            <p className="mt-2 text-sm text-slate-500 max-w-xs">{peer.about}</p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onStartCall(peer, 'audio')}
                className="min-h-[44px] px-5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-800 inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Phone className="w-4 h-4 text-[#2563EB]" />
                <span>{t.audioCall}</span>
              </button>
              <button
                type="button"
                onClick={() => onStartCall(peer, 'video')}
                className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-medium text-white inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Video className="w-4 h-4" />
                <span>{t.videoCall}</span>
              </button>
            </div>
          </div>
        )}

        {visibleMessages.map((m) => {
          const isMine = m.senderId === me.id;
          const fallbackPreview =
            !m.deletedForEveryone && m.kind === 'text' && !m.linkPreview
              ? (() => {
                  const firstUrl = extractFirstUrl(m.text);
                  return firstUrl ? buildFallbackLinkPreview(firstUrl) : null;
                })()
              : null;
          const previewToRender = m.linkPreview || fallbackPreview;

          if (m.kind === 'call_event') {
            const isMissed = m.callOutcome === 'missed' || m.callOutcome === 'declined';
            const Icon = isMissed
              ? PhoneMissed
              : isMine
                ? PhoneOutgoing
                : PhoneIncoming;
            const callLabel =
              m.callOutcome === 'answered'
                ? `${m.callType === 'video' ? t.videoCall : t.audioCall} · ${formatDuration(m.mediaDuration || 0)}`
                : m.callOutcome === 'declined'
                  ? t.callDeclined
                  : m.callOutcome === 'busy'
                    ? t.callBusy
                    : t.missedCall;

            return (
              <div key={m.id} className="flex justify-center py-1">
                <button
                  type="button"
                  onClick={() => onStartCall(peer, m.callType || 'audio')}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200/80 text-xs text-slate-600 hover:border-sky-300 transition-colors cursor-pointer"
                >
                  <Icon className={`w-3.5 h-3.5 ${isMissed ? 'text-rose-500' : 'text-emerald-600'}`} />
                  <span>{callLabel}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {formatTime(m.createdAt)}
                  </span>
                </button>
              </div>
            );
          }

          const menuOpen = activeMsgMenuId === m.id;

          return (
            <div
              key={m.id}
              className={`group flex items-end gap-1.5 ${isMine ? 'justify-end' : 'justify-start'}`}
            >
              {isMine && (
                <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setActiveMsgMenuId(menuOpen ? null : m.id)}
                    aria-label={language === 'bn' ? 'মেসেজ অপশন' : 'Message options'}
                    className="w-7 h-7 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {menuOpen && (
                    <div
                      className="absolute right-0 bottom-full mb-1 z-30 w-48 rounded-xl bg-white border border-slate-200 shadow-xl py-1 text-xs text-slate-800"
                      role="menu"
                    >
                      {!m.deletedForEveryone && m.text && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(m.text);
                            setActiveMsgMenuId(null);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>{language === 'bn' ? 'কপি করুন' : 'Copy'}</span>
                        </button>
                      )}
                      {onDeleteMessageForMe && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMsgMenuId(null);
                            onDeleteMessageForMe(m);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-50 text-rose-600 text-left cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{language === 'bn' ? 'আমার থেকে ডিলিট' : 'Delete for me'}</span>
                        </button>
                      )}
                      {!m.deletedForEveryone && onDeleteMessageForEveryone && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMsgMenuId(null);
                            onDeleteMessageForEveryone(m);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-50 text-rose-700 font-semibold text-left cursor-pointer border-t border-slate-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>
                            {language === 'bn' ? 'সবার জন্য ডিলিট' : 'Delete for everyone'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div
                className={`max-w-[82%] sm:max-w-[68%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                  m.deletedForEveryone
                    ? 'bg-slate-100 text-slate-500 border border-slate-200/80'
                    : isMine
                      ? 'bg-[#2563EB] text-white rounded-br-sm'
                      : 'bg-white text-slate-900 border border-slate-200/70 rounded-bl-sm'
                }`}
              >
                {m.deletedForEveryone ? (
                  <p className="flex items-center gap-1.5 text-[14px] italic text-slate-500">
                    <Ban className="w-4 h-4 shrink-0" />
                    <span>
                      {language === 'bn'
                        ? 'এই মেসেজটি ডিলিট করা হয়েছে'
                        : 'This message was deleted'}
                    </span>
                  </p>
                ) : (
                  <>
                    {m.kind === 'image' && m.mediaUrl && (() => {
                      const imgUrl = resolveMediaUrl(m.mediaUrl);
                      const imgName = m.fileName || 'photo.jpg';
                      return (
                        <div className="space-y-1 mb-1">
                          <button
                            type="button"
                            onClick={() => {
                              setLightboxName(imgName);
                              setLightboxUrl(imgUrl);
                            }}
                            className="block rounded-xl overflow-hidden cursor-zoom-in"
                          >
                            <img
                              src={imgUrl}
                              alt={t.photoMessage}
                              referrerPolicy="no-referrer"
                              className="max-h-64 w-auto object-cover"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveAttachment(imgUrl, imgName, m.fileMime)}
                            className={`inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer ${
                              isMine ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            <Download className="w-3 h-3" />
                            <span>{language === 'bn' ? 'সেভ' : 'Save'}</span>
                          </button>
                        </div>
                      );
                    })()}

                    {m.kind === 'voice' && m.mediaUrl && (
                      <div className="flex flex-col gap-1 min-w-[215px]">
                        <audio controls src={resolveMediaUrl(m.mediaUrl)} className="h-9 w-full" />
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            isMine ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {t.voiceMessage}
                          {m.mediaDuration ? ` · ${formatDuration(m.mediaDuration)}` : ''}
                        </span>
                      </div>
                    )}

                    {m.kind === 'file' && m.mediaUrl && (() => {
                      const fileUrl = resolveMediaUrl(m.mediaUrl);
                      const fName = m.fileName || m.text || 'Attachment';
                      const fMime = resolveMimeType(fName, m.fileMime);

                      if (isVideoAttachment(fName, fMime)) {
                        return (
                          <div className="space-y-1.5">
                            <video
                              src={fileUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="max-h-64 w-full max-w-[260px] rounded-xl bg-black"
                            />
                            <div
                              className={`flex items-center justify-between gap-2 text-[11px] tabular-nums ${
                                isMine ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              <span className="truncate max-w-[165px]">
                                {fName}
                                {m.fileSize ? ` · ${formatBytesCompact(m.fileSize)}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleSaveAttachment(fileUrl, fName, fMime)}
                                className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer shrink-0"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{language === 'bn' ? 'সেভ' : 'Save'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      }

                      if (isAudioAttachment(fName, fMime)) {
                        return (
                          <div className="space-y-1.5 min-w-[220px]">
                            <audio controls src={fileUrl} className="h-10 w-full" />
                            <div
                              className={`flex items-center justify-between gap-2 text-[11px] tabular-nums ${
                                isMine ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              <span className="truncate max-w-[160px]">{fName}</span>
                              <button
                                type="button"
                                onClick={() => void handleSaveAttachment(fileUrl, fName, fMime)}
                                className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer shrink-0"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{language === 'bn' ? 'সেভ' : 'Save'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      }

                      const badge = getFileBadgeLabel(fName, fMime);
                      const badgeCls =
                        badge === 'APK'
                          ? 'bg-emerald-600 text-white'
                          : badge === 'PDF'
                            ? 'bg-rose-600 text-white'
                            : badge === 'ZIP'
                              ? 'bg-amber-600 text-white'
                              : isMine
                                ? 'bg-white/20 text-white'
                                : 'bg-sky-100 text-[#1E96FC]';

                      return (
                        <button
                          type="button"
                          onClick={() => void handleSaveAttachment(fileUrl, fName, fMime)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 min-w-[215px] text-left cursor-pointer ${
                            isMine
                              ? 'bg-blue-700/50 text-white hover:bg-blue-700/70'
                              : 'bg-slate-50 border border-slate-200 text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold tracking-wide ${badgeCls}`}
                          >
                            {badge}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-medium truncate">{fName}</p>
                            <p
                              className={`text-[11px] tabular-nums ${
                                isMine ? 'text-blue-100' : 'text-slate-500'
                              }`}
                            >
                              {badge}
                              {m.fileSize ? ` · ${formatBytesCompact(m.fileSize)}` : ''}
                            </p>
                          </div>
                          <Download className="w-4 h-4 shrink-0 opacity-85" />
                        </button>
                      );
                    })()}

                    {m.kind === 'text' && (
                      <>
                        <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                          {renderTextWithLinks(m.text, isMine)}
                        </p>
                        {previewToRender && (
                          <LinkPreviewCard preview={previewToRender} isMine={isMine} />
                        )}
                      </>
                    )}
                  </>
                )}

                <div
                  className={`mt-1 flex items-center justify-end gap-1 text-[11px] font-mono tabular-nums ${
                    m.deletedForEveryone
                      ? 'text-slate-400'
                      : isMine
                        ? 'text-blue-100/90'
                        : 'text-slate-400'
                  }`}
                >
                  <span>{formatTime(m.createdAt)}</span>
                  {isMine && !m.deletedForEveryone && (
                    <span aria-label={m.status}>
                      {m.status === 'read' ? (
                        <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                      ) : m.status === 'delivered' ? (
                        <CheckCheck className="w-3.5 h-3.5 opacity-80" />
                      ) : (
                        <Check className="w-3.5 h-3.5 opacity-80" />
                      )}
                    </span>
                  )}
                </div>
              </div>

              {!isMine && (
                <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setActiveMsgMenuId(menuOpen ? null : m.id)}
                    aria-label={language === 'bn' ? 'মেসেজ অপশন' : 'Message options'}
                    className="w-7 h-7 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 flex items-center justify-center opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {menuOpen && (
                    <div
                      className="absolute left-0 bottom-full mb-1 z-30 w-44 rounded-xl bg-white border border-slate-200 shadow-xl py-1 text-xs text-slate-800"
                      role="menu"
                    >
                      {!m.deletedForEveryone && m.text && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(m.text);
                            setActiveMsgMenuId(null);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-slate-50 text-left cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>{language === 'bn' ? 'কপি করুন' : 'Copy'}</span>
                        </button>
                      )}
                      {onDeleteMessageForMe && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMsgMenuId(null);
                            onDeleteMessageForMe(m);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 hover:bg-rose-50 text-rose-600 text-left cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{language === 'bn' ? 'আমার থেকে ডিলিট' : 'Delete for me'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={listEndRef} />
      </div>

      {/* Optional upload/permission notice */}
      {mediaNotice && (
        <div className="px-4 py-2 bg-rose-50 border-t border-rose-100 flex items-center justify-between gap-2 text-xs text-rose-700">
          <span>{mediaNotice}</span>
          <button
            type="button"
            onClick={() => setMediaNotice('')}
            className="p-1 hover:bg-rose-100 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quick Emoji Row */}
      {showEmoji && (
        <div className="px-3 py-2 bg-white border-t border-slate-100 flex items-center gap-1 overflow-x-auto">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setText((prev) => prev + em)}
              className="min-w-[40px] min-h-[40px] text-xl rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Live Link Preview Draft Card (Facebook, TikTok, YouTube, Instagram, Web) */}
      {draftPreview && (
        <div className="px-3 sm:px-4 pt-2 pb-1 bg-white border-t border-slate-100">
          <div className="relative">
            <LinkPreviewCard preview={draftPreview} compact />
            <button
              type="button"
              onClick={() => {
                setDismissedPreviewUrl(draftPreview.url);
                setDraftPreview(null);
              }}
              aria-label="Remove link preview"
              className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/95 border border-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center shadow-sm cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {uploadPercent !== null && (
        <div className="mx-3 my-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2">
          <div className="flex justify-between text-xs font-medium text-[#1E96FC]">
            <span>{language === 'bn' ? 'স্ট্রিম আপলোড হচ্ছে...' : 'Streaming upload...'}</span>
            <span className="tabular-nums">{uploadPercent}%</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-sky-100">
            <div
              className="h-full bg-[#1E96FC] transition-all"
              style={{ width: `${uploadPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Composer Bar */}
      <div className="shrink-0 bg-white border-t border-slate-200 px-2.5 sm:px-4 py-2 pb-safe">
        {recording ? (
          <div className="flex items-center justify-between gap-3 h-12 px-2">
            <button
              type="button"
              onClick={() => stopVoiceRecording(true)}
              className="min-w-[44px] min-h-[44px] rounded-full hover:bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer"
              aria-label={t.cancel}
            >
              <Trash2 className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 text-sm font-medium text-rose-600">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span>{t.recordingVoice}</span>
              <span className="font-mono tabular-nums text-slate-800">
                {formatDuration(recordSec)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => stopVoiceRecording(false)}
              className="min-w-[44px] min-h-[44px] rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center cursor-pointer"
              aria-label={t.send}
            >
              <Square className="w-4 h-4 fill-white" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSend} className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setShowEmoji((v) => !v)}
              className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Emoji"
            >
              <Smile className="w-5 h-5" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              onChange={handleImageSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              aria-label={t.photoMessage}
              title={t.photoMessage}
            >
              <ImageIcon className="w-5 h-5" />
            </button>

            <input
              ref={attachInputRef}
              type="file"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => attachInputRef.current?.click()}
              className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              aria-label={language === 'bn' ? 'ফাইল পাঠান' : 'Attach file'}
              title={language === 'bn' ? 'ফাইল পাঠান' : 'Attach file'}
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => setStreamLinkOpen(true)}
              className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              aria-label={language === 'bn' ? 'স্ট্রিম লিংক শেয়ার করুন' : 'Share stream link'}
              title={language === 'bn' ? 'স্ট্রিম লিংক শেয়ার করুন' : 'Share stream link'}
            >
              <Link2 className="w-5 h-5" />
            </button>

            <input
              type="text"
              value={text}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={t.typeMessage}
              className="flex-1 min-w-0 h-11 px-4 rounded-full bg-slate-100 focus:bg-slate-50 border border-transparent focus:border-sky-300 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
            />

            {text.trim() ? (
              <button
                type="submit"
                className="min-w-[44px] min-h-[44px] rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                aria-label={t.send}
              >
                <Send className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={startVoiceRecording}
                className="min-w-[44px] min-h-[44px] rounded-full bg-[#3AA9F4] hover:bg-[#2563EB] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                aria-label={t.voiceMessage}
                title={t.voiceMessage}
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </form>
        )}
      </div>

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="absolute top-4 right-4 flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => void handleSaveAttachment(lightboxUrl, lightboxName)}
              className="min-h-[44px] px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{language === 'bn' ? 'সেভ' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              aria-label={t.close}
            >
              <X className="w-6 h-6" />
            </button>
          </div>
          <img
            src={lightboxUrl}
            alt={t.photoMessage}
            referrerPolicy="no-referrer"
            className="max-h-[88dvh] max-w-[92vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {streamLinkOpen && (
        <StreamLinkModal
          language={language}
          onClose={() => setStreamLinkOpen(false)}
          onSubmit={async (payload) => {
            const isImage = payload.kind === 'image';
            onSendMessage({
              kind: isImage ? 'image' : 'file',
              text: payload.caption || (isImage ? t.photoMessage : payload.fileName),
              mediaUrl: payload.streamUrl,
              fileName: payload.fileName,
              fileMime: payload.mimeType,
            });
          }}
        />
      )}
    </div>
  );
}
