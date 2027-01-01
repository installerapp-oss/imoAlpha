import { Camera, Plus, Orbit } from 'lucide-react';
import type { Language } from '../../shared/types';
import { formatShortStoryName, type StoryItem } from '../lib/chatListHelpers';
import { Avatar } from './Avatar';

interface StoryStripProps {
  stories: StoryItem[];
  hasOwnStory: boolean;
  language: Language;
  showPlanet?: boolean;
  onAddStory: () => void;
  onOpenStory: (story: StoryItem) => void;
  onOpenPlanet: () => void;
}

export function StoryStrip({
  stories,
  hasOwnStory,
  language,
  showPlanet = true,
  onAddStory,
  onOpenStory,
  onOpenPlanet,
}: StoryStripProps) {
  const leadStories = stories.slice(0, 1);
  const trailingStories = stories.slice(1, 3);

  const renderStoryItem = (story: StoryItem) => {
    const hasActiveRing = Boolean(story.imageUrl || story.unreadCount);
    return (
      <button
        key={story.id}
        type="button"
        onClick={() => onOpenStory(story)}
        className="w-[68px] flex flex-col items-center group cursor-pointer focus-visible:outline-none shrink-0"
        aria-label={story.name}
      >
        <span className="relative w-[56px] h-[56px] inline-flex items-center justify-center">
          <span
            className={`w-[56px] h-[56px] rounded-full p-[2px] flex items-center justify-center ${
              hasActiveRing ? 'bg-gradient-to-tr from-[#3FD24D] to-[#1E96FC]' : 'bg-slate-200'
            }`}
          >
            <span className="w-full h-full rounded-full bg-white p-[1.5px] flex items-center justify-center overflow-hidden">
              {story.imageUrl ? (
                <img
                  src={story.imageUrl}
                  alt={story.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <Avatar
                  name={story.name}
                  color={story.avatarColor}
                  size="md"
                  className="w-full h-full [&>div]:w-full [&>div]:h-full [&>div]:text-sm"
                />
              )}
            </span>
          </span>
          {Boolean(story.unreadCount && story.unreadCount > 0) && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-[#3FD24D] text-[#052E16] border-2 border-white text-[10.5px] font-bold leading-none tabular-nums inline-flex items-center justify-center">
              {story.unreadCount}
            </span>
          )}
        </span>
        <span className="mt-1.5 text-[12px] font-medium text-slate-800 leading-tight truncate max-w-[68px]">
          {formatShortStoryName(story.name, 11)}
        </span>
      </button>
    );
  };

  return (
    <section
      aria-label={language === 'bn' ? 'স্টোরি' : 'Stories'}
      className="shrink-0 bg-white border-b border-slate-100 px-3.5 pt-3.5 pb-3 overflow-x-auto imo-scroll"
    >
      <div className="flex items-start gap-3">
        {/* Story (+) Button */}
        <button
          type="button"
          onClick={onAddStory}
          className="w-[62px] flex flex-col items-center group cursor-pointer focus-visible:outline-none shrink-0"
          aria-label={language === 'bn' ? 'স্টোরি যোগ করুন' : 'Add Story'}
        >
          <span
            className={`relative w-[56px] h-[56px] rounded-full flex items-center justify-center transition-colors ${
              hasOwnStory
                ? 'bg-sky-50 ring-2 ring-[#1E96FC] ring-offset-2 ring-offset-white'
                : 'bg-[#EEF1F5] group-hover:bg-slate-200/80'
            }`}
          >
            <Camera
              className={`w-[24px] h-[24px] ${
                hasOwnStory ? 'text-[#1E96FC]' : 'text-slate-700'
              }`}
              strokeWidth={2}
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-[21px] h-[21px] rounded-full bg-[#1E96FC] text-white border-2 border-white flex items-center justify-center shadow-sm">
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
            </span>
          </span>
          <span className="mt-1.5 text-[12px] font-medium text-slate-800 leading-tight truncate max-w-[64px]">
            {language === 'bn' ? 'স্টোরি' : 'Story'}
          </span>
        </button>

        {/* Primary Contact Story (matches reference layout) */}
        {leadStories.map(renderStoryItem)}

        {/* Planet / Live Rooms Shortcut Circle (controlled by Functions > Planet setting) */}
        {showPlanet && (
          <button
            type="button"
            onClick={onOpenPlanet}
            className="w-[62px] flex flex-col items-center group cursor-pointer focus-visible:outline-none shrink-0"
            aria-label={language === 'bn' ? 'প্ল্যানেট / লাইভ রুম' : 'Planet / Live Rooms'}
          >
            <span className="relative w-[56px] h-[56px] rounded-full p-[2px] bg-[#3FD24D] flex items-center justify-center">
              <span className="w-full h-full rounded-full bg-[#ECFDF3] border-[1.5px] border-white flex flex-col items-center justify-center text-emerald-700 group-hover:bg-emerald-100/80 transition-colors">
                <Orbit className="w-5 h-5 text-[#16A34A]" strokeWidth={2.2} />
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 w-[21px] h-[21px] rounded-full bg-[#3FD24D] text-white border-2 border-white flex items-center justify-center">
                <Orbit className="w-3 h-3 text-[#052E16] stroke-[2.5]" />
              </span>
            </span>
            <span className="mt-1.5 text-[12px] font-medium text-slate-800 leading-tight truncate max-w-[64px]">
              {language === 'bn' ? 'প্ল্যানেট' : 'Planet'}
            </span>
          </button>
        )}

        {/* Additional Stories */}
        {trailingStories.map(renderStoryItem)}
      </div>
    </section>
  );
}
