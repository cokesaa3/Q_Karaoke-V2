import React, { useState, useEffect, useRef } from 'react';
import { QueueItem, LyricsData, RoomState, RoomMember } from '../types';
import { YouTubePlayer } from './YouTubePlayer';
import { KaraokeLyrics } from './KaraokeLyrics';
import {
  Tv,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  Sparkles,
  Music,
  Users,
  Video,
  FileText,
  SplitSquareVertical,
  X,
  Eye,
  EyeOff,
  Radio,
  Play,
  Pause,
} from 'lucide-react';

interface MonitorScreenViewProps {
  roomId: string;
  currentSong: QueueItem | null;
  queue: QueueItem[];
  history?: QueueItem[];
  isPlaying: boolean;
  currentTime: number;
  currentLyrics?: LyricsData | null;
  reaction?: RoomState['reaction'];
  members?: RoomMember[];
  tempo?: number;
  vocalCutFilterActive?: boolean;
  volume?: number;
  isMuted?: boolean;
  onExitMonitorMode: () => void;
}

export const MonitorScreenView: React.FC<MonitorScreenViewProps> = ({
  roomId,
  currentSong,
  queue,
  isPlaying,
  currentTime,
  currentLyrics,
  reaction,
  members = [],
  tempo = 1,
  vocalCutFilterActive = false,
  volume = 85,
  isMuted = false,
  onExitMonitorMode,
}) => {
  // Viewing mode options:
  // 'video' = Pure Video Only (วิดีโอเท่านั้น)
  // 'split' = Video + Synced Lyrics (วิดีโอ + เนื้อเพลง)
  // 'lyrics' = Stage Lyrics Only (เนื้อเพลงเท่านั้น)
  const [viewMode, setViewMode] = useState<'video' | 'split' | 'lyrics'>('video');

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showLowerThird, setShowLowerThird] = useState(true);
  const [needsUserGestureForAudio, setNeedsUserGestureForAudio] = useState(false);
  const idleTimerRef = useRef<any>(null);

  // Monitor sync time tracking
  const [localTime, setLocalTime] = useState(currentTime);

  useEffect(() => {
    setLocalTime(currentTime);
  }, [currentTime]);

  // Synchronize browser Fullscreen status
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(
        !!(
          document.fullscreenElement ||
          (document as any).webkitFullscreenElement ||
          (document as any).mozFullScreenElement
        )
      );
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    if (!isFullscreen) {
      try {
        const docEl = document.documentElement;
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if ((docEl as any).webkitRequestFullscreen) {
          await (docEl as any).webkitRequestFullscreen();
        }
      } catch (err) {
        console.warn('Fullscreen failed', err);
      }
    } else {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        }
      } catch (err) {}
    }
  };

  // Auto-hide floating UI overlays on mouse idle (cinematic viewing)
  const handleMouseMove = () => {
    setShowOverlay(true);
    clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      setShowOverlay(false);
    }, 3500);
  };

  // Next up song in queue
  const nextUp = queue.length > 0 ? queue[0] : null;

  return (
    <div
      onMouseMove={handleMouseMove}
      onClick={() => {
        if (needsUserGestureForAudio) {
          setNeedsUserGestureForAudio(false);
        }
      }}
      className="fixed inset-0 z-[100] w-screen h-screen bg-black text-slate-100 flex flex-col overflow-hidden font-sans select-none cursor-default"
    >
      {/* Floating Stage Header (Glassmorphic Pill - Auto-fades on idle) */}
      <div
        className={`fixed top-4 left-4 right-4 z-40 flex items-center justify-between pointer-events-none transition-opacity duration-300 ${
          showOverlay ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Left: Monitor Badge */}
        <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/85 backdrop-blur-md border border-slate-700/70 shadow-lg text-xs font-semibold">
          <Tv className="w-4 h-4 text-rose-400 animate-pulse" />
          <span className="text-white font-bold">โหมดรับชม</span>
          <span className="text-slate-400">• ห้อง {roomId}</span>
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
        </div>

        {/* Center/Right: Viewing Mode Switcher & Tools */}
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Mode Switcher: Video Only vs Video + Lyrics vs Lyrics Only */}
          <div className="flex items-center p-1 rounded-full bg-slate-900/90 backdrop-blur-md border border-slate-700/80 shadow-xl">
            <button
              onClick={() => setViewMode('video')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all ${
                viewMode === 'video'
                  ? 'bg-rose-600 text-white shadow-md'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
              title="รับชมเฉพาะวิดีโอ (เต็มจอ)"
            >
              <Video className="w-3.5 h-3.5" />
              <span>วิดีโอเท่านั้น</span>
            </button>

            <button
              onClick={() => setViewMode('split')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all ${
                viewMode === 'split'
                  ? 'bg-rose-600 text-white shadow-md'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
              title="รับชมวิดีโอพร้อมเนื้อเพลงคาราโอเกะ"
            >
              <SplitSquareVertical className="w-3.5 h-3.5" />
              <span>วิดีโอ + เนื้อเพลง</span>
            </button>

            <button
              onClick={() => setViewMode('lyrics')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all ${
                viewMode === 'lyrics'
                  ? 'bg-rose-600 text-white shadow-md'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
              title="แสดงเฉพาะเนื้อเพลงเวทีขนาดใหญ่"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>เนื้อเพลงเท่านั้น</span>
            </button>
          </div>

          {/* Toggle Lower-Third Song Info */}
          <button
            onClick={() => setShowLowerThird((prev) => !prev)}
            className="p-2 rounded-full bg-slate-900/85 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-slate-300 hover:text-white shadow-lg transition-colors"
            title={showLowerThird ? 'ซ่อนป้ายข้อมูลเพลง' : 'แสดงป้ายข้อมูลเพลง'}
          >
            {showLowerThird ? <Eye className="w-4 h-4 text-emerald-400" /> : <EyeOff className="w-4 h-4 text-slate-400" />}
          </button>

          {/* Audio status: monitor screen is permanently muted */}
          <div
            className="px-3 py-1.5 rounded-full bg-slate-900/85 backdrop-blur-md border border-slate-700/80 text-xs font-semibold flex items-center gap-1.5 shadow-lg text-slate-300"
            title="หน้าจอแยกถูกปิดเสียงอย่างสมบูรณ์ เสียงจะเล่นออกที่หน้าจอหลักเท่านั้น"
          >
            <VolumeX className="w-4 h-4 text-rose-400" />
            <span className="text-slate-300 hidden sm:inline">ปิดเสียงจอแยก (เสียงออกจอหลัก)</span>
          </div>

          {/* Fullscreen Button */}
          <button
            onClick={handleToggleFullscreen}
            className="p-2 rounded-full bg-slate-900/85 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-slate-300 hover:text-white shadow-lg transition-colors"
            title={isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มจอทีวี'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4 text-rose-400" /> : <Maximize className="w-4 h-4" />}
          </button>

          {/* Exit Monitor Mode */}
          <button
            onClick={onExitMonitorMode}
            className="p-2 rounded-full bg-slate-900/85 hover:bg-rose-900/60 backdrop-blur-md border border-slate-700/80 text-slate-300 hover:text-rose-200 shadow-lg transition-colors"
            title="ปิดหน้าจอแยก / กลับหน้าจอหลัก"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Viewing Stage */}
      <div className="flex-1 w-full h-full relative overflow-hidden flex">
        {/* VIDEO CONTAINER */}
        <div
          className={`h-full transition-all duration-300 ${
            viewMode === 'video'
              ? 'w-full'
              : viewMode === 'split'
              ? 'w-full lg:w-1/2'
              : 'hidden'
          } flex items-center justify-center bg-black`}
        >
          <div className="w-full h-full relative flex items-center justify-center">
            <YouTubePlayer
              song={currentSong?.song || null}
              isPlaying={isPlaying}
              onPlayStateChange={() => {}}
              onTimeUpdate={(t) => {
                setLocalTime(t);
              }}
              onEnded={() => {}}
              tempo={tempo}
              vocalCutFilterActive={vocalCutFilterActive}
              playerId="yt-karaoke-player-monitor"
              syncTime={currentTime}
              volume={0}
              isMuted={true}
              hideControls={true}
              isMonitor={true}
            />
          </div>
        </div>

        {/* LYRICS CONTAINER */}
        <div
          className={`h-full transition-all duration-300 ${
            viewMode === 'lyrics'
              ? 'w-full'
              : viewMode === 'split'
              ? 'hidden lg:flex lg:w-1/2'
              : 'hidden'
          } flex flex-col bg-slate-950/90 border-l border-slate-800/80 overflow-hidden`}
        >
          <div className="flex-1 min-h-0 w-full p-4 sm:p-6 flex flex-col justify-center">
            <KaraokeLyrics
              song={currentSong?.song || null}
              currentTime={localTime}
              isPlaying={isPlaying}
              onSeek={() => {}}
              externalLyrics={currentLyrics}
            />
          </div>
        </div>
      </div>

      {/* Floating Party Reactions (Emojis flying across the stage) */}
      {reaction && Date.now() - reaction.timestamp < 3500 && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-6 py-2.5 rounded-full bg-slate-900/95 border-2 border-amber-400 shadow-2xl shadow-amber-500/40 text-white text-sm font-black flex items-center gap-3 animate-bounce pointer-events-none">
          <span className="text-2xl">
            {reaction.type === 'applause' && '👏'}
            {reaction.type === 'cheer' && '🎉'}
            {reaction.type === 'horn' && '📢'}
            {reaction.type === 'heart' && '❤️'}
          </span>
          <span>{reaction.sender} ส่งเสียงเชียร์เข้าสู่เวที!</span>
        </div>
      )}

      {/* Elegant Concert-Style Lower Third (Shows currently singing & up next) */}
      {showLowerThird && currentSong && (
        <div
          className={`fixed bottom-4 left-4 right-4 z-40 transition-opacity duration-300 pointer-events-none flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
            showOverlay ? 'opacity-100' : 'opacity-85'
          }`}
        >
          {/* Current Song & Singer Banner */}
          <div className="pointer-events-auto max-w-xl px-4 py-2.5 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-slate-800/90 shadow-2xl flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-pink-500 flex items-center justify-center text-white shrink-0 shadow-md shadow-rose-600/30">
              <Music className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold border border-rose-500/30">
                  กำลังร้อง
                </span>
                <p className="text-sm font-black text-white truncate max-w-[240px] sm:max-w-[340px]">
                  {currentSong.song.title}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 truncate">
                <span className="truncate">{currentSong.song.artist}</span>
                <span>•</span>
                <span className="text-amber-400 font-semibold flex items-center gap-1 truncate">
                  <span>{currentSong.requestedBy.avatar || '🎤'}</span>
                  <span>{currentSong.requestedBy.name}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Up Next Song Badge */}
          {nextUp && (
            <div className="pointer-events-auto px-4 py-2 rounded-2xl bg-slate-950/85 backdrop-blur-xl border border-slate-800/90 shadow-xl flex items-center gap-2.5 text-xs">
              <span className="text-indigo-400 font-bold uppercase tracking-wider text-[11px] shrink-0">
                เพลงถัดไป:
              </span>
              <span className="font-semibold text-slate-200 truncate max-w-[160px] sm:max-w-[220px]">
                {nextUp.song.title}
              </span>
              <span className="text-rose-400 font-medium text-[11px] shrink-0">
                ({nextUp.requestedBy.name})
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
