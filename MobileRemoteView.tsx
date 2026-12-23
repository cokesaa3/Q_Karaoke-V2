import React, { useState, useEffect } from 'react';
import { Song, QueueItem, Playlist, RoomMember, LyricsData, UserProfile } from '../types';
import { SongSearchAndPaste } from './SongSearchAndPaste';
import { RemoteNameModal } from './RemoteNameModal';
import {
  Smartphone,
  Tv,
  ListMusic,
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Sparkles,
  BookOpen,
  X,
  Search,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Music2,
  Check,
  Copy,
  History,
  Radio,
  Zap,
  User,
} from 'lucide-react';

interface MobileRemoteViewProps {
  keyShift: number;
  vocalCut: boolean;
  onSetDsp: (keyShift: number, vocalCut: boolean) => void;
  roomId: string;
  user?: UserProfile;
  onUpdateUser?: (user: UserProfile) => void;
  currentSong: QueueItem | null;
  queue: QueueItem[];
  history?: QueueItem[];
  playlists: Playlist[];
  members: RoomMember[];
  currentLyrics?: LyricsData | null;
  onUpdateLyrics?: (lyrics: LyricsData | null) => void;
  onAddToQueue: (song: Song, priority?: boolean) => void;
  onRemoveFromQueue?: (queueId: string) => void;
  onReorderQueue?: (sourceIndex: number, destinationIndex: number) => void;
  onPlayNow: (song: Song) => void;
  onAddToPlaylist: (playlistId: string, song: Song) => void;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onNextSong: () => void;
  onReplaySong?: () => void;
  onSendReaction: (type: 'applause' | 'cheer' | 'horn' | 'heart') => void;
  onExitRemoteMode: () => void;
}

