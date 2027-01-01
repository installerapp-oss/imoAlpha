import { useState } from 'react';
import { Send, X } from 'lucide-react';
import type { Language } from '../../shared/types';
import type { StoryItem } from '../lib/chatListHelpers';
import { Avatar } from './Avatar';

interface StoryModalProps {
  mode: 'compose' | 'view';
  story?: StoryItem | null;
  language: Language;
  onPostStory: (caption: string) => void;
  onClose: () => void;
}

export function StoryModal({ mode, story, language, onPostStory, onClose }: StoryModalProps) {
  const [caption, setCaption] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = caption.trim();
    if (!trimmed) return;
    onPostStory(trimmed);
    setCaption('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            {mode === 'compose'
              ? language === 'bn'
                ? 'আপনার স্টোরি শেয়ার করুন'
                : 'Share a Story'
              : story?.name || (language === 'bn' ? 'স্টোরি' : 'Story')}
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

        {mode === 'compose' ? (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={140}
              rows={3}
              autoFocus
              placeholder={
                language === 'bn'
                  ? 'আজকের আপডেট লিখুন...'
                  : 'Write a quick status update for friends...'
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#1E96FC] focus:outline-none p-3.5 text-sm text-slate-900 resize-none"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400 tabular-nums">{caption.length}/140</span>
              <button
                type="submit"
                disabled={!caption.trim()}
                className="min-h-[42px] px-5 rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{language === 'bn' ? 'পোস্ট করুন' : 'Post Story'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 text-center space-y-4">
            {story && (
              <>
                <div className="flex justify-center">
                  <Avatar name={story.name} color={story.avatarColor} size="xl" online={story.online} />
                </div>
                <p className="text-base font-semibold text-slate-900">{story.name}</p>
                <div className="p-4 rounded-2xl bg-sky-50 border border-sky-100 text-sm text-slate-700 leading-relaxed">
                  {story.caption ||
                    (language === 'bn'
                      ? 'এখন imo alpha-তে অনলাইনে আছেন।'
                      : 'Active now on imo alpha.')}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
