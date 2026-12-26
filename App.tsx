import { PartyTools } from './PartyTools';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { useRoomSync } from './useRoomSync';
import { Song, AudioDspSettings } from './types';
import { YouTubePlayer } from './YouTubePlayer';
import { KaraokeLyrics } from './KaraokeLyrics';
import { VocalAndAudioControls } from './VocalAndAudioControls';
import { SongSearchAndPaste } from './SongSearchAndPaste';
import { QueueManager } from './QueueManager';
import { PlaylistManager } from './PlaylistManager';
import { MultiDeviceModal } from './MultiDeviceModal';
import { MobileRemoteView } from './MobileRemoteView';
import { MonitorScreenView } from './MonitorScreenView';
import { MonitorModal } from './MonitorModal';
import {
  Mic2,
  Maximize,
  Minimize,
  Smartphone,
  Tv,
  Search,
  ListMusic,
  FolderHeart,
  Sparkles,
  Radio,
  Share2,
  Users,
} from 'lucide-react';

export default function App() {
  const {
    roomId,
    user,
    setUser,
    roomState,
    isConnected,
    relayError,
    setDsp,
    playAuto,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    playNow,
    nextSong,
    replaySong,
    togglePlay,
    syncPlayerState,
    sendReaction,
    updateLyrics,
    createPlaylist,
    deletePlaylist,
    addSongToPlaylist,
    removeSongFromPlaylist,
    changeRoom,
  } = useRoomSync();

  // DSP Audio & Vocal Settings
  const [dspSettings, setDspSettings] = useState<AudioDspSettings>({
    vocalCutMode: false,
    autoKaraokeSwap: true,
    pitchShift: 0,
    tempo: 1,
  });

  // Navigation & UI State
  const [activeTab, setActiveTab] = useState<'search' | 'queue' | 'playlist'>('search');
  const [isMultiDeviceModalOpen, setIsMultiDeviceModalOpen] = useState(false);
  const [isMobileRemoteMode, setIsMobileRemoteMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('remote') === '1' || urlParams.get('remote') === 'true') return true;
    return window.innerWidth < 768;
  });
  const [isMonitorModalOpen, setIsMonitorModalOpen] = useState(false);
  const [isMonitorMode, setIsMonitorMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('monitor') === '1' || urlParams.get('monitor') === 'true';
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Synchronize browser Fullscreen status
  React.useEffect(() => {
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

  // Global Fullscreen toggle for the entire Karaoke Studio
  const handleToggleAppFullscreen = async () => {
    const isFs = !!(
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement
    );

    if (!isFs) {
      try {
        const docEl = document.documentElement;
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if ((docEl as any).webkitRequestFullscreen) {
          await (docEl as any).webkitRequestFullscreen();
        } else if ((docEl as any).msRequestFullscreen) {
          await (docEl as any).msRequestFullscreen();
        }
      } catch (err) {
        console.warn('Browser fullscreen request failed', err);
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

  // Current playing song & time tracking
  const currentSong = roomState.currentSong?.song || null;
  const [localCurrentTime, setLocalCurrentTime] = useState(0);
  const [mainVolume, setMainVolume] = useState<number>(() => (typeof roomState.volume === 'number' ? roomState.volume : 85));
  const [mainIsMuted, setMainIsMuted] = useState<boolean>(() => (typeof roomState.isMuted === 'boolean' ? roomState.isMuted : false));
  const lastSyncTimeRef = useRef(0);

  useEffect(() => {
    if (typeof roomState.volume === 'number') {
      setMainVolume(roomState.volume);
    }
  }, [roomState.volume]);

  useEffect(() => {
    if (typeof roomState.isMuted === 'boolean') {
      setMainIsMuted(roomState.isMuted);
    }
  }, [roomState.isMuted]);

  const handleVolumeChange = (vol: number, muted: boolean) => {
    setMainVolume(vol);
    setMainIsMuted(muted);
    syncPlayerState(roomState.isPlaying, localCurrentTime || roomState.currentTime, vol, muted);
  };

  const handleTimeUpdate = (time: number) => {
    setLocalCurrentTime(time);
    const now = Date.now();
    // High-frequency sync (every 200ms) ensures near-zero video latency with the monitor screen
    if (now - lastSyncTimeRef.current > 200) {
      lastSyncTimeRef.current = now;
      syncPlayerState(roomState.isPlaying, time, mainVolume, mainIsMuted);
    }
  };

  const handleSeek = (seekTime: number) => {
    setLocalCurrentTime(seekTime);
    lastSyncTimeRef.current = Date.now();
    syncPlayerState(roomState.isPlaying, seekTime, mainVolume, mainIsMuted);
  };

  const handlePlayStateChange = (playing: boolean) => {
    syncPlayerState(playing, localCurrentTime || roomState.currentTime, mainVolume, mainIsMuted);
  };

  // Replace song if user swaps to official karaoke instrumental backing track
  const handleSwapSong = (newSong: Song) => {
    playNow(newSong);
  };

  // Key / vocal-cut chosen on a phone (applies to audio files opened on this screen)
  useEffect(() => {
    if (roomState.keyShift === undefined) return;
    setDspSettings((s) => ({ ...s, pitchShift: roomState.keyShift!, vocalCutMode: !!roomState.vocalCut }));
  }, [roomState.keyShift, roomState.vocalCut]);

  // The Chrome extension reads the chosen key from here
  useEffect(() => {
    document.documentElement.dataset.karaokeKey = String(dspSettings.pitchShift);
    document.documentElement.dataset.karaokeVocal = dspSettings.vocalCutMode ? '1' : '0';
  }, [dspSettings.pitchShift, dspSettings.vocalCutMode]);

  const [showLibrary, setShowLibrary] = useState(true);

  // Nothing queued: keep normal YouTube music playing on the main screen
  const [autoFill, setAutoFill] = useState(() => localStorage.getItem('karaoke_autofill') !== 'off');
  const current = roomState.currentSong;
  useEffect(() => {
    localStorage.setItem('karaoke_autofill', autoFill ? 'on' : 'off');
    if (isMonitorMode || isMobileRemoteMode || window.innerWidth < 768) return;
    // A requested song goes ahead of the automatic one
    if (current?.requestedBy.id === 'auto' && roomState.queue.length > 0) { nextSong(); return; }
    if (!autoFill || current || roomState.queue.length > 0) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const data = await (await fetch(`/api/youtube/search?normal=1&q=${encodeURIComponent('เพลงไทยฮิต')}`)).json();
        const played = new Set(roomState.history.map((h) => h.song.id));
        const fresh = (data.results || []).filter((s: any) => !played.has(s.id));
        if (!stale && fresh.length) playAuto(fresh[Math.floor(Math.random() * fresh.length)]);
      } catch {}
    }, 3000);
    return () => { stale = true; clearTimeout(timer); };
  }, [autoFill, current?.queueId, roomState.queue.length, isMonitorMode, isMobileRemoteMode]);

  const relayWarning = relayError ? (
    <div className="fixed bottom-0 inset-x-0 z-[60] bg-amber-500 text-slate-950 text-center text-sm font-bold p-2">
      ส่งข้อมูลไปอุปกรณ์อื่นไม่สำเร็จ (ตรวจอินเทอร์เน็ต หรือ Rules ของ Firebase)
    </div>
  ) : null;

  // If user is in Separate Monitor Screen Mode
  if (isMonitorMode) {
    return (
      <MonitorScreenView
        roomId={roomId}
        currentSong={roomState.currentSong}
        queue={roomState.queue}
        history={roomState.history}
        isPlaying={roomState.isPlaying}
        currentTime={localCurrentTime || roomState.currentTime}
        currentLyrics={roomState.currentLyrics}
        reaction={roomState.reaction}
        members={roomState.members}
        tempo={dspSettings.tempo}
        vocalCutFilterActive={dspSettings.vocalCutMode}
        volume={roomState.volume ?? mainVolume}
        isMuted={roomState.isMuted ?? mainIsMuted}
        onExitMonitorMode={() => setIsMonitorMode(false)}
      />
    );
  }

  // If user is in Phone Remote Mode
  if (isMobileRemoteMode) {
    return (
      <>
      {relayWarning}
      <MobileRemoteView
        keyShift={roomState.keyShift || 0}
        vocalCut={!!roomState.vocalCut}
        onSetDsp={setDsp}
        roomId={roomId}
        user={user}
        onUpdateUser={setUser}
        currentSong={roomState.currentSong}
        queue={roomState.queue}
        history={roomState.history}
        playlists={user.playlists}
        members={roomState.members}
        currentLyrics={roomState.currentLyrics}
        isPlaying={roomState.isPlaying}
        onTogglePlay={togglePlay}
        onUpdateLyrics={updateLyrics}
        onAddToQueue={addToQueue}
        onRemoveFromQueue={removeFromQueue}
        onReorderQueue={reorderQueue}
        onPlayNow={playNow}
        onAddToPlaylist={addSongToPlaylist}
        onNextSong={nextSong}
        onSendReaction={sendReaction}
        onExitRemoteMode={() => setIsMobileRemoteMode(false)}
      />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-rose-500 selection:text-white pb-12">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          {/* Logo & Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 via-pink-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-rose-500/20 text-white">
              <Mic2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2">
                <span>YouTube Karaoke Studio</span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  LIVE
                </span>
              </h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                ค้นหาเพลง • วางลิงก์ YouTube • ตัดเสียงร้อง • เนื้อเพลงเรียลไทม์
              </p>
            </div>
          </div>

          {/* Right Controls: Room Code, Remote Button & Profile */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Room Sync Badge */}
            <button
              onClick={() => setIsMultiDeviceModalOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-xs font-semibold text-slate-200 transition-all shadow-sm"
              title="ซิงค์และเชื่อมต่อหลายอุปกรณ์"
            >
              <Users className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden sm:inline">ห้อง:</span>
              <span className="font-mono text-rose-400 font-bold">{roomId}</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </button>

            {/* Separate Monitor Screen Button (หน้าจอเเยก) */}
            <button
              onClick={() => setIsMonitorModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-md shadow-indigo-600/30 transition-all active:scale-95 border border-indigo-400/40"
              title="เปิดหน้าจอแยกสำหรับ Monitor / TV / โปรเจกเตอร์"
            >
              <Tv className="w-3.5 h-3.5 text-indigo-200" />
              <span>หน้าจอเเยก</span>
            </button>

            {/* Fullscreen Toggle Button */}
            <button
              onClick={handleToggleAppFullscreen}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 via-pink-600 to-indigo-600 hover:from-rose-500 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-rose-600/30 transition-all active:scale-95 border border-rose-400/40"
              title={isFullscreen ? 'ย่อหน้าจอปกติ' : 'ขยายเต็มหน้าจอ (Fullscreen)'}
            >
              {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มหน้าจอ'}</span>
            </button>

            {/* Mobile Remote Mode Button */}
            <button
              onClick={() => setIsMobileRemoteMode(true)}
              className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="เปลี่ยนเป็นโหมดรีโมทมือถือ"
            >
              <Smartphone className="w-4 h-4" />
              <span className="hidden md:inline">โหมดรีโมทมือถือ</span>
            </button>

            {/* User Profile Avatar */}
            <div
              onClick={() => setActiveTab('playlist')}
              className="flex items-center gap-1.5 p-1 pl-2 pr-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 cursor-pointer transition-colors"
              title="โปรไฟล์และเพลย์ลิสต์ส่วนตัว"
            >
              <span className="text-base">{user.avatar}</span>
              <span className="text-xs font-semibold text-slate-200 hidden lg:inline max-w-[100px] truncate">
                {user.name}
              </span>
            </div>
          </div>
        </div>
      </header>

      <label className="max-w-7xl mx-auto w-full px-3 sm:px-6 pt-2 flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={autoFill} onChange={(e) => setAutoFill(e.target.checked)} />
        เปิดเพลง YouTube ต่อเนื่องเมื่อคิวว่าง
      </label>
      <PartyTools
        sung={roomState.history.length}
        waiting={roomState.queue.length}
        showLibrary={showLibrary}
        onToggleLibrary={() => setShowLibrary((v) => !v)}
        onOpenFile={() => { if (roomState.isPlaying) togglePlay(); }}
      />

      {/* Floating Party Reaction Notification Banner */}
      {roomState.reaction && Date.now() - roomState.reaction.timestamp < 3500 && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/95 border border-amber-500/60 shadow-2xl shadow-amber-500/20 text-white text-xs font-bold flex items-center gap-2 animate-bounce">
          <span className="text-base">
            {roomState.reaction.type === 'applause' && '👏'}
            {roomState.reaction.type === 'cheer' && '🎉'}
            {roomState.reaction.type === 'horn' && '📢'}
            {roomState.reaction.type === 'heart' && '❤️'}
          </span>
          <span>
            {roomState.reaction.sender} ส่งเสียงเชียร์!
          </span>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-7xl mx-auto w-full px-3 sm:px-6 pt-4 sm:pt-6 flex-1 flex flex-col gap-6">
        {/* Top Grid: Player & Real-Time Synced Lyrics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: YouTube Player & Vocal/Audio Console (7 cols) */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <YouTubePlayer
              song={currentSong}
              isPlaying={roomState.isPlaying}
              onPlayStateChange={handlePlayStateChange}
              onTimeUpdate={handleTimeUpdate}
              onSeek={handleSeek}
              onEnded={nextSong}
              tempo={dspSettings.tempo}
              vocalCutFilterActive={dspSettings.vocalCutMode}
              volume={mainVolume}
              isMuted={mainIsMuted}
              onVolumeChange={handleVolumeChange}
            />

            {/* Vocal Cut Mode, Live Mic, and Audio Effects */}
            <VocalAndAudioControls
              currentSong={currentSong}
              dspSettings={dspSettings}
              onUpdateDspSettings={setDspSettings}
              onSwapSong={handleSwapSong}
              onSendReaction={sendReaction}
            />
          </div>

          {/* Right: Real-time Synchronized Lyrics Stage (5 cols) */}
          <div className="lg:col-span-5 h-[540px] sm:h-[600px] lg:h-[620px] xl:h-[660px] flex flex-col min-h-0">
            <KaraokeLyrics
              song={currentSong}
              currentTime={localCurrentTime}
              isPlaying={roomState.isPlaying}
              externalLyrics={roomState.currentLyrics}
              onLyricsLoaded={updateLyrics}
              onSeek={(seekTime) => {
                // Seek player
                setLocalCurrentTime(seekTime);
                syncPlayerState(roomState.isPlaying, seekTime);
              }}
            />
          </div>
        </div>

        <div className={showLibrary ? 'contents' : 'hidden'}>
        {/* Bottom Section: Search, Queue Booking, and Personal Playlists */}
        <div className="space-y-4">
          {/* Tab Navigation for Bottom Module */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveTab('search')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'search'
                    ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <Search className="w-4 h-4" />
                <span>ค้นหา / วางลิงก์ YouTube</span>
              </button>

              <button
                onClick={() => setActiveTab('queue')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all relative ${
                  activeTab === 'queue'
                    ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <ListMusic className="w-4 h-4" />
                <span>คิวเพลง ({roomState.queue.length})</span>
                {roomState.queue.length > 0 && (
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                )}
              </button>

              <button
                onClick={() => setActiveTab('playlist')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeTab === 'playlist'
                    ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30'
                    : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                <FolderHeart className="w-4 h-4" />
                <span>เพลย์ลิสต์ส่วนตัว ({user.playlists.length})</span>
              </button>
            </div>

            <div className="text-xs text-slate-400 hidden sm:block">
              {activeTab === 'search' && '💡 สามารถนำลิงก์ YouTube หรือชื่อเพลงมาวางได้ทันที'}
              {activeTab === 'queue' && '💡 ลากจัดลำดับ หรือกดแทรกคิวแรกได้ตามใจชอบ'}
              {activeTab === 'playlist' && '💡 สร้างคลังเพลงโปรดและจองคิวเพลงทั้งชุดในคลิกเดียว'}
            </div>
          </div>

          {/* Tab Views */}
          {activeTab === 'search' && (
            <SongSearchAndPaste
              onAddToQueue={addToQueue}
              onPlayNow={playNow}
              onAddToPlaylist={addSongToPlaylist}
              playlists={user.playlists}
            />
          )}

          {activeTab === 'queue' && (
            <QueueManager
              currentSong={roomState.currentSong}
              queue={roomState.queue}
              history={roomState.history}
              onRemoveFromQueue={removeFromQueue}
              onReorderQueue={reorderQueue}
              onPlayNow={playNow}
              onNextSong={nextSong}
            />
          )}

          {activeTab === 'playlist' && (
            <PlaylistManager
              user={user}
              onUpdateUser={setUser}
              onCreatePlaylist={createPlaylist}
              onDeletePlaylist={deletePlaylist}
              onRemoveSongFromPlaylist={removeSongFromPlaylist}
              onQueuePlaylist={(songs) => {
                songs.forEach((song) => addToQueue(song, false));
                setActiveTab('queue');
              }}
              onPlayNow={playNow}
            />
          )}
        </div>
        </div>
      </main>

      {relayWarning}

      {/* Multi-Device QR & Room Code Sync Modal */}
      <MultiDeviceModal
        isOpen={isMultiDeviceModalOpen}
        onClose={() => setIsMultiDeviceModalOpen(false)}
        roomId={roomId}
        onChangeRoom={changeRoom}
        members={roomState.members}
        isMobileRemoteMode={isMobileRemoteMode}
        onToggleRemoteMode={() => {
          setIsMobileRemoteMode(true);
          setIsMultiDeviceModalOpen(false);
        }}
      />

      {/* Separate Monitor Modal */}
      <MonitorModal
        isOpen={isMonitorModalOpen}
        onClose={() => setIsMonitorModalOpen(false)}
        roomId={roomId}
        onSwitchToMonitorMode={() => {
          setIsMonitorMode(true);
          setIsMonitorModalOpen(false);
        }}
      />
    </div>
  );
}
