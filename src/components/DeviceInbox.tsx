import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  Download,
  File as FileIcon,
  FileAudio,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Paperclip,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  classifyFileKind,
  clearDeviceInbox,
  deleteDeviceMessage,
  formatFileSize,
  loadMediaAsset,
  MAX_MESSAGE_TEXT_LENGTH,
  sendDeviceMediaMessage,
  sendDeviceStreamLinkMessage,
  sendDeviceTextMessage,
  subscribeDeviceMessages,
  type DeviceMessage,
  type DeviceMessageSender,
  type LoadedMediaAsset,
} from '../lib/deviceInbox';
import { api } from '../lib/api';
import {
  buildFallbackLinkPreview,
  extractFirstUrl,
  isSafeExternalUrl,
  normalizeUrlCandidate,
} from '../lib/linkPreview';
import { getFileBadgeLabel, resolveMimeType, saveAttachmentFile } from '../lib/mediaDownload';
import { playInboxPopSound } from '../lib/screenShereBridge';
import { FIRESTORE_QUOTA_MESSAGE, isFirestoreQuotaError } from '../lib/screenShereConfig';
import type { LinkPreviewData } from '../../shared/types';
import { LinkPreviewCard } from './LinkPreviewCard';
import { StreamLinkModal } from './StreamLinkModal';

interface DeviceInboxProps {
  deviceId: string;
  deviceName: string;
  avatar: ReactNode;
  viewerRole: DeviceMessageSender;
  onBack?: () => void;
  headerActions?: ReactNode;
  statusBadge?: ReactNode;
}

function formatMessageTime(ms: number): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