export const MobileRemoteView: React.FC<MobileRemoteViewProps> = ({
  keyShift,
  vocalCut,
  onSetDsp,
  roomId,
  user,
  onUpdateUser,
  currentSong,
  queue,
  history = [],
  playlists,
  members,
  currentLyrics,
  isPlaying = false,
  onTogglePlay,
  onUpdateLyrics,
  onAddToQueue,
  onRemoveFromQueue,
  onReorderQueue,
  onPlayNow,
  onAddToPlaylist,
  onNextSong,
  onReplaySong,
  onSendReaction,
  onExitRemoteMode,
}) => {
  // Mobile Tabs: 'queue' (คิวเพลง), 'search' (ค้นหาเพลง), 'lyrics' (เนื้อเพลงฉบับเต็ม)
  const [activeTab, setActiveTab] = useState<'queue' | 'search' | 'lyrics'>('queue');
  const [showLyricsModal, setShowLyricsModal] = useState(false);
  const [lyricsData, setLyricsData] = useState<LyricsData | null>(currentLyrics || null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [copiedLyrics, setCopiedLyrics] = useState(false);

  // Current user info with fallback
  const currentUser: UserProfile = user || {
    id: 'user-guest',
    name: 'นักร้องเสียงใส 🎤',
    avatar: '🎤',
    favorites: [],
    playlists: [],
  };

  // Remote Name Setup Modal (pops up on QR scan / first visit)
  const [showNameModal, setShowNameModal] = useState(() => {
    if (typeof window === 'undefined') return false;
    const urlParams = new URLSearchParams(window.location.search);
    const isRemoteUrl = urlParams.get('remote') === '1' || urlParams.get('remote') === 'true';
    const confirmed = localStorage.getItem('karaoke_remote_name_confirmed');
    if (!confirmed) return true;
    const roomConfirmed = localStorage.getItem(`karaoke_remote_name_${roomId}`);
    if (isRemoteUrl && !roomConfirmed) return true;
    return false;
  });

  const handleSaveName = (newName: string, newAvatar: string) => {
    if (user && onUpdateUser) {
      onUpdateUser({
        ...user,
        name: newName,
        avatar: newAvatar,
      });
    }
    localStorage.setItem('karaoke_remote_name_confirmed', 'true');
    localStorage.setItem(`karaoke_remote_name_${roomId}`, 'true');
    setShowNameModal(false);
  };

  // Manual Lyrics Search Modal State
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [presetQuery, setPresetQuery] = useState('');
  const [searchTitle, setSearchTitle] = useState('');
  const [searchArtist, setSearchArtist] = useState('');

  const handleOpenSearchModal = () => {
    setSearchTitle(lyricsData?.title || currentSong?.song.title || '');
    setSearchArtist(lyricsData?.artist || currentSong?.song.artist || '');
    setShowSearchModal(true);
  };

  // 1. Sync immediately when room's currentLyrics changes from Desktop or other clients
  useEffect(() => {
    if (currentLyrics) {
      setLyricsData(currentLyrics);
    }
  }, [currentLyrics]);

  // 2. Fetch lyrics when current song changes and room doesn't have it yet
  useEffect(() => {
    if (!currentSong?.song) {
      setLyricsData(null);
      return;
    }

    // If room already has matching lyrics, use it
    if (currentLyrics && (currentLyrics.songId === currentSong.song.id || currentLyrics.title)) {
      setLyricsData(currentLyrics);
      return;
    }

    // Otherwise fetch from API
    fetchLyricsFromApi(currentSong.song.title, currentSong.song.artist, false);
  }, [currentSong?.song.id]);

  const fetchLyricsFromApi = async (title: string, artist = '', forceRefresh = false, isManual = false) => {
    if (!title) return;
    setIsLoadingLyrics(true);
    try {
      const queryParams = new URLSearchParams({
        title: title.trim(),
        artist: artist.trim(),
        videoId: currentSong?.song.id || '',
      });
      if (forceRefresh) {
        queryParams.set('refresh', 'true');
      }
      if (isManual) {
        queryParams.set('isManual', 'true');
      }
      const res = await fetch(`/api/lyrics?${queryParams.toString()}`);
      if (res.ok) {
        const data: LyricsData = await res.json();
        setLyricsData(data);
        // Sync updated lyrics to the room so TV and all devices get it immediately!
        onUpdateLyrics?.(data);
      }
    } catch (err) {
      console.warn('Failed to fetch lyrics on mobile', err);
    } finally {
      setIsLoadingLyrics(false);
      setShowSearchModal(false);
    }
  };

  const handleManualSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTitle.trim()) return;
    fetchLyricsFromApi(searchTitle.trim(), searchArtist.trim(), true, true);
  };

  const handleCopyLyrics = async () => {
    const text = lyricsData?.plainText || lyricsData?.lyrics || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLyrics(true);
      setTimeout(() => setCopiedLyrics(false), 2000);
    } catch (e) {}
  };

  // Render paragraphs helper
  const renderLyricsContent = () => {
    if (isLoadingLyrics) {
      return (
        <div className="py-12 flex flex-col items-center justify-center space-y-3">
          <div className="w-8 h-8 border-3 border-rose-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-slate-400">กำลังค้นหาเนื้อเพลงฉบับเต็ม...</span>
        </div>
      );
    }

    const paragraphs = lyricsData?.paragraphs && lyricsData.paragraphs.length > 0
      ? lyricsData.paragraphs
      : lyricsData?.plainText
      ? lyricsData.plainText.split(/\n\s*\n/).filter((p) => p.trim())
      : [];

    if (paragraphs.length > 0) {
      return (
        <div className="space-y-4 text-center select-text">
          {paragraphs.map((para: string, idx: number) => {
            const lines = para.split('\n').filter((l: string) => l.trim());
            return (
              <div
                key={idx}
                className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/70 space-y-1.5 shadow-sm"
              >
                {lines.map((line: string, lIdx: number) => (
                  <p key={lIdx} className="text-sm font-medium text-slate-200 leading-relaxed">
                    {line}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      );
    }

    if (
      lyricsData?.source === 'not_found' ||
      lyricsData?.plainText === 'ไม่พบเนื้อเพลง' ||
      (!paragraphs.length && (!lyricsData?.plainText || lyricsData?.plainText === 'ไม่พบเนื้อเพลง'))
    ) {
      return (
        <div className="py-12 text-center space-y-3">
          <p className="text-base font-bold text-white">ไม่พบเนื้อเพลง</p>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            ไม่พบเนื้อเพลง สามารถกดปุ่ม "ระบุชื่อเพลงเพื่อดึงเนื้อร้อง" เพื่อระบุชื่อเพลงและศิลปิน (ไม่บังคับ) สำหรับค้นหาจากเว็บไซต์ต่างๆ
          </p>
          <button
            onClick={handleOpenSearchModal}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-rose-600/30"
          >
            <Search className="w-3.5 h-3.5" />
            <span>ระบุชื่อเพลงเพื่อดึงเนื้อร้อง</span>
          </button>
        </div>
      );
    }

    if (lyricsData?.plainText) {
      return (
        <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/70 text-center whitespace-pre-line text-sm text-slate-200 leading-relaxed select-text">
          {lyricsData.plainText}
        </div>
      );
    }

    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-base font-bold text-white">ไม่พบเนื้อเพลง</p>
        <button
          onClick={handleOpenSearchModal}
          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-rose-600/30"
        >
          <Search className="w-3.5 h-3.5" />
          <span>ระบุชื่อเพลงเพื่อดึงเนื้อร้อง</span>
        </button>
      </div>
    );
  };

  return (
    <div className="max-w-md mx-auto min-h-screen bg-slate-950 text-slate-100 flex flex-col p-3.5 sm:p-4 space-y-3.5 pb-16">
      {/* Mobile Top Header */}
      <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-900 border border-slate-800 shadow-lg">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-rose-500 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-rose-500/20">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <span>รีโมทคาราโอเกะ</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </h2>
            <p className="text-[10px] text-slate-400 font-mono">
              ห้อง: <span className="text-rose-400 font-bold">{roomId}</span> • {members.length || 1} เครื่องเชื่อมต่อ
            </p>
          </div>
        </div>

        <button
          onClick={onExitRemoteMode}
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1.5 border border-slate-700 transition-colors"
          title="สลับไปหน้าจอใหญ่"
        >
          <Tv className="w-4 h-4 text-rose-400" />
          <span className="text-[11px] font-medium">สลับจอใหญ่</span>
        </button>
      </div>

      {/* User Identity Banner on Remote (shows who you are and tap to edit name) */}
      <div className="flex items-center justify-between p-2.5 px-3 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/40 border border-slate-800 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-slate-800 flex items-center justify-center text-lg border border-slate-700/80 shrink-0">
            {currentUser.avatar || '🎤'}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-slate-400">ชื่อของคุณบนคิวเพลง:</span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold border border-rose-500/30">
                คุณ
              </span>
            </div>
            <p className="text-xs font-bold text-white truncate max-w-[170px] sm:max-w-[220px]">
              {currentUser.name}
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowNameModal(true)}
          className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-medium flex items-center gap-1 border border-slate-700/80 transition-colors shrink-0 active:scale-95"
          title="แตะเพื่อเปลี่ยนชื่อและรูปโปรไฟล์ของคุณ"
        >
          <User className="w-3.5 h-3.5 text-rose-400" />
          <span>เปลี่ยนชื่อ</span>
        </button>
      </div>

      {/* Currently Playing Card on TV */}
      {currentSong ? (
        <div className="p-3.5 rounded-2xl bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border border-rose-500/40 space-y-2.5 shadow-xl shadow-rose-950/20">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-rose-400 tracking-wider flex items-center gap-1.5">
              <Radio className="w-3 h-3 animate-pulse text-rose-400" />
              <span>กำลังร้องบนจอทีวี:</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-medium border border-rose-500/30">
              {currentSong.song.durationFormatted || 'LIVE'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <img
              src={currentSong.song.thumbnail}
              alt={currentSong.song.title}
              className="w-13 h-13 rounded-xl object-cover border border-slate-800 shrink-0 shadow-md"
            />
            <div className="min-w-0 flex-1">
              <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                {currentSong.song.title}
              </h4>
              <p className="text-[11px] text-slate-400 truncate">
                {currentSong.song.artist}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-xs">{currentSong.requestedBy.avatar || '🎤'}</span>
                <span className="text-[10px] text-slate-300 truncate font-medium">
                  จองโดย <span className="text-rose-400">{currentSong.requestedBy.name}</span>
                  {(currentSong.requestedBy?.id === currentUser.id || currentSong.requestedBy?.name === currentUser.name) && (
                    <span className="ml-1 text-amber-400 font-semibold">(ของคุณ ✨)</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {[['คีย์ผู้ชาย', 'คาราโอเกะ คีย์ผู้ชาย'], ['คีย์ผู้หญิง', 'คาราโอเกะ คีย์ผู้หญิง'], ['ตัดเสียงร้อง', 'คาราโอเกะ']].map(([label, words]) => (
              <button key={label} className="px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-200"
                onClick={() => { setPresetQuery(`${currentSong.song.title} ${words}`); setActiveTab('search'); }}>
                ค้นหา{label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <span>ไฟล์บนจอคอม: คีย์ {keyShift > 0 ? '+' : ''}{keyShift}</span>
            <button className="px-3 py-1 rounded bg-slate-800" onClick={() => onSetDsp(keyShift - 1, vocalCut)}>−</button>
            <button className="px-3 py-1 rounded bg-slate-800" onClick={() => onSetDsp(keyShift + 1, vocalCut)}>+</button>
            <button className="px-2 py-1 rounded bg-slate-800" onClick={() => onSetDsp(keyShift, !vocalCut)}>ตัดร้อง: {vocalCut ? 'เปิด' : 'ปิด'}</button>
          </div>

          {/* Quick TV playback controls & Lyrics Button */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
            <button
              onClick={() => {
                setActiveTab('lyrics');
                setShowLyricsModal(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 text-xs flex items-center gap-1.5 border border-indigo-500/30 font-medium transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>ดูเนื้อเพลง</span>
            </button>

            <div className="flex items-center gap-1.5">
              {/* Play / Pause Toggle Button */}
              {onTogglePlay && (
                <button
                  onClick={onTogglePlay}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 border ${
                    isPlaying
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500/40 shadow-emerald-600/20'
                  }`}
                  title={isPlaying ? 'หยุดชั่วคราว' : 'เล่นต่อ'}
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      <span>หยุด</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>เล่น</span>
                    </>
                  )}
                </button>
              )}

              {/* Skip Song Button */}
              <button
                onClick={onNextSong}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-rose-600/30 transition-all active:scale-95"
                title="ข้ามเพลงแล้วเริ่มเล่นเพลงต่อไปทันที"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>ข้ามเพลง</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
          <Music2 className="w-7 h-7 text-slate-600 mx-auto" />
          <p className="text-xs text-slate-400 font-medium">ทีวียังไม่มีเพลงที่กำลังเล่น</p>
          <button
            onClick={() => setActiveTab('search')}
            className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-rose-600/30"
          >
            <Search className="w-3.5 h-3.5" />
            <span>ค้นหาเพลงเพื่อเริ่มเล่น</span>
          </button>
        </div>
      )}

      {/* Main Navigation Segmented Control */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900 border border-slate-800">
        <button
          onClick={() => setActiveTab('queue')}
          className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'queue'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" />
          <span>คิวเพลง</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
            activeTab === 'queue' ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
          }`}>
            {queue.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('search')}
          className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'search'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span>ค้นหาเพลง</span>
        </button>

        <button
          onClick={() => setActiveTab('lyrics')}
          className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'lyrics'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>เนื้อเพลง</span>
        </button>
      </div>

      {/* TAB 1: คิวเพลง (Queue Management) */}
      {activeTab === 'queue' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              <ListMusic className="w-4 h-4 text-rose-400" />
              <span>รายการคิวเพลง ({queue.length} เพลง)</span>
            </h3>
            {queue.length > 0 && (
              <span className="text-[10px] text-slate-400">
                เพลงจะเล่นต่อเนื่องอัตโนมัติ
              </span>
            )}
          </div>

          {queue.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900/80 border border-slate-800 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-800/80 flex items-center justify-center text-slate-500 mx-auto">
                <ListMusic className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">ยังไม่มีเพลงในคิว</p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  กดปุ่มค้นหาเพลงเพื่อเพิ่มเพลงโปรดเข้าคิวร้องล่วงหน้าได้เลย
                </p>
              </div>
              <button
                onClick={() => setActiveTab('search')}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-rose-600/30 transition-all active:scale-95"
              >
                <Search className="w-3.5 h-3.5" />
                <span>ค้นหาและเพิ่มเพลงเข้าคิว</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {queue.map((item, index) => {
                const isNext = index === 0;
                return (
                  <div
                    key={item.queueId}
                    className={`p-3 rounded-2xl border transition-all ${
                      isNext
                        ? 'bg-slate-900 border-amber-500/50 shadow-md shadow-amber-500/5'
                        : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {/* Queue Number Badge */}
                      <div className="flex flex-col items-center justify-center pt-0.5">
                        <span
                          className={`w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center ${
                            isNext
                              ? 'bg-amber-500 text-slate-950 font-extrabold shadow-sm'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          #{index + 1}
                        </span>
                        {isNext && (
                          <span className="text-[8px] font-bold text-amber-400 mt-0.5">
                            ต่อไป
                          </span>
                        )}
                      </div>

                      {/* Thumbnail */}
                      <img
                        src={item.song.thumbnail}
                        alt={item.song.title}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-800 shrink-0"
                      />

                      {/* Song Details */}
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-bold text-white truncate">
                          {item.song.title}
                        </h4>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.song.artist}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`text-[10px] flex items-center gap-1 px-1.5 py-0.5 rounded-md ${
                              item.requestedBy?.id === currentUser.id || item.requestedBy?.name === currentUser.name
                                ? 'bg-rose-500/20 text-rose-300 font-semibold border border-rose-500/30'
                                : 'bg-slate-800/80 text-slate-400'
                            }`}
                          >
                            <span>{item.requestedBy.avatar || '🎤'}</span>
                            <span className="truncate max-w-[120px]">
                              {item.requestedBy.name}
                              {(item.requestedBy?.id === currentUser.id || item.requestedBy?.name === currentUser.name) ? ' (ของคุณ)' : ''}
                            </span>
                          </span>
                          {item.song.durationFormatted && (
                            <span className="text-[10px] text-slate-500 font-mono">
                              • {item.song.durationFormatted}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons for this queue item */}
                    <div className="flex items-center justify-between gap-1.5 pt-2.5 mt-2 border-t border-slate-800/80">
                      {/* Priority Move to Top */}
                      <div className="flex items-center gap-1">
                        {index > 0 && onReorderQueue && (
                          <button
                            onClick={() => onReorderQueue(index, 0)}
                            className="px-2 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-[11px] font-medium flex items-center gap-1 border border-amber-500/30 transition-colors"
                            title="ลัดคิวเป็นลำดับถัดไป"
                          >
                            <Zap className="w-3 h-3 text-amber-400" />
                            <span>ลัดคิว</span>
                          </button>
                        )}

                        {/* Move Up / Down fine ordering */}
                        {onReorderQueue && (
                          <div className="flex items-center gap-0.5">
                            <button
                              disabled={index === 0}
                              onClick={() => onReorderQueue(index, index - 1)}
                              className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 disabled:opacity-30 disabled:pointer-events-none"
                              title="เลื่อนขึ้น"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              disabled={index === queue.length - 1}
                              onClick={() => onReorderQueue(index, index + 1)}
                              className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 disabled:opacity-30 disabled:pointer-events-none"
                              title="เลื่อนลง"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {/* Play Now Immediately on TV */}
                        <button
                          onClick={() => onPlayNow(item.song)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 border border-emerald-500/30 transition-colors"
                          title="เล่นเพลงนี้ทันทีบนจอทีวี"
                        >
                          <Play className="w-3 h-3 fill-emerald-400 text-emerald-400" />
                          <span>เล่นเลย</span>
                        </button>

                        {/* Remove from Queue */}
                        {onRemoveFromQueue && (
                          <button
                            onClick={() => onRemoveFromQueue(item.queueId)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/40 text-slate-400 hover:text-rose-400 transition-colors"
                            title="ลบออกจากคิว"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* History Preview if available */}
          {history && history.length > 0 && (
            <div className="p-3 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-2.5 mt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-slate-400" />
                  <span>ประวัติเพลงที่ร้องเสร็จแล้ว ({history.length})</span>
                </span>
              </div>
              <div className="space-y-1.5">
                {history.slice(0, 4).map((h) => (
                  <div
                    key={h.queueId}
                    className="p-2 rounded-xl bg-slate-950/70 border border-slate-800/50 flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-medium text-slate-200 truncate">{h.song.title}</p>
                      <p className="text-[10px] text-slate-500 truncate">{h.song.artist}</p>
                    </div>
                    <button
                      onClick={() => onAddToQueue(h.song)}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] shrink-0 font-medium transition-colors"
                    >
                      + ร้องอีกครั้ง
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ค้นหาเพลง (Search & Book Songs) */}
      {activeTab === 'search' && (
        <div className="space-y-3">
          <SongSearchAndPaste
            presetQuery={presetQuery}
            onAddToQueue={onAddToQueue}
            onPlayNow={onPlayNow}
            onAddToPlaylist={onAddToPlaylist}
            playlists={playlists}
          />
        </div>
      )}

      {/* TAB 3: เนื้อเพลงฉบับเต็ม (Full Lyrics Sync Tab) */}
      {activeTab === 'lyrics' && (
        <div className="space-y-3">
          {/* Lyrics Toolbar & Sync Status */}
          <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-white truncate">
                  {lyricsData?.title || currentSong?.song.title || 'เนื้อเพลงฉบับเต็ม'}
                </h3>
                <p className="text-xs text-rose-400 truncate">
                  {lyricsData?.artist || currentSong?.song.artist || 'ซิงค์เรียลไทม์กับจอใหญ่'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={handleOpenSearchModal}
                  className="px-2.5 py-1 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-medium border border-rose-500/30 flex items-center gap-1 transition-colors"
                  title="ระบุชื่อเพลงเพื่อดึงเนื้อร้อง"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>ระบุชื่อเพลง</span>
                </button>

                <button
                  onClick={() => fetchLyricsFromApi(searchTitle || currentSong?.song.title || '', searchArtist || currentSong?.song.artist || '', true)}
                  disabled={isLoadingLyrics}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
                  title="รีเฟรชเนื้อเพลงทันที"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLyrics ? 'animate-spin text-rose-400' : ''}`} />
                </button>

                <button
                  onClick={handleCopyLyrics}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
                  title="คัดลอกเนื้อเพลง"
                >
                  {copiedLyrics ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1.5 border-t border-slate-800/80">
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                อัปเดตแบบเรียลไทม์ (ทีวี + มือถือ)
              </span>
              <span>แหล่งที่มา: {lyricsData?.source || 'อัตโนมัติ'}</span>
            </div>
          </div>

          {/* Lyrics Content Container */}
          <div className="p-4 rounded-3xl bg-slate-900 border border-slate-800 shadow-xl max-h-[62vh] overflow-y-auto">
            {renderLyricsContent()}
          </div>
        </div>
      )}

      {/* Floating Lyrics Bottom Sheet Modal (if user opens from Quick View) */}
      {showLyricsModal && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-h-[85vh] rounded-t-3xl bg-slate-900 border-t border-slate-800 flex flex-col overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
              <div className="min-w-0 pr-2">
                <h3 className="font-bold text-sm text-white truncate">
                  {lyricsData?.title || currentSong?.song.title || 'เนื้อเพลงฉบับเต็ม'}
                </h3>
                <p className="text-xs text-rose-400 truncate">
                  {lyricsData?.artist || currentSong?.song.artist || 'ซิงค์เรียลไทม์กับจอใหญ่'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleOpenSearchModal}
                  className="p-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
                  title="ค้นหาเนื้อเพลงทันที"
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setShowLyricsModal(false)}
                  className="p-1.5 rounded-full bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {renderLyricsContent()}
            </div>
          </div>
        </div>
      )}

      {/* Modal: ค้นหาเนื้อเพลงทันที / แก้ไขชื่อเพลง */}
      {showSearchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-rose-400" />
                <span>ระบุชื่อเพลงเพื่อดึงเนื้อร้อง</span>
              </h3>
              <button
                onClick={() => setShowSearchModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              ระบุชื่อเพลงเพื่อดึงเนื้อร้องจากเว็บไซต์ต่างๆ พร้อมเทียบชื่อเพลงกับศิลปิน (ศิลปินไม่บังคับ) และอัปเดตพร้อมกันทั้งบนมือถือและจอใหญ่ทันที
            </p>

            <form onSubmit={handleManualSearchSubmit} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  ชื่อเพลง:
                </label>
                <input
                  type="text"
                  value={searchTitle}
                  onChange={(e) => setSearchTitle(e.target.value)}
                  placeholder="เช่น โต๊ะริม, ทรงอย่างแบด..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-300 block mb-1">
                  ศิลปิน (ไม่บังคับ):
                </label>
                <input
                  type="text"
                  value={searchArtist}
                  onChange={(e) => setSearchArtist(e.target.value)}
                  placeholder="เช่น Nont Tanont, Paper Planes..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSearchModal(false)}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isLoadingLyrics || !searchTitle.trim()}
                  className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white shadow-md shadow-rose-600/30 flex items-center justify-center gap-1.5"
                >
                  {isLoadingLyrics ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>ดึงเนื้อร้อง</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Party Reactions Toolbar (Floating or Pinned at Bottom) */}
      <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
        <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>กดส่งเสียงเชียร์ไปยังจอใหญ่:</span>
        </span>
        <div className="grid grid-cols-4 gap-2">
          <button
            onClick={() => onSendReaction('applause')}
            className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs flex flex-col items-center gap-1 active:scale-95 transition-all border border-slate-700/60 shadow-sm"
          >
            <span className="text-base">👏</span>
            <span className="text-[10px] text-slate-300 font-medium">ปรบมือ</span>
          </button>
          <button
            onClick={() => onSendReaction('cheer')}
            className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs flex flex-col items-center gap-1 active:scale-95 transition-all border border-slate-700/60 shadow-sm"
          >
            <span className="text-base">🎉</span>
            <span className="text-[10px] text-slate-300 font-medium">เสียงเฮ</span>
          </button>
          <button
            onClick={() => onSendReaction('horn')}
            className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs flex flex-col items-center gap-1 active:scale-95 transition-all border border-slate-700/60 shadow-sm"
          >
            <span className="text-base">📢</span>
            <span className="text-[10px] text-amber-400 font-medium">แตร DJ</span>
          </button>
          <button
            onClick={() => onSendReaction('heart')}
            className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs flex flex-col items-center gap-1 active:scale-95 transition-all border border-slate-700/60 shadow-sm"
          >
            <span className="text-base">❤️</span>
            <span className="text-[10px] text-rose-400 font-medium">ส่งรัก</span>
          </button>
        </div>
      </div>

      {/* Name Setup Modal on Mobile Remote */}
      <RemoteNameModal
        isOpen={showNameModal}
        onClose={() => setShowNameModal(false)}
        currentName={currentUser.name}
        currentAvatar={currentUser.avatar}
        onSave={handleSaveName}
        isInitialSetup={!localStorage.getItem('karaoke_remote_name_confirmed')}
      />
    </div>
  );
};
