import React, { useState } from 'react';
import {
  Tv,
  ExternalLink,
  Copy,
  Check,
  X,
  Sparkles,
  MonitorPlay,
  Maximize2,
  Share2,
} from 'lucide-react';

interface MonitorModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  onSwitchToMonitorMode: () => void;
}

export const MonitorModal: React.FC<MonitorModalProps> = ({
  isOpen,
  onClose,
  roomId,
  onSwitchToMonitorMode,
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const defaultBaseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`.replace(/\/$/, '')
      : '';

  const monitorUrl = `${defaultBaseUrl}?room=${encodeURIComponent(roomId)}&monitor=1`;

  const handleOpenPopoutWindow = () => {
    const width = 1280;
    const height = 720;
    const left = (window.screen.width - width) / 2;
    const top = (window.screen.height - height) / 2;

    const popup = window.open(
      monitorUrl,
      `KaraokeMonitor_${roomId}`,
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes`
    );

    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      // If blocked by browser popup blocker, open in new tab
      window.open(monitorUrl, '_blank');
    }
    onClose();
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(monitorUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl shadow-rose-950/30 flex flex-col gap-5 relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors"
          title="ปิด"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 via-rose-500 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/25 text-white shrink-0">
            <Tv className="w-6 h-6" />
          </div>
          <div className="space-y-1 pr-6">
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <span>หน้าจอแยก (โหมดรับชม / Monitor)</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                VIEW ONLY
              </span>
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              หน้าจอสำหรับรับชมวิดีโอหรือเนื้อเพลงโดยเฉพาะ เหมาะสำหรับต่อสาย HDMI ขึ้นจอ TV หรือโปรเจกเตอร์ เล่นเพลงและซิงค์เวลาพร้อมหน้าจอหลักทันทีแบบเรียลไทม์
            </p>
          </div>
        </div>

        {/* Action Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Option 1: Popout Window */}
          <button
            onClick={handleOpenPopoutWindow}
            className="p-4 rounded-2xl bg-gradient-to-br from-indigo-600/90 to-rose-600/90 hover:from-indigo-500 hover:to-rose-500 border border-indigo-400/40 text-white flex flex-col items-start gap-2 shadow-lg shadow-indigo-600/20 active:scale-[0.98] transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center group-hover:scale-110 transition-transform">
              <ExternalLink className="w-5 h-5 text-white" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>เปิดหน้าต่างใหม่</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/20">แนะนำ</span>
              </h4>
              <p className="text-[11px] text-indigo-100 mt-0.5 opacity-90 leading-tight">
                เปิดหน้าต่าง Pop-out แล้วลากไปวางที่จอ TV หรือจอที่สองได้ทันที
              </p>
            </div>
          </button>

          {/* Option 2: Switch Tab to Monitor */}
          <button
            onClick={() => {
              onSwitchToMonitorMode();
              onClose();
            }}
            className="p-4 rounded-2xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 text-slate-200 hover:text-white flex flex-col items-start gap-2 active:scale-[0.98] transition-all text-left group"
          >
            <div className="w-9 h-9 rounded-xl bg-slate-700 flex items-center justify-center group-hover:scale-110 transition-transform">
              <MonitorPlay className="w-5 h-5 text-rose-400" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-white">
                สลับเป็นหน้าจอแยกที่นี่
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-tight">
                เปลี่ยนหน้าจอแท็บนี้เป็นโหมดจอเวทีนักร้อง (สามารถกดกลับได้ตลอด)
              </p>
            </div>
          </button>
        </div>

        {/* Link Share / Copy URL */}
        <div className="space-y-1.5 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800">
          <label className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>ลิงก์หน้าจอแยกสำหรับเปิดบน Smart TV หรือเครื่องอื่น:</span>
            </span>
            <span className="text-[10px] font-mono text-rose-400">ห้อง {roomId}</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={monitorUrl}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700/80 text-xs font-mono text-slate-300 select-all truncate focus:outline-none"
            />
            <button
              onClick={handleCopyLink}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
            </button>
          </div>
        </div>

        {/* Setup Tips */}
        <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/20 text-indigo-200 text-xs flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 leading-relaxed text-[11px] text-slate-300">
            <p className="font-semibold text-indigo-300">เคล็ดลับการจัดงานคาราโอเกะ:</p>
            <p>
              • หน้าจอแยกจะอัปเดตเพลง, เวลา, และคิวเพลงตามหน้าจอหลักอัตโนมัติแบบเรียลไทม์
            </p>
            <p>
              • เมื่อเปิดหน้าต่างแยกแล้ว สามารถกดปุ่ม <strong>"ขยายเต็มจอ (Fullscreen)"</strong> เพื่อซ่อนเมนูบราวเซอร์และแสดงเนื้อเพลงแบบเต็มตา
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