const INLINE_URL_SPLIT_REGEX =
  /((?:https?:\/\/[^\s<>"'()]+|(?:www\.)?(?:facebook\.com|fb\.watch|fb\.com|m\.facebook\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|youtube\.com|youtu\.be|instagram\.com)\/[^\s<>"'()]+))/gi;

const deviceLinkPreviewCache = new Map<string, LinkPreviewData>();

function renderDeviceTextWithLinks(text: string, isMine: boolean) {
  const parts = text.split(INLINE_URL_SPLIT_REGEX);
  return parts.map((part, idx) => {
    const normalized = idx % 2 === 1 ? normalizeUrlCandidate(part) : null;
    if (normalized && isSafeExternalUrl(normalized)) {
      return (
        <a
          key={`${idx}-${normalized}`}
          href={normalized}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline break-all font-medium ${
            isMine ? 'text-white decoration-white/75' : 'text-[#1E96FC] decoration-sky-400'
          }`}
        >
          {part}
        </a>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function DeviceLinkPreview({ url, isMine }: { url: string; isMine: boolean }) {
  const [preview, setPreview] = useState<LinkPreviewData | null>(
    () => deviceLinkPreviewCache.get(url) || buildFallbackLinkPreview(url)
  );

  useEffect(() => {
    const cached = deviceLinkPreviewCache.get(url);
    if (cached) {
      setPreview(cached);
      return;
    }
    const fallback = buildFallbackLinkPreview(url);
    setPreview(fallback);
    let cancelled = false;
    api
      .fetchLinkPreview(url)
      .then((res) => {
        if (!cancelled && res?.preview) {
          deviceLinkPreviewCache.set(url, res.preview);
          setPreview(res.preview);
        }
      })
      .catch(() => {
        // Keep branded fallback preview
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!preview) return null;
  return <LinkPreviewCard preview={preview} isMine={isMine} />;
}

async function performSaveAttachment(
  url: string,
  fileName: string,
  mimeType: string | undefined,
  onStatus: (msg: string | null, isError?: boolean) => void
): Promise<void> {
  try {
    const result = await saveAttachmentFile({
      url,
      fileName: fileName || 'download',
      mimeType: resolveMimeType(fileName || 'download', mimeType),
    });
    if (result.location) {
      onStatus(`Saved to ${result.location}`);
    } else {
      onStatus(`Saved ${fileName || 'file'}`);
    }
  } catch (err) {
    onStatus(err instanceof Error ? err.message : 'Could not save file.', true);
  }
}

function MessageMediaAttachment({
  deviceId,
  message,
  isMine,
  onPreviewImage,
  onSaveStatus,
}: {
  deviceId: string;
  message: DeviceMessage;
  isMine: boolean;
  onPreviewImage: (url: string, fileName: string, mimeType?: string) => void;
  onSaveStatus: (msg: string | null, isError?: boolean) => void;
}) {
  const [asset, setAsset] = useState<LoadedMediaAsset | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (message.status !== 'sent' || (!message.streamUrl && message.chunkCount <= 0)) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    loadMediaAsset(deviceId, message)
      .then((loaded) => {
        if (!cancelled) {
          setAsset(loaded);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('Failed to load attachment');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [deviceId, message, reloadNonce]);

  if (message.status === 'uploading') {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${
          isMine ? 'bg-sky-700/50 text-white' : 'bg-slate-100 text-slate-700'
        }`}
      >
        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        <span className="truncate font-medium">
          Uploading {message.fileName || 'media'} ({formatFileSize(message.fileSize)})
        </span>
      </div>
    );
  }

  if (loading && !asset) {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs ${
          isMine ? 'bg-sky-700/40 text-white/90' : 'bg-slate-100 text-slate-600'
        }`}
      >
        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        <span className="truncate">Loading {message.fileName || 'file'}...</span>
      </div>
    );
  }

  if (loadError || !asset) {
    return (
      <div
        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
          isMine ? 'bg-sky-700/40 text-white' : 'bg-slate-100 text-slate-700'
        }`}
      >
        <span className="truncate">{loadError || message.fileName}</span>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="font-semibold underline shrink-0 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (message.kind === 'image') {
    return (
      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => onPreviewImage(asset.url, message.fileName, asset.mimeType)}
          className="block overflow-hidden rounded-xl bg-black/5 cursor-pointer"
        >
          <img
            src={asset.url}
            alt={message.fileName || 'Image attachment'}
            className="max-h-72 w-full max-w-[280px] object-cover"
          />
        </button>
        <div
          className={`flex items-center justify-between gap-2 text-[11px] ${
            isMine ? 'text-sky-100' : 'text-slate-500'
          }`}
        >
          <span className="truncate max-w-[180px]">{message.fileName}</span>
          <button
            type="button"
            onClick={() =>
              void performSaveAttachment(asset.url, message.fileName, asset.mimeType, onSaveStatus)
            }
            className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>
    );
  }

  if (message.kind === 'video') {
    return (
      <div className="space-y-1.5">
        {asset.container === 'mpegts' ? (
          <div className="flex w-full max-w-[280px] flex-col items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-5 text-center text-white">
            <Film className="h-6 w-6 text-slate-300" />
            <p className="text-xs text-slate-300">
              Tap Save to view this video on your device.
            </p>
            <button
              type="button"
              onClick={() =>
                void performSaveAttachment(asset.url, message.fileName, asset.mimeType, onSaveStatus)
              }
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#1E96FC] px-3 text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save Video</span>
            </button>
          </div>
        ) : (
          <video
            src={asset.url}
            controls
            playsInline
            preload="metadata"
            className="max-h-72 w-full max-w-[280px] rounded-xl bg-black"
          />
        )}
        <div
          className={`flex items-center justify-between gap-2 text-[11px] tabular-nums ${
            isMine ? 'text-sky-100' : 'text-slate-500'
          }`}
        >
          <span className="truncate max-w-[170px]">
            {message.fileName} · {formatFileSize(message.fileSize)}
          </span>
          <button
            type="button"
            onClick={() =>
              void performSaveAttachment(asset.url, message.fileName, asset.mimeType, onSaveStatus)
            }
            className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>
    );
  }

  if (message.kind === 'audio') {
    return (
      <div className="space-y-1.5 min-w-[220px]">
        <audio src={asset.url} controls className="w-full h-10" />
        <div
          className={`flex items-center justify-between gap-2 text-[11px] tabular-nums ${
            isMine ? 'text-sky-100' : 'text-slate-500'
          }`}
        >
          <span className="truncate max-w-[160px]">{message.fileName}</span>
          <button
            type="button"
            onClick={() =>
              void performSaveAttachment(asset.url, message.fileName, asset.mimeType, onSaveStatus)
            }
            className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>
    );
  }

  const badge = getFileBadgeLabel(message.fileName, message.mimeType);
  const badgeColor =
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
      onClick={() =>
        void performSaveAttachment(asset.url, message.fileName, asset.mimeType, onSaveStatus)
      }
      className={`flex w-full min-w-[220px] items-center gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer ${
        isMine ? 'bg-sky-700/50 text-white hover:bg-sky-700/65' : 'bg-slate-100 text-slate-900 hover:bg-slate-200/70'
      }`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold tracking-wide ${badgeColor}`}
      >
        {badge}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{message.fileName || 'Attachment'}</p>
        <p className={`text-[11px] tabular-nums ${isMine ? 'text-sky-100' : 'text-slate-500'}`}>
          {badge} · {formatFileSize(message.fileSize)}
        </p>
      </div>
      <Download className="h-4 w-4 shrink-0 opacity-85" />
    </button>
  );
}

export function DeviceInbox({
  deviceId,
  deviceName,
  avatar,
  viewerRole,
  onBack,
  headerActions,
  statusBadge,
}: DeviceInboxProps) {
  const [messages, setMessages] = useState<DeviceMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [textInput, setTextInput] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [syncRetryNonce, setSyncRetryNonce] = useState(0);
  const [lightbox, setLightbox] = useState<{ url: string; fileName: string; mimeType?: string } | null>(null);
  const [streamLinkOpen, setStreamLinkOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [draftPreview, setDraftPreview] = useState<LinkPreviewData | null>(null);
  const [dismissedPreviewUrl, setDismissedPreviewUrl] = useState<string | null>(null);
  const saveToastTimerRef = useRef<number | null>(null);

  const showSaveStatus = useCallback((msg: string | null, isError?: boolean) => {
    if (!msg) return;
    if (isError) {
      setErrorBanner(msg);
      return;
    }
    setSaveToast(msg);
    if (saveToastTimerRef.current) window.clearTimeout(saveToastTimerRef.current);
    saveToastTimerRef.current = window.setTimeout(() => setSaveToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (saveToastTimerRef.current) window.clearTimeout(saveToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const detected = extractFirstUrl(textInput);
    if (!detected) {
      setDraftPreview(null);
      setDismissedPreviewUrl(null);
      return;
    }
    if (dismissedPreviewUrl === detected) {
      setDraftPreview(null);
      return;
    }
    const cached = deviceLinkPreviewCache.get(detected);
    if (cached) {
      setDraftPreview(cached);
      return;
    }
    setDraftPreview(buildFallbackLinkPreview(detected));
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .fetchLinkPreview(detected)
        .then((res) => {
          if (!cancelled && res?.preview) {
            deviceLinkPreviewCache.set(detected, res.preview);
            setDraftPreview(res.preview);
          }
        })
        .catch(() => {
          // Keep fallback preview
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [textInput, dismissedPreviewUrl]);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);
  const baselineLoadedRef = useRef(false);
  const seenIncomingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setMessages([]);
    setLoadingList(true);
    setErrorBanner(null);
    prevCountRef.current = 0;
    baselineLoadedRef.current = false;
    seenIncomingIdsRef.current.clear();

    const unsub = subscribeDeviceMessages(
      deviceId,
      (list) => {
        const incomingSent = list.filter((m) => m.sender !== viewerRole && m.status === 'sent');
        if (!baselineLoadedRef.current) {
          baselineLoadedRef.current = true;
          for (const m of incomingSent) seenIncomingIdsRef.current.add(m.messageId);
        } else {
          let hasNew = false;
          for (const m of incomingSent) {
            if (!seenIncomingIdsRef.current.has(m.messageId)) {
              seenIncomingIdsRef.current.add(m.messageId);
              hasNew = true;
            }
          }
          if (hasNew && document.visibilityState === 'visible') {
            playInboxPopSound();
          }
        }
        setMessages(list);
        setLoadingList(false);
      },
      (err) => {
        setLoadingList(false);
        setErrorBanner(
          isFirestoreQuotaError(err)
            ? FIRESTORE_QUOTA_MESSAGE
            : 'Unable to sync messages right now.'
        );
      }
    );

    return () => unsub();
  }, [deviceId, viewerRole, syncRetryNonce]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      threadEndRef.current?.scrollIntoView({
        behavior: prevCountRef.current === 0 ? 'auto' : 'smooth',
      });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const stageIncomingFiles = useCallback((files: FileList | File[]) => {
    const valid = Array.from(files).filter((file) => file.size > 0);
    if (valid.length > 0) {
      setErrorBanner(null);
      setStagedFiles((prev) => [...prev, ...valid].slice(0, 6));
    }
  }, []);

  const handleSend = useCallback(
    async (e?: FormEvent) => {
      e?.preventDefault();
      if (sending) return;
      const trimmedText = textInput.trim();
      if (!trimmedText && stagedFiles.length === 0) return;

      setSending(true);
      setErrorBanner(null);
      try {
        if (stagedFiles.length > 0) {
          const filesToSend = [...stagedFiles];
          setTextInput('');
          setStagedFiles([]);
          for (let i = 0; i < filesToSend.length; i++) {
            await sendDeviceMediaMessage(
              deviceId,
              viewerRole,
              filesToSend[i],
              i === 0 ? trimmedText : undefined,
              (pct) => setUploadPercent(pct)
            );
          }
        } else {
          setTextInput('');
          await sendDeviceTextMessage(deviceId, viewerRole, trimmedText);
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to send message.');
      } finally {
        setSending(false);
        setUploadPercent(null);
        setDraftPreview(null);
        setDismissedPreviewUrl(null);
      }
    },
    [deviceId, sending, stagedFiles, textInput, viewerRole]
  );

  const handleDeleteSingle = async (messageId: string) => {
    if (deletingMsgId) return;
    setDeletingMsgId(messageId);
    try {
      await deleteDeviceMessage(deviceId, messageId);
      setConfirmDeleteMsgId(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete message.');
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleClearAll = async () => {
    if (clearingAll) return;
    setClearingAll(true);
    try {
      await clearDeviceInbox(deviceId);
      setConfirmClearAll(false);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to clear inbox.');
    } finally {
      setClearingAll(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      e.preventDefault();
      stageIncomingFiles(items);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer?.files?.length) stageIncomingFiles(e.dataTransfer.files);
  };

  return (
    <div
      className="relative flex h-full w-full flex-col bg-white text-slate-900"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <header className="shrink-0 flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-5 py-2.5 pt-safe">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex h-10 w-10 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          {avatar}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[15px] font-bold text-slate-900">{deviceName}</h2>
              {statusBadge}
            </div>
            <p className="truncate text-[11px] font-mono text-slate-500">{deviceId}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearAll((prev) => !prev)}
              aria-label="Clear inbox messages"
              className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="h-[18px] w-[18px]" />
            </button>
          )}
          {headerActions}
        </div>
      </header>

      {confirmClearAll && (
        <div className="flex items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
          <span className="font-medium">Delete all messages?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearAll(false)}
              className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearingAll}
              onClick={() => void handleClearAll()}
              className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {clearingAll ? 'Deleting...' : 'Delete All'}
            </button>
          </div>
        </div>
      )}

      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-sky-500/10 border-2 border-dashed border-[#1E96FC]">
          <div className="rounded-2xl bg-white px-5 py-3 shadow-lg text-sm font-semibold text-slate-900">
            Drop photo, video, or file to send
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto bg-[#F7F9FC] px-3 sm:px-5 py-4 space-y-3 imo-scroll">
        {loadingList ? (
          <div className="flex h-full items-center justify-center py-12 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            <span className="text-sm">Loading messages...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-12 text-center px-4">
            <div className="mb-3">{avatar}</div>
            <p className="text-base font-bold text-slate-900">{deviceName}</p>
            <p className="mt-1 text-xs font-mono text-slate-500">{deviceId}</p>
            <p className="mt-2.5 max-w-xs text-sm text-slate-500">
              Send a message, photo, video, or call directly to NUSRAT JAHAN.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender === viewerRole;
            const hasMedia =
              msg.kind !== 'text' && (msg.chunkCount > 0 || Boolean(msg.streamUrl));
            return (
              <div
                key={msg.messageId}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 ${
                    isMine
                      ? 'bg-[#1E96FC] text-white rounded-br-md'
                      : 'bg-white border border-slate-200 text-slate-900 rounded-bl-md'
                  }`}
                >
                  {hasMedia && (
                    <MessageMediaAttachment
                      deviceId={deviceId}
                      message={msg}
                      isMine={isMine}
                      onPreviewImage={(url, fileName, mimeType) =>
                        setLightbox({ url, fileName, mimeType })
                      }
                      onSaveStatus={showSaveStatus}
                    />
                  )}
                  {msg.text && (() => {
                    const firstUrl = extractFirstUrl(msg.text);
                    return (
                      <>
                        <p
                          className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed ${
                            hasMedia ? 'mt-2' : ''
                          }`}
                        >
                          {renderDeviceTextWithLinks(msg.text, isMine)}
                        </p>
                        {firstUrl && <DeviceLinkPreview url={firstUrl} isMine={isMine} />}
                      </>
                    );
                  })()}
                </div>

                <div
                  className={`mt-1 flex items-center gap-2 px-1 text-[11px] text-slate-400 ${
                    isMine ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {msg.createdAtMs > 0 && (
                    <span className="tabular-nums">{formatMessageTime(msg.createdAtMs)}</span>
                  )}
                  {confirmDeleteMsgId === msg.messageId ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-50 px-2 py-0.5 text-rose-700 border border-rose-200">
                      <button
                        type="button"
                        disabled={deletingMsgId === msg.messageId}
                        onClick={() => void handleDeleteSingle(msg.messageId)}
                        className="font-semibold cursor-pointer"
                      >
                        {deletingMsgId === msg.messageId ? '...' : 'Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMsgId(null)}
                        className="text-slate-500 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMsgId(msg.messageId)}
                      aria-label="Delete message"
                      className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={threadEndRef} />
      </div>

      {saveToast && (
        <div className="mx-3 my-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {saveToast}
        </div>
      )}

      {errorBanner && (
        <div className="mx-3 my-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <span>{errorBanner}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSyncRetryNonce((n) => n + 1)}
              className="rounded-lg border border-rose-200 bg-white px-2 py-1 font-semibold cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Dismiss error"
              className="p-1 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {uploadPercent !== null && (
        <div className="mx-3 my-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2">
          <div className="flex justify-between text-xs font-medium text-[#1E96FC]">
            <span>Sending attachment...</span>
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

      {stagedFiles.length > 0 && (
        <div className="border-t border-slate-200 bg-white px-3 pt-2 pb-1 flex items-center gap-2 overflow-x-auto">
          {stagedFiles.map((file, idx) => {
            const kind = classifyFileKind(file.name, file.type);
            return (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs shrink-0 max-w-[200px]"
              >
                {kind === 'image' ? (
                  <ImageIcon className="h-4 w-4 text-[#1E96FC] shrink-0" />
                ) : kind === 'video' ? (
                  <Film className="h-4 w-4 text-[#1E96FC] shrink-0" />
                ) : kind === 'audio' ? (
                  <FileAudio className="h-4 w-4 text-[#1E96FC] shrink-0" />
                ) : (
                  <FileIcon className="h-4 w-4 text-[#1E96FC] shrink-0" />
                )}
                <span className="truncate font-medium text-slate-800">{file.name}</span>
                <button
                  type="button"
                  onClick={() => setStagedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Remove ${file.name}`}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {draftPreview && (
        <div className="border-t border-slate-100 bg-white px-3 pt-2 pb-1">
          <div className="relative">
            <LinkPreviewCard preview={draftPreview} compact />
            <button
              type="button"
              onClick={() => {
                setDismissedPreviewUrl(draftPreview.url);
                setDraftPreview(null);
              }}
              aria-label="Remove link preview"
              className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-500 hover:text-slate-800 shadow-sm cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSend(e)}
        className="shrink-0 flex items-end gap-1.5 border-t border-slate-200 bg-white px-2.5 py-2 pb-safe"
      >
        <input
          ref={mediaInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) stageIncomingFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) stageIncomingFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => mediaInputRef.current?.click()}
          disabled={sending}
          aria-label="Send photo or video"
          className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-[#1E96FC] cursor-pointer shrink-0"
        >
          <ImageIcon className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
          aria-label="Attach file"
          title="Attach APK, PDF, document, or any file"
          className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-[#1E96FC] cursor-pointer shrink-0"
        >
          <Paperclip className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setStreamLinkOpen(true)}
          disabled={sending}
          aria-label="Share stream link"
          title="Share stream link (no MB limit)"
          className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 hover:text-[#1E96FC] cursor-pointer shrink-0"
        >
          <Link2 className="h-5 w-5" />
        </button>

        <textarea
          value={textInput}
          onChange={(e) => setTextInput(e.target.value.slice(0, MAX_MESSAGE_TEXT_LENGTH))}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          rows={1}
          placeholder="Message..."
          className="min-h-[42px] max-h-28 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E96FC] focus:bg-white focus:outline-none"
        />

        <button
          type="submit"
          disabled={sending || (!textInput.trim() && stagedFiles.length === 0)}
          aria-label="Send message"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E96FC] text-white hover:bg-[#0D84EA] disabled:opacity-40 cursor-pointer shrink-0"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>

      {lightbox && (
        <div
          className="fixed inset-0 z-[80] flex flex-col bg-black/90"
          onClick={() => setLightbox(null)}
        >
          <div
            className="flex items-center justify-between gap-3 px-4 py-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="truncate text-sm font-medium">{lightbox.fileName}</p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void performSaveAttachment(
                    lightbox.url,
                    lightbox.fileName,
                    lightbox.mimeType,
                    showSaveStatus
                  )
                }
                className="flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-medium cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close preview"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="flex flex-1 items-center justify-center p-4 overflow-hidden">
            <img
              src={lightbox.url}
              alt={lightbox.fileName}
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full object-contain rounded-lg"
            />
          </div>
        </div>
      )}

      {streamLinkOpen && (
        <StreamLinkModal
          onClose={() => setStreamLinkOpen(false)}
          onSubmit={async (payload) => {
            await sendDeviceStreamLinkMessage(deviceId, viewerRole, payload);
            showSaveStatus('Stream link sent to inbox');
          }}
        />
      )}
    </div>
  );
}
