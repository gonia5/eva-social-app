import React, { useEffect, useState, useRef } from 'react';
import { Check, Loader2, Sparkles, AlertCircle } from 'lucide-react';
import { subscribeToUploads, UploadTask } from '../services/uploadManager';

export const FloatingUploadBar: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [task, setTask] = useState<UploadTask | null>(null);
  const [visible, setVisible] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);
  const dismissTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToUploads((activeTask) => {
      if (!activeTask) {
        setVisible(false);
        setIsDismissing(false);
        setTask(null);
        return;
      }

      setTask(activeTask);
      setVisible(true);
      setIsDismissing(false);

      if (activeTask.status === 'completed') {
        if (dismissTimeoutRef.current) clearTimeout(dismissTimeoutRef.current);
        // Shows green checkmark for 1.5 seconds, then smoothly slides up and disappears
        dismissTimeoutRef.current = setTimeout(() => {
          setIsDismissing(true);
          setTimeout(() => {
            setVisible(false);
            setIsDismissing(false);
          }, 400);
        }, 1500);
      } else if (activeTask.status === 'error') {
        if (dismissTimeoutRef.current) clearTimeout(dismissTimeoutRef.current);
        dismissTimeoutRef.current = setTimeout(() => {
          setIsDismissing(true);
          setTimeout(() => {
            setVisible(false);
            setIsDismissing(false);
          }, 400);
        }, 12000);
      }
    });

    return () => {
      unsubscribe();
      if (dismissTimeoutRef.current) clearTimeout(dismissTimeoutRef.current);
    };
  }, []);

  if (!visible || !task) return null;

  const isVideo = task.type === 'reels';
  const isComplete = task.status === 'completed';
  const isError = task.status === 'error';

  return (
    <div
      className={`transition-all duration-300 ease-out transform ${
        isDismissing ? '-translate-y-6 opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
      } ${className}`}
    >
      <div className={`min-h-[52px] py-1.5 bg-white/95 dark:bg-[#12121a]/95 border ${isError ? 'border-rose-500/50' : 'border-gray-200 dark:border-purple-500/20'} rounded-2xl mx-4 my-2 shadow-xl dark:shadow-2xl flex items-center px-3 gap-3 z-50`}>
        {/* Left/Right: Mini rounded thumbnail preview of the media */}
        <div className="w-9 h-9 rounded-xl overflow-hidden shrink-0 border border-gray-200 dark:border-white/10 bg-gray-100 dark:zinc-800 flex items-center justify-center relative">
          {task.previewUrl ? (
            isVideo ? (
              <video src={task.previewUrl} className="w-full h-full object-cover" muted playsInline />
            ) : (
              <img src={task.previewUrl} alt="" className="w-full h-full object-cover" />
            )
          ) : (
            <Sparkles className="w-4 h-4 text-purple-500" />
          )}
          {isComplete && (
            <div className="absolute inset-0 bg-emerald-500/40 backdrop-blur-[1px] flex items-center justify-center animate-in zoom-in duration-200">
              <Check className="w-4 h-4 text-white stroke-[3]" />
            </div>
          )}
        </div>

        {/* Center: Title with a micro animated progress bar in EVA's gradient */}
        <div className="flex-1 flex flex-col justify-center min-w-0" dir="rtl">
          <div className="flex items-center justify-between text-xs mb-1">
            <span
              className="font-bold text-gray-900 dark:text-white truncate text-right"
              title={isError && task.error ? `فشل النشر: ${task.error}` : undefined}
            >
              {isComplete
                ? 'تم النشر بنجاح!'
                : isError
                ? `فشل النشر: ${String(task.error || 'خطأ غير معروف')}`
                : task.title}
            </span>
            <span
              className={`text-[11px] font-semibold font-mono shrink-0 ml-2 ${
                isComplete ? 'text-emerald-500 dark:text-emerald-400' : isError ? 'text-rose-500 dark:text-rose-400' : 'text-purple-600 dark:text-purple-300'
              }`}
            >
              {isComplete ? '100%' : isError ? 'خطأ' : `${Math.round(task.progress)}%`}
            </span>
          </div>

          {/* Micro animated progress bar */}
          <div className="w-full h-1.5 bg-gray-200 dark:bg-zinc-800/80 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 rounded-full ${
                isComplete
                  ? 'bg-emerald-500 shadow-[0_0_8px_#34d399]'
                  : isError
                  ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'
                  : 'bg-gradient-to-r from-cyan-400 via-purple-500 to-pink-500 shadow-[0_0_8px_#a855f7]'
              }`}
              style={{ width: `${isComplete ? 100 : Math.max(8, task.progress)}%` }}
            />
          </div>

          {/* If there is an error, show the technical details directly */}
          {isError && task.error && (
            <div className="mt-1 text-[11px] font-mono text-rose-500 dark:text-rose-400 text-right break-words select-all leading-tight max-h-12 overflow-y-auto">
              {String(task.error)}
            </div>
          )}
        </div>

        {/* Completion state: green checkmark indicator */}
        <div className="shrink-0 flex items-center justify-center">
          {isComplete ? (
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shadow-[0_0_12px_rgba(16,185,129,0.5)] animate-in zoom-in duration-200">
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
          ) : isError ? (
            <div className="w-6 h-6 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center">
              <AlertCircle className="w-3.5 h-3.5" />
            </div>
          ) : (
            <Loader2 className="w-4 h-4 text-purple-400 animate-spin" />
          )}
        </div>
      </div>
    </div>
  );
};

export default FloatingUploadBar;
