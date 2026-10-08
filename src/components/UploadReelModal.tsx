import React, { useState, useRef } from 'react';
import { useEva } from '../context/EvaContext';
import { X, UploadCloud, Film, Music, Sparkles, Check, AlertCircle } from 'lucide-react';

export const UploadReelModal: React.FC = () => {
  const { isUploadReelOpen, setIsUploadReelOpen, createReel, currentUser } = useEva();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [musicTitle, setMusicTitle] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStatusText, setUploadStatusText] = useState<string>('جارٍ رفع الفيديو إلى السحابة...');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isUploadReelOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setErrorMsg('يرجى اختيار ملف فيديو صالح (MP4, WebM)');
      return;
    }

    setErrorMsg('');
    setSelectedFile(file);
    const previewUrl = URL.createObjectURL(file);
    setVideoPreviewUrl(previewUrl);
  };

  const handleClose = () => {
    if (isUploading) return;
    setIsUploadReelOpen(false);
    setSelectedFile(null);
    setVideoPreviewUrl('');
    setCaption('');
    setMusicTitle('');
    setIsUploading(false);
    setUploadProgress(0);
    setUploadStatusText('جارٍ رفع الفيديو إلى السحابة...');
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
    if (!activeUser || !activeUser.id) {
      setErrorMsg('يرجى تسجيل الدخول أولاً');
      return;
    }

    if (!selectedFile) {
      setErrorMsg('يرجى اختيار ملف فيديو للرفع');
      return;
    }

    setIsUploading(true);
    setErrorMsg('');
    setUploadProgress(15);
    setUploadStatusText('جارٍ رفع الفيديو إلى السحابة...');

    // Steady progressive animation during cloud upload
    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 88) {
          clearInterval(interval);
          return 88;
        }
        return prev + 12;
      });
    }, 250);

    try {
      const defaultMusic = musicTitle.trim() || `صوت أصلي - ${activeUser.username || activeUser.name || 'عضو إيفا'} 🎵`;
      const success = await createReel(selectedFile, caption, defaultMusic);

      clearInterval(interval);

      if (success) {
        setUploadProgress(100);
        setUploadStatusText('تم نشر الريلز بنجاح ✨');
        handleClose();
      } else {
        setIsUploading(false);
        setUploadProgress(0);
      }
    } catch (err: any) {
      clearInterval(interval);
      setIsUploading(false);
      setUploadProgress(0);
      setErrorMsg(err?.message || 'فشل رفع الفيديو إلى التخزين السحابي');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg glass-card rounded-3xl border border-violet-500/30 bg-[#0B0A18]/95 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.9),0_0_30px_rgba(168,85,247,0.3)] space-y-4 relative max-h-[90vh] overflow-y-auto no-scrollbar">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-600 text-white shadow-md shadow-pink-500/20">
              <Film className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>رفع ريلز جديد في EVA</span>
                <Sparkles className="w-4 h-4 text-pink-400" />
              </h3>
              <p className="text-[11px] text-slate-400">شارك فيديو قصير وممتع مع كافة أعضاء المجتمع</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isUploading}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/20 transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Video Selection / Preview Zone */}
          {!videoPreviewUrl ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-violet-500/40 hover:border-pink-500/70 rounded-3xl p-8 text-center cursor-pointer bg-[#121026]/60 hover:bg-[#181432]/80 transition-all flex flex-col items-center justify-center gap-3 group shadow-inner"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/mkv"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-14 h-14 rounded-2xl bg-violet-950/80 border border-violet-500/30 flex items-center justify-center text-pink-400 group-hover:scale-110 transition-transform shadow-lg shadow-purple-600/30">
                <UploadCloud className="w-7 h-7" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white group-hover:text-pink-300 transition-colors">
                  انقر هنا لاختيار فيديو الريلز من جهازك
                </h4>
                <p className="text-[11px] text-slate-400 mt-1">يدعم ملفات MP4 و WebM (يفضل فيديو عمودي 9:16)</p>
              </div>
            </div>
          ) : (
            <div className="relative rounded-3xl overflow-hidden border border-violet-500/30 bg-black aspect-[9/12] max-h-72 mx-auto flex items-center justify-center group shadow-xl">
              <video
                key={videoPreviewUrl}
                controls
                playsInline
                className="w-full h-full object-cover"
              >
                <source src={videoPreviewUrl} type="video/mp4" />
              </video>
              {!isUploading && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setVideoPreviewUrl('');
                  }}
                  className="absolute top-3 end-3 p-2 rounded-full bg-black/70 text-white hover:bg-rose-600 transition-colors shadow-lg"
                  title="تغيير الفيديو"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Caption Input */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5">
              الوصف والوسوم (Caption):
            </label>
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="اكتب وصفاً جذاباً للريلز أو أضف هاشتاقات مثل #EVA_Reels #نيون..."
              rows={2}
              disabled={isUploading}
              className="w-full bg-[#121026] border border-violet-500/25 focus:border-pink-500/60 rounded-2xl p-3 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all shadow-inner resize-none"
            />
          </div>

          {/* Music Title Input */}
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-pink-400" />
              <span>اسم الصوت الموسيقي (اختياري):</span>
            </label>
            <input
              type="text"
              value={musicTitle}
              onChange={(e) => setMusicTitle(e.target.value)}
              placeholder={`صوت أصلي - ${currentUser?.username || 'عضو إيفا'} 🎵`}
              disabled={isUploading}
              className="w-full bg-[#121026] border border-violet-500/25 focus:border-pink-500/60 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all shadow-inner"
            />
          </div>

          {/* Upload Progress Bar */}
          {isUploading && (
            <div className="space-y-2 p-3 rounded-2xl bg-violet-950/40 border border-violet-500/30">
              <div className="flex items-center justify-between text-xs font-bold text-violet-300">
                <div className="flex items-center gap-2">
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-pink-400 border-t-transparent animate-spin" />
                  <span>{uploadStatusText}</span>
                </div>
                <span className="font-mono text-pink-400">{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-violet-950/80 overflow-hidden border border-violet-500/30">
                <div
                  className="h-full bg-gradient-to-r from-violet-500 via-pink-500 to-amber-400 transition-all duration-300 rounded-full"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-400 text-center">
                يرجى الانتظار وعدم إغلاق النافذة حتى اكتمال رفع الفيديو إلى التخزين السحابي
              </p>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isUploading}
              className="flex-1 py-2.5 rounded-2xl text-xs font-bold bg-[#14112B] hover:bg-violet-950/60 text-slate-300 border border-violet-500/20 transition-all active:scale-95 disabled:opacity-40"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={!selectedFile || isUploading}
              className="flex-1 py-2.5 rounded-2xl text-xs font-bold gradient-neon text-white shadow-lg shadow-purple-600/40 hover:opacity-95 active:scale-95 transition-all disabled:opacity-40 flex items-center justify-center gap-2"
            >
              {isUploading ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>جاري الرفع...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>نشر الريلز الآن</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
