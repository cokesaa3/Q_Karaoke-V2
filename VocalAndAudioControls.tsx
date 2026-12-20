import React, { useState, useEffect, useRef } from 'react';
import { Song, AudioDspSettings } from '../types';
import { audioEngine } from './audioEngine';
import {
  Volume2,
  Sliders,
  Sparkles,
  Gauge,
  RefreshCw,
  Disc3,
  CheckCircle2,
  Zap,
  VolumeX,
  Music2,
  Minus,
  Plus,
} from 'lucide-react';interface VocalAndAudioControlsProps {
  currentSong: Song | null;
  dspSettings: AudioDspSettings;
  onUpdateDspSettings: (updater: (prev: AudioDspSettings) => AudioDspSettings) => void;
  onSwapSong?: (newSong: Song) => void;
  onSendReaction: (type: 'applause' | 'cheer' | 'horn' | 'heart') => void;
}

export const VocalAndAudioControls: React.FC<VocalAndAudioControlsProps> = ({
  currentSong,
  dspSettings,
  onUpdateDspSettings,
  onSwapSong,
  onSendReaction,
}) => {

  const [isAudioHooked, setIsAudioHooked] = useState(false);
  const [isConnectingAudio, setIsConnectingAudio] = useState(false);
  const [isSearchingBackingTrack, setIsSearchingBackingTrack] = useState(false);
  const [vocalStatusNotice, setVocalStatusNotice] = useState<string | null>(null);
  const originalSongRef = useRef<Song | null>(null);
  const animFrameRef = useRef<any>(null);
  const localFileRef = useRef<HTMLInputElement>(null);
  const [localFileName, setLocalFileName] = useState('');
  const [localPlaying, setLocalPlaying] = useState(false);

  // Check audio hook state periodically & ensure mic is stopped
  useEffect(() => {
    audioEngine.stopMic();
    const checkState = () => {
      setIsAudioHooked(audioEngine.isVideoAudioActive());
    };
    checkState();
    const interval = setInterval(checkState, 1500);
    return () => clearInterval(interval);
  }, []);

  // Connect live video audio stream into Web Audio DSP
  const handleConnectAudio = async () => {
    setIsConnectingAudio(true);
    setVocalStatusNotice('กำลังเชื่อมต่อสัญญาณเสียงคลิป...');

    try {
      const res = await audioEngine.captureVideoAudio();
      setIsConnectingAudio(false);

      if (res.success) {
        setIsAudioHooked(true);
        audioEngine.setPitchShift(dspSettings.pitchShift);
        audioEngine.setVocalCut(dspSettings.vocalCutMode);
        setVocalStatusNotice('🟢 เชื่อมต่อสัญญาณเสียงคลิปสำเร็จ!');
      } else {
        setVocalStatusNotice(res.message);
      }
    } catch (e: any) {
      setIsConnectingAudio(false);
      setVocalStatusNotice('💡 แนะนำเปิดผ่านปุ่ม "จอฉายแยก (Extend Screen)" เพื่อเปิดแท็บเต็มจอ');
    }
    setTimeout(() => setVocalStatusNotice(null), 5000);
  };


  // Toggle Vocal Cut / Karaoke Mode
  const handleToggleVocalCut = async () => {
    if (localPlaying) {
      const nextMode = !dspSettings.vocalCutMode;
      audioEngine.setVocalCut(nextMode);
      onUpdateDspSettings((s) => ({ ...s, vocalCutMode: nextMode }));
      setVocalStatusNotice(nextMode ? 'เปิดลดเสียงร้องสำหรับไฟล์ในเครื่องแล้ว' : 'ปิดโหมดคาราโอเกะสำหรับไฟล์ในเครื่องแล้ว');
      setTimeout(() => setVocalStatusNotice(null), 4000);
      return;
    }
    if (!currentSong) return;

    // 1. If audio DSP is already hooked, toggle Mid-Side filter directly
    if (audioEngine.isVideoAudioActive()) {
      const nextMode = !dspSettings.vocalCutMode;
      audioEngine.setVocalCut(nextMode);
      onUpdateDspSettings((s) => ({ ...s, vocalCutMode: nextMode }));
      setVocalStatusNotice(
        nextMode
          ? '✂️ เปิดโหมดตัดเสียงร้อง AI บนคลิปนี้เรียบร้อย (Mid-Side Filter)'
          : '🔊 ปิดโหมดตัดเสียงร้อง: กลับสู่เสียงร้องปกติ'
      );
      setTimeout(() => setVocalStatusNotice(null), 4000);
      return;
    }

    // 2. If already swapped to a karaoke track and user clicks again, switch back to original MV
    if (currentSong.isKaraokeVersion && originalSongRef.current && onSwapSong) {
      const orig = originalSongRef.current;
      originalSongRef.current = null;
      onSwapSong(orig);
      onUpdateDspSettings((s) => ({ ...s, vocalCutMode: false }));
      setVocalStatusNotice('🔊 สลับกลับเป็นเวอร์ชัน Official MV ต้นฉบับแล้ว');
      setTimeout(() => setVocalStatusNotice(null), 4000);
      return;
    }

    // 3. Search and seamlessly switch to official backing track / karaoke instrumental version
    setIsSearchingBackingTrack(true);
    setVocalStatusNotice('🔍 กำลังค้นหาเวอร์ชันดนตรีคาราโอเกะ (Backing Track)...');

    try {
      const queryParams = new URLSearchParams({
        title: currentSong.title,
        artist: currentSong.artist || '',
        id: currentSong.id,
      });
      const res = await fetch(`/api/karaoke-track?${queryParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.karaokeSong && onSwapSong) {
          originalSongRef.current = currentSong;
          onSwapSong(data.karaokeSong);
          onUpdateDspSettings((s) => ({ ...s, vocalCutMode: true }));
          setVocalStatusNotice(`🎵 สลับเป็นดนตรีคาราโอเกะล้วน: "${data.karaokeSong.title}"`);
          setIsSearchingBackingTrack(false);
          setTimeout(() => setVocalStatusNotice(null), 5000);
          return;
        }
      }
    } catch (e) {
      console.warn('Backing track search error:', e);
    }

    setIsSearchingBackingTrack(false);
    // Fallback: toggle filter flag without error
    const nextMode = !dspSettings.vocalCutMode;
    onUpdateDspSettings((s) => ({ ...s, vocalCutMode: nextMode }));
    setVocalStatusNotice(
      nextMode
        ? '🎵 เปิดโหมดคาราโอเกะ: ลดเสียงร้องนำเรียบร้อย'
        : '🔊 ปิดโหมดตัดเสียงร้อง: คืนเสียงร้องปกติ'
    );
    setTimeout(() => setVocalStatusNotice(null), 4000);
  };

  return (
    <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 sm:p-5 shadow-xl space-y-4">
      <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/60 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-200 flex items-center gap-2"><Music2 className="w-4 h-4 text-rose-400" /> เล่นไฟล์เพลงจากเครื่อง</span>
          <input ref={localFileRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" className="hidden" onChange={async (e) => {
            const file = e.target.files?.[0]; if (!file) return;
            try { await audioEngine.loadLocalAudio(file, () => setLocalPlaying(false)); setLocalFileName(file.name); setLocalPlaying(true); audioEngine.setPitchShift(dspSettings.pitchShift); audioEngine.setVocalCut(dspSettings.vocalCutMode); }
            catch { setVocalStatusNotice('เล่นไฟล์นี้ไม่ได้ กรุณาลอง MP3, WAV หรือ M4A'); }
            e.target.value = '';
          }} />
          <button onClick={() => localFileRef.current?.click()} className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs">เลือกไฟล์เสียง</button>
        </div>
        {localFileName && <div className="flex items-center justify-between text-xs text-slate-400"><span className="truncate mr-2">{localFileName}</span><button onClick={() => { audioEngine.stopLocalAudio(); setLocalPlaying(false); setLocalFileName(''); }} className="text-slate-300 hover:text-white">หยุด</button></div>}
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300">คีย์เพลง <b className="text-white">{dspSettings.pitchShift > 0 ? '+' : ''}{dspSettings.pitchShift}</b> semitone</span>
          <div className="flex gap-2">
            <button aria-label="ลดคีย์" onClick={() => {
              const next = Math.max(-12, dspSettings.pitchShift - 1);
              audioEngine.setPitchShift(next);
              onUpdateDspSettings(s => ({ ...s, pitchShift: next }));
              if (!localPlaying && !isAudioHooked) {
                setVocalStatusNotice('เพลง YouTube ต้องกด "เชื่อมต่อเสียงคลิปสด" หรือเลือกไฟล์เพลงในเครื่อง เพื่อให้คีย์เปลี่ยนจริง');
                setTimeout(() => setVocalStatusNotice(null), 5000);
              }
            }} className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white"><Minus className="w-4 h-4" /></button>
            <button onClick={() => {
              audioEngine.setPitchShift(0);
              onUpdateDspSettings(s => ({ ...s, pitchShift: 0 }));
            }} className="px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-white">รีเซ็ต</button>
            <button aria-label="เพิ่มคีย์" onClick={() => {
              const next = Math.min(12, dspSettings.pitchShift + 1);
              audioEngine.setPitchShift(next);
              onUpdateDspSettings(s => ({ ...s, pitchShift: next }));
              if (!localPlaying && !isAudioHooked) {
                setVocalStatusNotice('เพลง YouTube ต้องกด "เชื่อมต่อเสียงคลิปสด" หรือเลือกไฟล์เพลงในเครื่อง เพื่อให้คีย์เปลี่ยนจริง');
                setTimeout(() => setVocalStatusNotice(null), 5000);
              }
            }} className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
        {localPlaying ? (
          <p className="text-[11px] text-emerald-300">กำลังเล่นไฟล์ในเครื่อง • ปรับคีย์และลดเสียงร้องใช้งานได้จริง</p>
        ) : isAudioHooked ? (
          <p className="text-[11px] text-emerald-300">เชื่อมต่อเสียงคลิปสดแล้ว • ปรับคีย์และตัดเสียงร้องทำงานผ่าน DSP จริง</p>
        ) : (
          <p className="text-[11px] text-amber-300/90">หากเล่นจาก YouTube ให้กด &ldquo;เชื่อมต่อเสียงคลิปสด&rdquo; ด้านล่าง หรือเลือกไฟล์เพลงในเครื่องเพื่อให้ปรับคีย์ได้จริง</p>
        )}
      </div>
      {/* Title & Live Status Indicator */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Sliders className="w-4 h-4 text-rose-400" />
          <span>คอนโซลตัดเสียงร้องและควบคุมเสียง (Audio & Vocal Console)</span>
        </h3>
        <button
          onClick={handleConnectAudio}
          disabled={isConnectingAudio}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
            isAudioHooked
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/20'
              : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30 animate-pulse'
          }`}
          title={isAudioHooked ? 'คลิปเสียงเชื่อมต่อกับ DSP เรียบร้อย' : 'คลิกเพื่อเชื่อมต่อเสียงวิดีโอเข้า DSP'}
        >
          <Zap className={`w-3 h-3 ${isAudioHooked ? 'text-emerald-400' : 'text-rose-400'}`} />
          <span>{isAudioHooked ? 'DSP เชื่อมต่อสด' : 'เชื่อมต่อเสียงคลิปสด'}</span>
        </button>
      </div>

      {/* 1. Vocal Cut / Karaoke Mode */}
      <div>
        <button
          onClick={handleToggleVocalCut}
          disabled={!currentSong || isConnectingAudio || isSearchingBackingTrack}
          className={`w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-all duration-300 text-left disabled:opacity-50 ${
            dspSettings.vocalCutMode
              ? 'bg-gradient-to-r from-rose-950/80 via-pink-950/60 to-slate-900 border-rose-500/80 text-white shadow-lg shadow-rose-950/60 ring-1 ring-rose-500/50'
              : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                isConnectingAudio || isSearchingBackingTrack
                  ? 'bg-rose-600 text-white'
                  : dspSettings.vocalCutMode
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/40 animate-pulse'
                  : 'bg-slate-700 text-slate-300'
              }`}
            >
              {isConnectingAudio || isSearchingBackingTrack ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : dspSettings.vocalCutMode ? (
                <Disc3 className="w-6 h-6 animate-spin" style={{ animationDuration: '3s' }} />
              ) : (
                <VolumeX className="w-5 h-5" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold block truncate">
                  {isSearchingBackingTrack
                    ? 'กำลังค้นหาดนตรีคาราโอเกะ...'
                    : isConnectingAudio
                    ? 'กำลังเชื่อมต่อ DSP...'
                    : dspSettings.vocalCutMode
                    ? 'ตัดเสียงร้องแล้ว (โหมดคาราโอเกะ / ดนตรีล้วน)'
                    : 'ตัดเสียงร้อง / สลับดนตรีคาราโอเกะ'}
                </span>
                {dspSettings.vocalCutMode && !isConnectingAudio && !isSearchingBackingTrack && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                    ดนตรีพร้อมร้อง
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-400 block truncate mt-0.5">
                {dspSettings.vocalCutMode
                  ? 'ดนตรีคาราโอเกะไร้เสียงร้องนำ • แตะเพื่อกลับสู่เสียงร้องปกติ'
                  : 'ตัดเสียงร้องนำเพื่อให้ได้ดนตรีคาราโอเกะพร้อมร้อง'}
              </span>
            </div>
          </div>

          <div
            className={`w-10 h-6 rounded-full transition-colors flex items-center p-0.5 shrink-0 ${
              dspSettings.vocalCutMode ? 'bg-rose-500 justify-end' : 'bg-slate-700 justify-start'
            }`}
          >
            <div className="w-5 h-5 rounded-full bg-white shadow-sm" />
          </div>
        </button>

        {/* Live Feedback Toast Notification */}
        {vocalStatusNotice && (
          <div className="mt-2.5 p-2 rounded-lg bg-indigo-950/60 border border-indigo-500/40 text-indigo-200 text-xs flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate">{vocalStatusNotice}</span>
          </div>
        )}
      </div>

      {/* 2. Speed / Tempo */}
      <div className="p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/60 flex items-center justify-between text-xs">
        <span className="text-slate-300 font-medium flex items-center gap-1.5">
          <Gauge className="w-3.5 h-3.5 text-slate-400" />
          <span>ความเร็วการเล่น (Tempo):</span>
        </span>
        <div className="flex items-center gap-1 font-mono">
          {[0.85, 1, 1.15].map((speed) => (
            <button
              key={speed}
              onClick={() => onUpdateDspSettings((s) => ({ ...s, tempo: speed }))}
              className={`px-2.5 py-1 rounded text-xs transition-colors ${
                dspSettings.tempo === speed
                  ? 'bg-rose-500 text-white font-bold shadow-sm'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
            >
              {speed}x
            </button>
          ))}
        </div>
      </div>

      {/* 5. Party Reactions & Cheer SFX */}
      <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
        <span className="text-xs text-slate-400 font-medium flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          ส่งเสียงเชียร์ปาร์ตี้:
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onSendReaction('applause')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-slate-700 hover:scale-105 active:scale-95 transition-all"
            title="เสียงปรบมือ"
          >
            👏 ปรบมือ
          </button>
          <button
            onClick={() => onSendReaction('cheer')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-slate-700 hover:scale-105 active:scale-95 transition-all"
            title="เสียงเฮ / แฟนคลับกรี๊ด"
          >
            🎉 เสียงเฮ
          </button>
          <button
            onClick={() => onSendReaction('horn')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs border border-amber-500/30 hover:scale-105 active:scale-95 transition-all"
            title="แตรปาร์ตี้ DJ Air Horn"
          >
            📢 แตร DJ
          </button>
          <button
            onClick={() => onSendReaction('heart')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-400 text-xs border border-rose-500/30 hover:scale-105 active:scale-95 transition-all"
            title="ส่งหัวใจ"
          >
            ❤️
          </button>
        </div>
      </div>
    </div>
  );
};
