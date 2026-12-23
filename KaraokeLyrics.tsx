import { SyncedLines, parseLrc, loadOwnLyrics, saveOwnLyrics } from './lyricsTools';
import React, { useState, useEffect, useRef } from 'react';
import { Song, LyricsData } from '../types';
import {
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Search,
  ZoomIn,
  ZoomOut,
  Play,
  Pause,
  Music,
  Info,
  X,
  BookOpen,
  ArrowUp,
  ArrowDown,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';

interface KaraokeLyricsProps {
  song: Song | null;
  currentTime: number;
  isPlaying?: boolean;
  onSeek: (time: number) => void;
  externalLyrics?: LyricsData | null;
  onLyricsLoaded?: (lyrics: LyricsData, isManual?: boolean) => void;
}

export const KaraokeLyrics: React.FC<KaraokeLyricsProps> = ({
  song,
  currentTime,
  isPlaying = true,
  externalLyrics,
  onLyricsLoaded,
}) => {
  const [lyricsData, setLyricsData] = useState<LyricsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [fontSize, setFontSize] = useState<'normal' | 'large' | 'huge'>('large');
  // Auto-scroll is PAUSED/STATIONARY by default until user clicks the button
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);
  // Speed in milliseconds per pixel: higher ms = slower movement
  const [scrollSpeedMs, setScrollSpeedMs] = useState<number>(150);
  const [copied, setCopied] = useState(false);
  const [scrollPercent, setScrollPercent] = useState(0);
  
  // Custom Song Search Modal for edge cases
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualArtist, setManualArtist] = useState('');

  const handleOpenSearchModal = () => {
    setManualTitle(lyricsData?.title || song?.title || '');
    setManualArtist(lyricsData?.artist || song?.artist || '');
    setShowSearchModal(true);
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollPosRef = useRef<number>(0);
  const autoScrollRafRef = useRef<number | null>(null);
  const userInteractingTimerRef = useRef<any>(null);
  const [isUserHovering, setIsUserHovering] = useState(false);

  // Load lyrics for current song
  const fetchLyrics = async (customT?: string, customA?: string, refresh: boolean = false, isManual: boolean = false) => {
    if (!song && !customT) {
      setLyricsData(null);
      return;
    }

    const own = !customT && !refresh ? loadOwnLyrics(song?.id) : null;
    if (own) {
      setLyricsData(own);
      onLyricsLoaded?.(own, true);
      return;
    }

    setIsLoading(true);
    try {
      const qTitle = customT || song?.title || '';
      const qArtist = customA !== undefined ? customA : (song?.artist || '');
      const queryParams = new URLSearchParams({
        title: qTitle,
        artist: qArtist,
        videoId: song?.id || '',
      });
      if (refresh) {
        queryParams.set('refresh', 'true');
      }
      if (isManual || customT) {
        queryParams.set('isManual', 'true');
      }

      const res = await fetch(`/api/lyrics?${queryParams.toString()}`);
      if (res.ok) {
        const data: LyricsData = await res.json();
        setLyricsData(data);
        onLyricsLoaded?.(data, isManual);
        // Reset scroll position to top on new song and keep it still
        scrollPosRef.current = 0;
        setScrollPercent(0);
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
        setIsAutoScrolling(false);
      } else {
        setLyricsData({
          songId: song?.id || '',
          title: qTitle,
          artist: qArtist,
          plainText: 'ไม่พบเนื้อเพลง',
          lyrics: 'ไม่พบเนื้อเพลง',
          paragraphs: ['ไม่พบเนื้อเพลง'],
          lines: [{ time: 0, text: 'ไม่พบเนื้อเพลง' }],
          source: 'not_found',
        });
      }
    } catch (err) {
      console.warn('Failed to load lyrics', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Sync external lyrics if updated remotely (e.g. from mobile remote)
  useEffect(() => {
    if (externalLyrics) {
      setLyricsData(externalLyrics);
    }
  }, [externalLyrics]);

  useEffect(() => {
    if (song) {
      fetchLyrics(song.title, song.artist, false);
    } else {
      setLyricsData(null);
    }
  }, [song?.id]);

  // Handle Smooth Continuous Auto-Scroll based on elapsed milliseconds
  useEffect(() => {
    if (!isAutoScrolling || isUserHovering) {
      if (autoScrollRafRef.current) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
      return;
    }

    let lastTimestamp = performance.now();

    const scrollLoop = (timestamp: number) => {
      const el = scrollContainerRef.current;
      if (el) {
        const deltaMs = Math.min(100, Math.max(1, timestamp - lastTimestamp));
        lastTimestamp = timestamp;

        // Speed step: 1 pixel every scrollSpeedMs milliseconds
        const speedStep = deltaMs / Math.max(25, scrollSpeedMs);

        // Sync with actual scroll if manually moved
        if (Math.abs(scrollPosRef.current - el.scrollTop) > 3) {
          scrollPosRef.current = el.scrollTop;
        }

        scrollPosRef.current += speedStep;
        el.scrollTop = Math.round(scrollPosRef.current);

        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 0) {
          setScrollPercent(Math.min(100, Math.round((el.scrollTop / maxScroll) * 100)));
        }

        // If reached bottom, pause gracefully
        if (maxScroll > 0 && el.scrollTop >= maxScroll - 2) {
          setIsAutoScrolling(false);
          return;
        }
      }
      autoScrollRafRef.current = requestAnimationFrame(scrollLoop);
    };

    autoScrollRafRef.current = requestAnimationFrame(scrollLoop);

    return () => {
      if (autoScrollRafRef.current) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
    };
  }, [isAutoScrolling, scrollSpeedMs, isUserHovering]);

  // Handle scroll events and sync position
  const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    scrollPosRef.current = el.scrollTop;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll > 0) {
      setScrollPercent(Math.min(100, Math.round((el.scrollTop / maxScroll) * 100)));
    }
  };

  // Pause auto-scroll temporarily when user manually interacts
  const handleUserInteraction = () => {
    setIsUserHovering(true);
    if (scrollContainerRef.current) {
      scrollPosRef.current = scrollContainerRef.current.scrollTop;
    }
    clearTimeout(userInteractingTimerRef.current);
    userInteractingTimerRef.current = setTimeout(() => {
      setIsUserHovering(false);
    }, 2800);
  };

  // Nudge scroll up/down
  const handleNudgeScroll = (delta: number) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    handleUserInteraction();
    el.scrollBy({ top: delta, behavior: 'smooth' });
    setTimeout(() => {
      if (scrollContainerRef.current) {
        scrollPosRef.current = scrollContainerRef.current.scrollTop;
      }
    }, 250);
  };

  // Scroll to Top
  const handleScrollToTop = () => {
    if (scrollContainerRef.current) {
      handleUserInteraction();
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      scrollPosRef.current = 0;
      setScrollPercent(0);
      // Keep existing isAutoScrolling state unchanged (do NOT force auto-scroll)
    }
  };

  // Scroll to Bottom
  const handleScrollToBottom = () => {
    if (scrollContainerRef.current) {
      handleUserInteraction();
      const bottom = scrollContainerRef.current.scrollHeight;
      scrollContainerRef.current.scrollTo({ top: bottom, behavior: 'smooth' });
      scrollPosRef.current = bottom;
      setScrollPercent(100);
    }
  };

  // Fine tune speed in milliseconds (between 30ms and 350ms)
  const handleAdjustSpeedMs = (delta: number) => {
    setScrollSpeedMs((prev) => Math.min(350, Math.max(30, prev + delta)));
  };

  // Handle Copy Lyrics to Clipboard
  const handleCopyLyrics = async () => {
    const textToCopy = lyricsData?.plainText || lyricsData?.lyrics || '';
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  // Submit manual search
  const handleManualSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) return;
    try {
      await fetchLyrics(manualTitle.trim(), manualArtist.trim(), true, true);
    } finally {
      setShowSearchModal(false);
    }
  };

  // Determine font size style
  const fontClasses = {
    normal: 'text-sm sm:text-base leading-relaxed',
    large: 'text-base sm:text-lg lg:text-xl leading-loose',
    huge: 'text-lg sm:text-2xl lg:text-3xl leading-loose font-medium',
  }[fontSize];

  // Get formatted paragraphs
  const paragraphs = lyricsData?.paragraphs && lyricsData.paragraphs.length > 0
    ? lyricsData.paragraphs
    : lyricsData?.plainText
    ? lyricsData.plainText.split(/\n\s*\n/).filter((p) => p.trim())
    : [];

  const timed = parseLrc((lyricsData as any)?.synced);
  const [pasteText, setPasteText] = useState<string | null>(null);

  return (
    <div className="h-full flex flex-col rounded-3xl bg-slate-900/90 border border-slate-800/80 shadow-2xl overflow-hidden backdrop-blur-xl">
      {/* Top Header & Toolbar */}
      <div className="p-3.5 sm:p-4 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2.5 bg-slate-950/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-rose-500 to-indigo-500 flex items-center justify-center text-white shrink-0 shadow-md shadow-rose-500/20">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="font-bold text-sm text-white truncate">เนื้อเพลงฉบับเต็ม</h3>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Sparkles className="w-2.5 h-2.5" /> เลื่อนอัตโนมัติ
              </span>
            </div>
            {song && (
              <p className="text-[11px] text-slate-400 truncate">
                {song.title} {song.artist ? `• ${song.artist}` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Toolbar Controls */}
        <div className="flex items-center gap-1.5">
          {/* Font Size Adjusters */}
          <div className="flex items-center bg-slate-800/80 rounded-xl p-0.5 border border-slate-700/60 text-slate-300">
            <button
              onClick={() => {
                if (fontSize === 'huge') setFontSize('large');
                else if (fontSize === 'large') setFontSize('normal');
              }}
              disabled={fontSize === 'normal'}
              className="p-1.5 hover:text-white disabled:opacity-30 transition-colors"
              title="ลดขนาดตัวอักษร"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-bold px-1.5 text-slate-400 select-none">
              {fontSize === 'normal' ? 'A' : fontSize === 'large' ? 'A+' : 'A++'}
            </span>
            <button
              onClick={() => {
                if (fontSize === 'normal') setFontSize('large');
                else if (fontSize === 'large') setFontSize('huge');
              }}
              disabled={fontSize === 'huge'}
              className="p-1.5 hover:text-white disabled:opacity-30 transition-colors"
              title="เพิ่มขนาดตัวอักษร"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Scroll to top button */}
          <button
            onClick={handleScrollToTop}
            className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 transition-colors"
            title="เลื่อนกลับไปบนสุด"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>

          {/* Auto Scroll Toggle */}
          <button
            onClick={() => setIsAutoScrolling(!isAutoScrolling)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
              isAutoScrolling
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-sm shadow-rose-500/20'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border-slate-700/60'
            }`}
            title="เปิด/ปิดการเลื่อนเนื้อเพลงอัตโนมัติ"
          >
            {isAutoScrolling ? (
              <>
                <Pause className="w-3 h-3 text-rose-400 animate-pulse" />
                <span className="hidden sm:inline">หยุดเลื่อน</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 text-emerald-400" />
                <span className="hidden sm:inline">เลื่อนจอ</span>
              </>
            )}
          </button>

          {/* Custom Search Button */}
          <button
            onClick={handleOpenSearchModal}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-rose-300 hover:text-white border border-rose-500/40 hover:border-rose-500/70 transition-all flex items-center gap-1.5 text-xs font-semibold shadow-sm"
            title="ระบุชื่อเพลงเพื่อดึงเนื้อร้อง"
          >
            <Search className="w-3.5 h-3.5 text-rose-400" />
            <span className="hidden sm:inline">ระบุชื่อเพลงเพื่อดึงเนื้อร้อง</span>
          </button>

          {/* Copy Button */}
          <button
            onClick={handleCopyLyrics}
            disabled={!lyricsData?.plainText}
            className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 transition-colors disabled:opacity-40"
            title="คัดลอกเนื้อเพลงทั้งหมด"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Refresh Button */}
          <button
            onClick={() => fetchLyrics(undefined, undefined, true)}
            disabled={isLoading || !song}
            className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 transition-colors disabled:opacity-40"
            title="โหลดเนื้อเพลงใหม่"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-rose-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Auto-scroll floating status and control bar */}
      <div className="px-3 sm:px-4 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-300">
        <div className="flex items-center gap-2.5">
          {/* Main Toggle Button: Stays still until user clicks */}
          {isAutoScrolling ? (
            <button
              onClick={() => setIsAutoScrolling(false)}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/30 transition-all"
              title="กดเพื่อหยุดเลื่อนหน้าจอ"
            >
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>หยุดเลื่อนจอ</span>
            </button>
          ) : (
            <button
              onClick={() => setIsAutoScrolling(true)}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/30 transition-all"
              title="กดเพื่อให้หน้าจอเริ่มเลื่อน"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>กดเลื่อนจอ</span>
            </button>
          )}

          {/* Status Label */}
          <div className="flex items-center gap-1.5 text-[11px]">
            {isAutoScrolling ? (
              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>กำลังเลื่อน ({scrollSpeedMs} ms/px)</span>
              </span>
            ) : (
              <span className="text-slate-400 font-medium flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-slate-500" />
                <span>อยู่นิ่ง (กดปุ่มเพื่อเลื่อน)</span>
              </span>
            )}
          </div>

          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
            {scrollPercent}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Speed selector in ms */}
          <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 px-1 font-medium">สปีด:</span>
            {[
              { ms: 240, label: '240ms (ช้ามาก)' },
              { ms: 180, label: '180ms (ช้า)' },
              { ms: 130, label: '130ms (กลาง)' },
              { ms: 80, label: '80ms (เร็ว)' },
            ].map(({ ms, label }) => (
              <button
                key={ms}
                onClick={() => setScrollSpeedMs(ms)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all ${
                  scrollSpeedMs === ms
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                }`}
                title={`ความเร็ว ${ms} ms/พิกเซล`}
              >
                {label}
              </button>
            ))}

            {/* Micro adjust */}
            <div className="flex items-center gap-0.5 ml-1 border-l border-slate-800 pl-1">
              <button
                onClick={() => handleAdjustSpeedMs(10)}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="เพิ่ม ms (เลื่อนช้าลง)"
              >
                +10ms
              </button>
              <button
                onClick={() => handleAdjustSpeedMs(-10)}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="ลด ms (เลื่อนเร็วขึ้น)"
              >
                -10ms
              </button>
            </div>
          </div>

          {/* Quick jump actions */}
          <div className="flex items-center gap-1">
            <button
              onClick={handleScrollToTop}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-medium border border-slate-700/60 transition-colors flex items-center gap-0.5"
              title="เลื่อนขึ้นบนสุด"
            >
              <ArrowUp className="w-3 h-3" />
              <span>บนสุด</span>
            </button>
            <button
              onClick={handleScrollToBottom}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-medium border border-slate-700/60 transition-colors flex items-center gap-0.5"
              title="เลื่อนลงล่างสุด"
            >
              <ArrowDown className="w-3 h-3" />
              <span>ล่างสุด</span>
            </button>
          </div>
        </div>
      </div>

      {song && (
        <div className="px-3 py-2 flex gap-2 text-xs text-slate-200">
          <button className="px-2 py-1 rounded bg-slate-800" onClick={() => setPasteText(pasteText === null ? '' : null)}>วางเนื้อเพลงเอง</button>
          <a className="px-2 py-1 rounded bg-slate-800" target="_blank" rel="noreferrer"
            href={`https://www.google.com/search?q=${encodeURIComponent('เนื้อเพลง ' + song.title + ' ' + (song.artist || ''))}`}>ค้นใน Google</a>
        </div>
      )}
      {song && pasteText !== null && (
        <div className="px-3 pb-2 space-y-1">
          <textarea className="w-full h-32 rounded bg-slate-950 border border-slate-700 p-2 text-sm text-white"
            value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
          <button className="px-3 py-1 rounded bg-emerald-600 text-white text-xs" onClick={() => {
            if (!pasteText.trim()) return;
            const data: any = saveOwnLyrics(song.id, song.title, pasteText);
            setLyricsData(data);
            onLyricsLoaded?.(data, true);
            setPasteText(null);
          }}>บันทึก</button>
        </div>
      )}

      {/* Main Content Area: Complete Readable Lyrics with Dedicated Scrollbar */}
      <div className="flex-1 min-h-0 relative flex flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={handleContainerScroll}
          onWheel={handleUserInteraction}
          onTouchMove={handleUserInteraction}
          onMouseDown={handleUserInteraction}
          className="flex-1 min-h-0 overflow-y-scroll lyrics-custom-scrollbar px-4 sm:px-6 py-6 select-text"
        >
          {!song ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-3">
              <Music className="w-12 h-12 text-slate-700" />
              <h4 className="text-base font-semibold text-slate-300">ยังไม่มีเพลงที่กำลังเล่น</h4>
              <p className="text-xs text-slate-500 max-w-sm">
                เลือกเพลงจากช่องค้นหา หรือกดเล่นเพลงจากคิวเพื่อดูเนื้อเพลงฉบับเต็มตรงเพลง
              </p>
            </div>
          ) : isLoading ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="w-8 h-8 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-semibold text-white">กำลังค้นหาเนื้อเพลงต้นฉบับ...</p>
              <p className="text-xs text-slate-400">ดึงเนื้อเพลงฉบับเต็มที่ตรงกับเพลง</p>
            </div>
          ) : paragraphs.length === 0 || lyricsData?.source === 'not_found' || lyricsData?.plainText === 'ไม่พบเนื้อเพลง' ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3 text-slate-400">
              <Info className="w-10 h-10 text-amber-400 opacity-80" />
              <h3 className="text-base font-bold text-white">ไม่พบเนื้อเพลง</h3>
              <p className="text-xs text-slate-400 max-w-sm">
                ไม่พบเนื้อเพลง สามารถกดปุ่ม "ระบุชื่อเพลงเพื่อดึงเนื้อร้อง" เพื่อระบุชื่อเพลงและศิลปิน (ไม่บังคับ) สำหรับค้นหาจากเว็บไซต์ต่างๆ
              </p>
              <button
                onClick={handleOpenSearchModal}
                className="mt-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-indigo-600 hover:from-rose-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-rose-600/30 flex items-center gap-2"
              >
                <Search className="w-3.5 h-3.5" />
                <span>ระบุชื่อเพลงเพื่อดึงเนื้อร้อง</span>
              </button>
            </div>
          ) : timed.length > 0 ? (
            <SyncedLines key={song.id} lines={timed} currentTime={currentTime} />
          ) : (
            <div className="max-w-2xl mx-auto space-y-8 pb-16">
              {/* Song Title Banner */}
              <div className="text-center pb-4 border-b border-slate-800/80 space-y-1">
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {lyricsData?.title || song.title}
                </h2>
                {(lyricsData?.artist || song.artist) && (
                  <p className="text-sm font-semibold text-rose-400">
                    {lyricsData?.artist || song.artist}
                  </p>
                )}
              </div>

              {/* Paragraph / Verse Blocks */}
              <div className="space-y-6">
                {paragraphs.map((para, idx) => {
                  const lines = para.split('\n').filter((l) => l.trim());
                  return (
                    <div
                      key={idx}
                      className="p-4 sm:p-5 rounded-2xl bg-slate-950/40 hover:bg-slate-950/60 border border-slate-800/40 transition-colors text-center"
                    >
                      <div className={`space-y-2 text-slate-100 font-sans tracking-wide ${fontClasses}`}>
                        {lines.map((line, lIdx) => (
                          <p key={lIdx} className="hover:text-rose-300 transition-colors">
                            {line}
                          </p>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="text-center pt-6 text-[11px] text-slate-500">
                — สิ้นสุดเนื้อเพลง —
              </div>
            </div>
          )}
        </div>

        {/* Floating Quick Scroll Controls Pill */}
        {paragraphs.length > 0 && (
          <div className="absolute right-4 bottom-4 z-20 flex flex-col items-center gap-1.5 p-1.5 rounded-2xl bg-slate-900/90 border border-slate-700/80 backdrop-blur-md shadow-2xl">
            <button
              onClick={() => handleNudgeScroll(-160)}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-500 text-slate-300 hover:text-white transition-colors"
              title="เลื่อนขึ้น 160px"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsAutoScrolling(!isAutoScrolling)}
              className={`p-2 rounded-xl transition-all ${
                isAutoScrolling
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/30'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/30'
              }`}
              title={isAutoScrolling ? 'กดเพื่อหยุดเลื่อนจอ' : 'กดเพื่อเริ่มเลื่อนจอ'}
            >
              {isAutoScrolling ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </button>
            <button
              onClick={() => handleNudgeScroll(160)}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-500 text-slate-300 hover:text-white transition-colors"
              title="เลื่อนลง 160px"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
            <span className="text-[9px] font-mono text-slate-400 px-1">
              {scrollSpeedMs}ms
            </span>
          </div>
        )}
      </div>

      {/* Manual Search Modal */}
      {showSearchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-rose-400" />
                <h3 className="font-bold text-sm text-white">ระบุชื่อเพลงเพื่อดึงเนื้อร้อง</h3>
              </div>
              <button
                onClick={() => setShowSearchModal(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              ระบุชื่อเพลงเพื่อดึงเนื้อร้องจากเว็บไซต์ต่างๆ พร้อมเทียบชื่อเพลงกับศิลปิน (ศิลปินไม่บังคับ):
            </p>

            <form onSubmit={handleManualSearchSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  ชื่อเพลง:
                </label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="เช่น คู่ชีวิต, นะหน้าทอง, ลม"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  ศิลปิน (ไม่บังคับ):
                </label>
                <input
                  type="text"
                  value={manualArtist}
                  onChange={(e) => setManualArtist(e.target.value)}
                  placeholder="เช่น Cocktail, โจอี้ ภูวศิษฐ์, หนุ่ม กะลา"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSearchModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={!manualTitle.trim() || isLoading}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-indigo-600 hover:from-rose-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-rose-600/30 disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isLoading ? 'กำลังดึงเนื้อร้อง...' : 'ดึงเนื้อร้อง'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
