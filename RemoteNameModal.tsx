import React, { useState, useEffect } from 'react';
import { User, Sparkles, Check, X, Smile } from 'lucide-react';

interface RemoteNameModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentName: string;
  currentAvatar: string;
  onSave: (name: string, avatar: string) => void;
  isInitialSetup?: boolean;
}

const AVATAR_OPTIONS = [
  { emoji: '🎤', label: 'ไมค์' },
  { emoji: '🎸', label: 'กีตาร์' },
  { emoji: '🎹', label: 'เปียโน' },
  { emoji: '🔥', label: 'ไฟลุก' },
  { emoji: '👑', label: 'ตัวตึง' },
  { emoji: '🌟', label: 'ดาวเด่น' },
  { emoji: '💃', label: 'สายแดนซ์' },
  { emoji: '🕺', label: 'ขาแดนซ์' },
  { emoji: '🎧', label: 'ดีเจ' },
  { emoji: '😎', label: 'สุดเท่' },
  { emoji: '🐱', label: 'เหมียว' },
  { emoji: '🦁', label: 'ราชสีห์' },
];

const PRESET_NAMES = [
  'นักร้องนำ 🎤',
  'สายร็อค 🎸',
  'สายแดนซ์ 💃',
  'ตัวตึง 🔥',
  'ดาวเด่น 🌟',
  'ดีเจประจำตี้ 🎧',
];

export const RemoteNameModal: React.FC<RemoteNameModalProps> = ({
  isOpen,
  onClose,
  currentName,
  currentAvatar,
  onSave,
  isInitialSetup = false,
}) => {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState('🎤');
  const [error, setError] = useState('');

  // Sync with current props when opened
  useEffect(() => {
    if (isOpen) {
      if (isInitialSetup && (currentName === 'Karaoke Host' || !currentName)) {
        setName('');
      } else {
        setName(currentName || '');
      }
      setAvatar(currentAvatar || '🎤');
      setError('');
    }
  }, [isOpen, currentName, currentAvatar, isInitialSetup]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('กรุณาระบุชื่อของคุณ เพื่อให้เพื่อนในห้องรู้ว่าใครจองเพลง');
      return;
    }
    if (trimmed.length > 25) {
      setError('ชื่อต้องไม่เกิน 25 ตัวอักษร');
      return;
    }
    setError('');
    onSave(trimmed, avatar);
  };

  const handleSelectPreset = (preset: string) => {
    const parts = preset.split(' ');
    const txt = parts[0];
    const emo = parts[1] || avatar;
    setName(txt);
    if (emo) setAvatar(emo);
    setError('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl shadow-rose-950/30 flex flex-col gap-4 relative">
        {/* Close Button (only if not initial mandatory setup) */}
        {!isInitialSetup && (
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors"
            title="ปิด"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Header */}
        <div className="text-center space-y-1.5 pt-1">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-rose-500 to-indigo-600 mx-auto flex items-center justify-center shadow-lg shadow-rose-500/25 text-3xl">
            {avatar}
          </div>
          <h3 className="text-lg font-black text-white flex items-center justify-center gap-1.5">
            <span>{isInitialSetup ? 'ยินดีต้อนรับสู่รีโมทคาราโอเกะ' : 'เปลี่ยนชื่อและโปรไฟล์'}</span>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed max-w-[280px] mx-auto">
            {isInitialSetup
              ? 'ตั้งชื่อของคุณก่อนเริ่มใช้งาน เพื่อให้ทุกคนในห้องรู้ว่าเพลงที่คิวไว้เป็นของใคร 🎤'
              : 'แก้ไขชื่อที่จะแสดงเมื่อคุณกดต่อคิวเพลงหรือส่งเสียงเชียร์'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar Picker */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
              <Smile className="w-3.5 h-3.5 text-rose-400" />
              <span>เลือกอิโมจิประจำตัว:</span>
            </label>
            <div className="grid grid-cols-6 gap-2 bg-slate-950/70 p-2 rounded-2xl border border-slate-800">
              {AVATAR_OPTIONS.map((item) => (
                <button
                  key={item.emoji}
                  type="button"
                  onClick={() => setAvatar(item.emoji)}
                  className={`h-10 text-xl rounded-xl flex items-center justify-center transition-all ${
                    avatar === item.emoji
                      ? 'bg-gradient-to-tr from-rose-500 to-pink-500 text-white scale-110 shadow-md shadow-rose-500/30'
                      : 'hover:bg-slate-800/80 text-slate-300'
                  }`}
                  title={item.label}
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Name Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-rose-400" />
                <span>ชื่อของคุณ (แสดงบนคิวเพลง):</span>
              </label>
              <span className="text-[10px] text-slate-500">{name.length}/25</span>
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              maxLength={25}
              placeholder="เช่น ตั้ม, เมย์, พี่ต้อม, สายย่อ..."
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 text-white text-sm placeholder:text-slate-500"
            />
            {error && <p className="text-[11px] text-rose-400 font-medium">{error}</p>}
          </div>

          {/* Quick Nickname Chips */}
          <div className="space-y-1">
            <span className="text-[10px] text-slate-400">หรือแตะเลือกฉายาด่วน:</span>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_NAMES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-[11px] text-slate-300 border border-slate-700/60 transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-500/25 active:scale-[0.98] transition-all"
            >
              <Check className="w-4 h-4" />
              <span>{isInitialSetup ? 'ยืนยันชื่อ & เริ่มใช้งานรีโมท' : 'บันทึกชื่อ'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
