import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { RoomMember } from '../types';
import {
  Smartphone,
  Copy,
  Check,
  Users,
  QrCode,
  Tv,
  ExternalLink,
  Settings,
  X,
} from 'lucide-react';

interface MultiDeviceModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  onChangeRoom: (newRoomId: string) => void;
  members: RoomMember[];
  isMobileRemoteMode: boolean;
  onToggleRemoteMode: () => void;
}

export const MultiDeviceModal: React.FC<MultiDeviceModalProps> = ({
  isOpen,
  onClose,
  roomId,
  onChangeRoom,
  members,
  isMobileRemoteMode,
  onToggleRemoteMode,
}) => {
  const [copied, setCopied] = useState(false);
  const [newRoomInput, setNewRoomInput] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [customBaseUrl, setCustomBaseUrl] = useState<string>('');
  const [showAdvancedUrl, setShowAdvancedUrl] = useState(false);

  // Determine base URL
  const defaultBaseUrl = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname}`.replace(/\/$/, '')
    : '';

  const effectiveBaseUrl = (customBaseUrl.trim() || defaultBaseUrl).replace(/\/$/, '');
  const joinUrl = `${effectiveBaseUrl}?room=${encodeURIComponent(roomId)}&remote=1`;

  // Generate genuine scannable QR Code image
  useEffect(() => {
    if (!isOpen || !joinUrl) return;

    let isMounted = true;
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#090d16',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (isMounted) setQrCodeDataUrl(url);
      })
      .catch((err) => {
        console.error('Failed to generate QR Code', err);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, joinUrl]);

  if (!isOpen) return null;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleChangeRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newRoomInput.trim()) {
      onChangeRoom(newRoomInput.trim());
      setNewRoomInput('');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fade-in">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl space-y-4 p-5 sm:p-6 relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Title */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">
              ซิงค์อุปกรณ์และรีโมทสั่งเพลง (Multi-Device Sync)
            </h3>
            <p className="text-xs text-slate-400">
              ใช้กล้องมือถือสแกน QR เพื่อเลือกเพลงและจองคิวจากโซฟาได้ทันที
            </p>
          </div>
        </div>

        {/* Room Code & Copy Card */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div>
            <span className="text-[11px] text-slate-500 uppercase tracking-wider block font-semibold">
              รหัสห้องปาร์ตี้ (Room Code)
            </span>
            <span className="text-2xl font-black font-mono tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-rose-400 to-indigo-400">
              {roomId}
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={handleCopyLink}
              className="flex-1 sm:flex-initial px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-indigo-600/30"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span>คัดลอกแล้ว!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>คัดลอกลิงก์</span>
                </>
              )}
            </button>

            <a
              href={joinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors border border-slate-700"
              title="เปิดแท็บรีโมทเพื่อทดสอบ"
            >
              <ExternalLink className="w-4 h-4 text-rose-400" />
              <span>เปิดทดสอบ</span>
            </a>
          </div>
        </div>

        {/* Real Scannable QR Code */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center gap-3">
          <div className="bg-white p-3 rounded-2xl shadow-xl shadow-black/40">
            {qrCodeDataUrl ? (
              <img
                src={qrCodeDataUrl}
                alt={`QR Code สำหรับห้อง ${roomId}`}
                className="w-44 h-44 sm:w-52 sm:h-52 object-contain rounded-lg"
              />
            ) : (
              <div className="w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center bg-slate-100 rounded-lg text-slate-400">
                <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </div>

          <div className="text-center space-y-1">
            <p className="text-xs text-slate-200 font-bold flex items-center justify-center gap-1.5">
              <QrCode className="w-3.5 h-3.5 text-indigo-400" />
              <span>ใช้กล้องมือถือ (iPhone / Android / LINE) สแกนได้ทันที</span>
            </p>
            <p className="text-[11px] text-slate-400 max-w-sm">
              เมื่อสแกนแล้ว ระบบจะให้ตั้งชื่อตัวเองทันที เพื่อระบุเจ้าของคิวเพลงในห้อง <span className="text-rose-400 font-mono font-bold">{roomId}</span> และสั่งควบคุมเพลงได้แบบเรียลไทม์
            </p>
          </div>

          {/* Direct URL preview with toggle to edit */}
          <div className="w-full pt-2 border-t border-slate-900 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="truncate max-w-[280px] font-mono text-[10px] text-slate-400">
                {joinUrl}
              </span>
              <button
                type="button"
                onClick={() => setShowAdvancedUrl(!showAdvancedUrl)}
                className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1 text-[11px]"
              >
                <Settings className="w-3 h-3" />
                <span>{showAdvancedUrl ? 'ซ่อนตั้งค่า' : 'ตั้งค่า URL'}</span>
              </button>
            </div>

            {showAdvancedUrl && (
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-2 text-xs">
                <label className="text-[11px] text-slate-300 block">
                  ระบุ URL หลักของแอป (กรณีใช้โดเมนเฉพาะ หรือ Tunnel เช่น ngrok/LAN IP):
                </label>
                <input
                  type="text"
                  placeholder={defaultBaseUrl}
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setCustomBaseUrl('')}
                  className="text-[10px] text-slate-400 hover:text-slate-200 underline"
                >
                  ใช้ URL เริ่มต้นของระบบ
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Connected Members */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-rose-400" />
            <span>อุปกรณ์ที่เชื่อมต่อในห้อง ({members.length || 1})</span>
          </span>
          <div className="max-h-24 overflow-y-auto space-y-1 pr-1 text-xs">
            {members.length === 0 ? (
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-slate-300">
                <span className="flex items-center gap-2">
                  <Tv className="w-3.5 h-3.5 text-rose-400" />
                  <span>หน้าจอคาราโอเกะหลัก (Host)</span>
                </span>
                <span className="text-[10px] text-emerald-400 font-semibold">● ออนไลน์</span>
              </div>
            ) : (
              members.map((m) => (
                <div
                  key={m.id}
                  className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-slate-300"
                >
                  <span className="flex items-center gap-2">
                    <span>{m.avatar}</span>
                    <span className="font-medium">{m.name}</span>
                    <span className="text-[10px] text-slate-500">
                      ({m.deviceType === 'mobile' ? 'มือถือ' : 'คอมพิวเตอร์'})
                    </span>
                  </span>
                  <span className="text-[10px] text-emerald-400 font-semibold">● ออนไลน์</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Change Room Code */}
        <form onSubmit={handleChangeRoomSubmit} className="pt-2 border-t border-slate-800 flex gap-2">
          <input
            type="text"
            placeholder="เปลี่ยนรหัสห้อง เช่น PARTY-2026..."
            value={newRoomInput}
            onChange={(e) => setNewRoomInput(e.target.value.toUpperCase())}
            className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white uppercase font-mono"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
          >
            ย้ายห้อง
          </button>
        </form>

        {/* Toggle Phone Remote Simulator */}
        <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-400">มุมมองรีโมทมือถือ:</span>
          <button
            onClick={onToggleRemoteMode}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{isMobileRemoteMode ? 'กลับสู่หน้าจอหลัก' : 'ทดสอบโหมดรีโมทมือถือ'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
