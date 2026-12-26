import React, { useState, useEffect, useRef } from 'react';
import { Song, Playlist } from './types';
import { POPULAR_KARAOKE_HITS, GENRE_PRESETS } from './defaultCatalog';
import {
  Search,
  Link,
  Mic,
  MicOff,
  Sparkles,
  Plus,
  Play,
  Zap,
  BookmarkPlus,
  X,
  Check,
  Music2,
  RefreshCw,
} from 'lucide-react';

interface SongSearchAndPasteProps {
  presetQuery?: string;
  onAddToQueue: (song: Song, priority?: boolean) => void;
  onPlayNow: (song: Song) => void;
  onAddToPlaylist: (playlistId: string, song: Song) => void;
  playlists: Playlist[];
}

export const SongSearchAndPaste: React.FC<SongSearchAndPasteProps> = ({
  onAddToQueue,
  onPlayNow,
  onAddToPlaylist,
  playlists,
  presetQuery,
}) => {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<Song[]>(POPULAR_KARAOKE_HITS);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [addedSongId, setAddedSongId] = useState<string | null>(null);
  const [playlistDropdownSong, setPlaylistDropdownSong] = useState<Song | null>(null);

  const mediaRecorderRef = useRef<any>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (presetQuery) {
      setQuery(presetQuery);
      handleSearch(presetQuery);
    }
  }, [presetQuery]);

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [normal, setNormal] = useState(false);
  const typedRef = useRef(false); // suggest only for typing, not for picked or voice text

  useEffect(() => {
    const q = query.trim();
    if (!typedRef.current || q.length < 2 || /^https?:/i.test(q)) { setSuggestions([]); return; }
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const data = await (await fetch(`/api/youtube/suggest?q=${encodeURIComponent(q)}`)).json();
        if (!stale) setSuggestions(data.suggestions || []);
      } catch {}
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [query]);

  // Search function
  const handleSearch = async (searchQuery: string) => {
    const q = searchQuery.trim();
    typedRef.current = false;
    setSuggestions([]);
    if (!q) {
      setResults(POPULAR_KARAOKE_HITS);
      return;
    }

    setIsSearching(true);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}${normal ? '&normal=1' : ''}`);
      const data = await res.json();
      if (data.results && data.results.length > 0) {
        setResults(data.results);
      } else {
        // If query was direct ID or fallback
        setResults(POPULAR_KARAOKE_HITS);
      }
    } catch (e) {
      console.warn('Search failed', e);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSearch(query);
  };

  // Voice Search using browser Web Speech API (zero server cost, works on Vercel)
  const startVoiceSearch = async () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceStatus('เบราว์เซอร์นี้ไม่รองรับการค้นหาด้วยเสียง แนะนำใช้ Google Chrome หรือ Edge');
      setTimeout(() => setVoiceStatus(null), 4000);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'th-TH';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      mediaRecorderRef.current = recognition;

      setIsRecordingVoice(true);
      setVoiceStatus('กำลังฟัง... พูดชื่อเพลงหรือศิลปินได้เลย');

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuery(transcript);
          handleSearch(transcript);
          setVoiceStatus(`ค้นพบ: "${transcript}"`);
        } else {
          setVoiceStatus('ไม่ได้ยินชื่อเพลง ลองพูดใหม่อีกครั้ง');
        }
        setTimeout(() => setVoiceStatus(null), 3500);
        setIsRecordingVoice(false);
      };

      recognition.onerror = () => {
        setVoiceStatus('กรุณาอนุญาตใช้งานไมโครโฟนหรือลองพูดใหม่อีกครั้ง');
        setTimeout(() => setVoiceStatus(null), 3500);
        setIsRecordingVoice(false);
      };

      recognition.onend = () => {
        setIsRecordingVoice(false);
      };

      recognition.start();
    } catch (err) {
      console.warn('Speech recognition error', err);
      setVoiceStatus('ไม่สามารถเริ่มค้นหาด้วยเสียงได้');
      setTimeout(() => setVoiceStatus(null), 3000);
      setIsRecordingVoice(false);
    }
  };

  const stopVoiceSearch = () => {
    if (mediaRecorderRef.current && typeof mediaRecorderRef.current.stop === 'function') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    setIsRecordingVoice(false);
  };

  const handleQueueClick = (song: Song, priority = false) => {
    onAddToQueue(song, priority);
    setAddedSongId(song.id);
    setTimeout(() => setAddedSongId(null), 1500);
  };

  return (
    <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 sm:p-5 shadow-xl space-y-4">
      {/* Search Header */}
      <div>
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Search className="w-4 h-4 text-rose-500" />
          <span>ค้นหาเพลงหรือวางลิงก์ YouTube</span>
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          ค้นหาชื่อเพลง ศิลปิน หรือวางลิงก์คลิปจาก YouTube (เช่น https://youtu.be/...) ได้ทันที
        </p>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={normal} onChange={(e) => setNormal(e.target.checked)} />
        ค้นหาเพลง YouTube ปกติ (ไม่เติมคำว่าคาราโอเกะ)
      </label>
      {/* Search Input Form */}
      <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              typedRef.current = true;
              setQuery(val);
              if (val.includes('youtu.be') || val.includes('youtube.com/watch') || val.includes('youtube.com/shorts')) {
                handleSearch(val);
              }
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (pasted && (pasted.includes('youtu.be') || pasted.includes('youtube.com'))) {
                setQuery(pasted);
                handleSearch(pasted);
              }
            }}
            placeholder="พิมพ์ชื่อเพลง ศิลปิน หรือวางลิงก์ YouTube ที่นี่..."
            className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-950/80 border border-slate-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500 transition-all shadow-inner"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults(POPULAR_KARAOKE_HITS);
              }}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Voice Search Button */}
        <button
          type="button"
          onClick={isRecordingVoice ? stopVoiceSearch : startVoiceSearch}
          className={`p-3 rounded-xl border flex items-center justify-center transition-all ${
            isRecordingVoice
              ? 'bg-rose-600 border-rose-500 text-white animate-pulse shadow-lg shadow-rose-600/40'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-700'
          }`}
          title="ค้นหาด้วยเสียงพูด (Voice Search)"
        >
          {isRecordingVoice ? <Mic className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {/* Submit Search Button */}
        <button
          type="submit"
          disabled={isSearching}
          className="px-5 py-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white text-sm font-semibold shadow-md shadow-rose-500/20 flex items-center gap-1.5 transition-all disabled:opacity-50 shrink-0"
        >
          {isSearching ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline">ค้นหา</span>
            </>
          )}
        </button>
      </form>
      {suggestions.length > 0 && (
        <ul className="rounded-xl border border-slate-700 bg-slate-950 overflow-hidden">
          {suggestions.map((s) => (
            <li key={s}>
              <button type="button" className="w-full text-left px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
                onClick={() => { setQuery(s); handleSearch(s); }}>{s}</button>
            </li>
          ))}
        </ul>
      )}

      {/* Voice Status Alert */}
      {voiceStatus && (
        <div className="p-2.5 rounded-xl bg-indigo-950/80 border border-indigo-500/40 text-indigo-200 text-xs flex items-center gap-2 animate-fade-in">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0 animate-spin" />
          <span>{voiceStatus}</span>
        </div>
      )}

      {/* Genre Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
        {GENRE_PRESETS.map((preset, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              setQuery(preset.query);
              handleSearch(preset.query);
            }}
            className="px-3 py-1.5 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 whitespace-nowrap transition-colors shrink-0"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Results List */}
      <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
        {results.map((song) => {
          const isJustAdded = addedSongId === song.id;
          return (
            <div
              key={song.id}
              className="p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800/60 border border-slate-800/80 flex items-center justify-between gap-3 transition-all group"
            >
              {/* Thumbnail & Title */}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="relative w-14 h-10 sm:w-16 sm:h-11 rounded-lg overflow-hidden shrink-0 border border-slate-800">
                  <img
                    src={song.thumbnail}
                    alt={song.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  {song.durationFormatted && (
                    <span className="absolute bottom-0.5 right-0.5 bg-black/80 px-1 py-0.2 rounded text-[9px] text-slate-300 font-mono">
                      {song.durationFormatted}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-semibold text-white truncate">
                    {song.title}
                  </h4>
                  <p className="text-[11px] text-slate-400 truncate">
                    {song.artist || song.channelTitle}
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5 shrink-0">
                {/* Book / Add to Queue */}
                <button
                  onClick={() => handleQueueClick(song, false)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all ${
                    isJustAdded
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40'
                  }`}
                  title="จองคิวเพลง"
                >
                  {isJustAdded ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">จองแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>จองคิว</span>
                    </>
                  )}
                </button>

                {/* Priority Insert (Play Next) */}
                <button
                  onClick={() => handleQueueClick(song, true)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-600/30 text-amber-400 hover:text-amber-300 border border-slate-700 hover:border-amber-500/50 transition-colors"
                  title="แทรกคิวแรก (ร้องเพลงถัดไป)"
                >
                  <Zap className="w-3.5 h-3.5" />
                </button>

                {/* Play Now */}
                <button
                  onClick={() => { onPlayNow(song); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors"
                  title="ร้องทันที (ข้ามเพลงปัจจุบัน)"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                </button>

                {/* Add to Playlist Dropdown */}
                <div className="relative">
                  <button
                    onClick={() =>
                      setPlaylistDropdownSong(
                        playlistDropdownSong?.id === song.id ? null : song
                      )
                    }
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-pink-400 border border-slate-700 transition-colors"
                    title="บันทึกลงเพลย์ลิสต์ส่วนตัว"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  </button>

                  {playlistDropdownSong?.id === song.id && (
                    <div className="absolute right-0 top-full mt-1 w-48 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2 z-30 space-y-1">
                      <span className="text-[10px] text-slate-400 px-2 block font-semibold">
                        เลือกเพลย์ลิสต์:
                      </span>
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          onClick={() => {
                            onAddToPlaylist(pl.id, song);
                            setPlaylistDropdownSong(null);
                          }}
                          className="w-full text-left px-2 py-1.5 text-xs text-slate-200 hover:bg-slate-800 rounded-lg flex items-center gap-2 truncate"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: pl.color || '#ec4899' }}
                          />
                          <span className="truncate">{pl.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
