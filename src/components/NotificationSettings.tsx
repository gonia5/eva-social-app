import React, { useState } from 'react';

interface NotificationSettingsProps {
  onBack?: () => void;
}

interface ToggleRowProps {
  title: string;
  subtitle?: string;
  state: boolean;
  setState: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function NotificationSettings({ onBack }: NotificationSettingsProps) {
  const navigate = (target: number | string) => {
    if (target === -1) {
      if (onBack) {
        onBack();
      } else {
        window.history.back();
      }
    }
  };

  // Real functional states (ready to be synced with Supabase later)
  const [likes, setLikes] = useState(true);
  const [comments, setComments] = useState(true);
  const [mentions, setMentions] = useState(true);
  const [directMessages, setDirectMessages] = useState(true);
  const [groupMessages, setGroupMessages] = useState(false);
  const [newFollowers, setNewFollowers] = useState(true);

  // Reusable Toggle Row (No icons needed for sub-settings, keeps it ultra-clean like iOS)
  const ToggleRow: React.FC<ToggleRowProps> = ({ title, subtitle, state, setState }) => (
    <div className="flex items-center justify-between p-4 bg-zinc-900/80 border-b border-zinc-800/50 last:border-none">
      <div className="flex flex-col">
        <span className="text-sm font-bold text-zinc-100">{title}</span>
        {subtitle && <span className="text-[10px] text-zinc-500">{subtitle}</span>}
      </div>
      <label className="relative inline-flex items-center cursor-pointer">
        <input
          type="checkbox"
          className="sr-only peer"
          checked={state}
          onChange={() => setState(!state)}
        />
        <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500"></div>
      </label>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 w-full h-[100dvh] bg-zinc-950 text-white overflow-y-auto scroll-container pb-24" dir="rtl">
      <div className="max-w-xl mx-auto w-full">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sticky top-0 bg-zinc-950/90 backdrop-blur-md z-10 border-b border-zinc-900">
          <div className="w-8"></div>
          <h1 className="text-lg font-bold">الإشعارات</h1>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-8 h-8 flex items-center justify-center active:scale-90 transition-transform tap-effect cursor-pointer"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <div className="p-4 flex flex-col gap-6">
          {/* Interactions Card */}
          <div className="flex flex-col gap-2">
            <h2 className="text-xs font-bold text-zinc-500 px-2">التفاعلات</h2>
            <div className="flex flex-col rounded-3xl overflow-hidden border border-zinc-800/50 shadow-lg">
              <ToggleRow title="الإعجابات" subtitle="عندما يعجب شخص بمنشورك أو Bishot" state={likes} setState={setLikes} />
              <ToggleRow title="التعليقات" subtitle="عندما يعلق شخص على محتواك" state={comments} setState={setComments} />
              <ToggleRow title="الإشارات (@)" subtitle="عندما يذكرك شخص في تعليق" state={mentions} setState={setMentions} />
            </div>
          </div>

          {/* Messages Card */}
          <div className="flex flex-col gap-2">
            <h2 className="text-xs font-bold text-zinc-500 px-2">الرسائل</h2>
            <div className="flex flex-col rounded-3xl overflow-hidden border border-zinc-800/50 shadow-lg">
              <ToggleRow title="الرسائل الخاصة" subtitle="رسائل من أصدقائك" state={directMessages} setState={setDirectMessages} />
              <ToggleRow title="رسائل المجموعات" subtitle="إشعارات المحادثات الجماعية" state={groupMessages} setState={setGroupMessages} />
            </div>
          </div>

          {/* Community Card */}
          <div className="flex flex-col gap-2">
            <h2 className="text-xs font-bold text-zinc-500 px-2">المجتمع</h2>
            <div className="flex flex-col rounded-3xl overflow-hidden border border-zinc-800/50 shadow-lg">
              <ToggleRow title="متابعون جدد" subtitle="عندما يبدأ شخص بمتابعتك" state={newFollowers} setState={setNewFollowers} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export { NotificationSettings };
