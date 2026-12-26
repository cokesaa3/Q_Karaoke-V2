import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Song } from '../types';
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Radio,
} from 'lucide-react';

interface YouTubePlayerProps {
  song: Song | null;
  isPlaying: boolean;
  onPlayStateChange: (playing: boolean) => void;
  onTimeUpdate: (currentTime: number) => void;
  onEnded: () => void;
  onSeek?: (seekTime: number) => void;
  tempo?: number; // 0.75 - 1.25
  vocalCutFilterActive?: boolean;
  playerId?: string;
  syncTime?: number;
  initialMuted?: boolean;
  hideControls?: boolean;
  volume?: number;
  isMuted?: boolean;
  onVolumeChange?: (volume: number, isMuted: boolean) => void;
  isMonitor?: boolean;
}

declare global {
  interface Window {
    onYouTubeIframeAPIReady?: () => void;
    YT?: any;
  }
}

export const YouTubePlayer: React.FC<YouTubePlayerProps> = ({
  song,
  isPlaying,
  onPlayStateChange,
  onTimeUpdate,
  onEnded,
  onSeek,
  tempo = 1,
  vocalCutFilterActive = false,
  playerId = 'yt-karaoke-player',
  syncTime,
  initialMuted = false,
  hideControls = false,
  volume: externalVolume,
  isMuted: externalIsMuted,
  onVolumeChange,
  isMonitor = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  // The YouTube player is created once, so its events must read the latest callbacks
  const playStateRef = useRef(onPlayStateChange);
  const endedRef = useRef(onEnded);
  playStateRef.current = onPlayStateChange;
  endedRef.current = onEnded;
  const playerRef = useRef<any>(null);
  const timerRef = useRef<any>(null);
  const currentTimeRef = useRef<number>(0);
  const lastSeekTimeRef = useRef<number>(0);
  const currentPlaybackRateRef = useRef<number>(tempo);
  const [isReady, setIsReady] = useState(false);
  const [volume, setVolume] = useState(() => (isMonitor ? 0 : typeof externalVolume === 'number' ? externalVolume : 85));
  const [isMuted, setIsMuted] = useState(() => (isMonitor ? true : typeof externalIsMuted === 'boolean' ? externalIsMuted : initialMuted));
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullView, setIsFullView] = useState(false);

  // Initialize YouTube IFrame API script
  useEffect(() => {
    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
    }

    const initPlayer = () => {
      if (!song?.id || !containerRef.current) return;

      // If player already exists and ready, switch video immediately starting at 0s and autoplay
      if (playerRef.current && isReady && typeof playerRef.current.loadVideoById === 'function') {
        try {
          currentTimeRef.current = 0;
          setCurrentTime(0);
          playerRef.current.loadVideoById({
            videoId: song.id,
            startSeconds: 0,
          });
          playerRef.current.playVideo();
          onPlayStateChange(true);
          return;
        } catch (e) {
          // fallback to re-init
        }
      }

      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {}
      }

      currentTimeRef.current = 0;
      setCurrentTime(0);

      playerRef.current = new window.YT.Player(playerId, {
        videoId: song.id,
        playerVars: {
          autoplay: 1,
          controls: 0, // Custom controls
          disablekb: 0,
          enablejsapi: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            setIsReady(true);
            if (isMonitor) {
              try {
                event.target.mute();
                event.target.setVolume(0);
              } catch (e) {}
            } else if (isMuted) {
              try {
                event.target.mute();
              } catch (e) {}
            } else {
              try {
                event.target.unMute();
                event.target.setVolume(volume);
              } catch (e) {}
            }
            event.target.setPlaybackRate(tempo);
            setDuration(event.target.getDuration() || 0);
            if (typeof syncTime === 'number' && syncTime > 0) {
              try {
                event.target.seekTo(syncTime, true);
                setCurrentTime(syncTime);
              } catch (e) {}
            }
            try {
              if (isPlaying) {
                event.target.playVideo();
                if (!isMonitor) onPlayStateChange(true);
              } else {
                event.target.pauseVideo();
                if (!isMonitor) onPlayStateChange(false);
              }
            } catch (e) {}
          },
          onStateChange: (event: any) => {
            if (isMonitor) {
              // Slave monitor screen is completely driven by the main screen
              return;
            }
            const state = event.data;
            if (state === window.YT.PlayerState.PLAYING) {
              playStateRef.current(true);
              setDuration(playerRef.current?.getDuration() || 0);
            } else if (state === window.YT.PlayerState.PAUSED) {
              playStateRef.current(false);
            } else if (state === window.YT.PlayerState.ENDED) {
              playStateRef.current(false);
              endedRef.current();
            }
          },
          onError: (e: any) => {
            console.warn('YouTube Player error code:', e.data);
            // Some videos block embed, user can still see info
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      window.onYouTubeIframeAPIReady = initPlayer;
    }

    return () => {
      // Keep player intact for smooth transitions
    };
  }, [song?.id]);

  // Browsers may block autoplay with sound: start muted then, and offer one tap for sound
  const [needsTap, setNeedsTap] = useState(false);
  useEffect(() => {
    setNeedsTap(false);
    if (isMonitor || !isReady || !isPlaying || !song?.id) return;
    const timer = setTimeout(() => {
      const state = playerRef.current?.getPlayerState?.();
      if (state === 1 || state === 3) return; // playing or buffering
      try {
        playerRef.current.mute();
        playerRef.current.playVideo();
        setNeedsTap(true);
      } catch {}
    }, 2000);
    return () => clearTimeout(timer);
  }, [song?.id, isReady, isPlaying]);

  // Handle Play/Pause sync with immediate frame alignment
  useEffect(() => {
    if (!playerRef.current || !isReady) return;
    try {
      if (isPlaying) {
        if (isMonitor && typeof syncTime === 'number' && syncTime >= 0) {
          const cur = playerRef.current.getCurrentTime() || 0;
          if (Math.abs(cur - syncTime) > 0.15) {
            playerRef.current.seekTo(syncTime, true);
          }
        }
        playerRef.current.playVideo();
      } else {
        playerRef.current.pauseVideo();
        if (isMonitor && typeof syncTime === 'number' && syncTime >= 0) {
          playerRef.current.seekTo(syncTime, true);
        }
      }
    } catch (e) {}
  }, [isPlaying, isReady, isMonitor, syncTime]);

  // High-precision playback position synchronization with drift correction
  useEffect(() => {
    if (!playerRef.current || !isReady || typeof syncTime !== 'number' || syncTime < 0) return;

    if (!isMonitor) {
      // Main screen: align only on large remote jump (e.g. mobile remote seek)
      try {
        const cur = playerRef.current.getCurrentTime() || 0;
        if (Math.abs(cur - syncTime) > 2.0) {
          playerRef.current.seekTo(syncTime, true);
          setCurrentTime(syncTime);
          currentTimeRef.current = syncTime;
        }
      } catch (e) {}
      return;
    }

    // High-precision frame locking for slave monitor screen
    try {
      const cur = playerRef.current.getCurrentTime() || 0;
      const drift = cur - syncTime; // positive: monitor ahead, negative: monitor behind
      const absDrift = Math.abs(drift);
      const now = Date.now();

      // If drift is noticeable (> 0.25s / 250ms), seek directly to align immediately
      if (absDrift > 0.25) {
        if (now - lastSeekTimeRef.current > 350) {
          lastSeekTimeRef.current = now;
          playerRef.current.seekTo(syncTime, true);
          setCurrentTime(syncTime);
          currentTimeRef.current = syncTime;
          if (currentPlaybackRateRef.current !== tempo) {
            currentPlaybackRateRef.current = tempo;
            playerRef.current.setPlaybackRate(tempo);
          }
        }
      } else if (absDrift > 0.08 && isPlaying) {
        // Micro-drift (80ms to 250ms): dynamically nudge playback rate slightly to glide into sync smoothly
        const nudgeRate = drift < 0 ? tempo * 1.08 : tempo * 0.92;
        if (Math.abs(currentPlaybackRateRef.current - nudgeRate) > 0.01) {
          currentPlaybackRateRef.current = nudgeRate;
          playerRef.current.setPlaybackRate(nudgeRate);
        }
      } else if (absDrift <= 0.05 && isPlaying) {
        // Locked within 50ms (tight frame sync): maintain exact host tempo
        if (currentPlaybackRateRef.current !== tempo) {
          currentPlaybackRateRef.current = tempo;
          playerRef.current.setPlaybackRate(tempo);
        }
      }
    } catch (e) {}
  }, [syncTime, isReady, isMonitor, isPlaying, tempo]);

  // Tempo rate sync
  useEffect(() => {
    if (!playerRef.current || !isReady) return;
    try {
      currentPlaybackRateRef.current = tempo;
      playerRef.current.setPlaybackRate(tempo);
    } catch (e) {}
  }, [tempo, isReady]);

  // Sync external volume from main screen (slave monitor is permanently muted)
  useEffect(() => {
    if (isMonitor) return;
    if (typeof externalVolume === 'number' && externalVolume !== volume) {
      setVolume(externalVolume);
      if (playerRef.current && isReady) {
        try {
          playerRef.current.setVolume(externalVolume);
        } catch (e) {}
      }
    }
  }, [externalVolume, isReady, isMonitor, volume]);

  // Sync external mute state from main screen (slave monitor is permanently muted)
  useEffect(() => {
    if (isMonitor) return;
    if (typeof externalIsMuted === 'boolean' && externalIsMuted !== isMuted) {
      setIsMuted(externalIsMuted);
      if (playerRef.current && isReady) {
        try {
          if (externalIsMuted) {
            playerRef.current.mute();
          } else {
            playerRef.current.unMute();
            playerRef.current.setVolume(typeof externalVolume === 'number' ? externalVolume : volume);
          }
        } catch (e) {}
      }
    }
  }, [externalIsMuted, externalVolume, isReady, isMonitor, isMuted, volume]);

  // High-frequency periodic time updates and monitor mute enforcement
  useEffect(() => {
    timerRef.current = setInterval(() => {
      if (playerRef.current && isReady) {
        try {
          // Permanently enforce muted state on separate monitor screen
          if (isMonitor) {
            if (!playerRef.current.isMuted() || (typeof playerRef.current.getVolume === 'function' && playerRef.current.getVolume() > 0)) {
              playerRef.current.mute();
              playerRef.current.setVolume(0);
            }
          }
          const time = playerRef.current.getCurrentTime() || 0;
          currentTimeRef.current = time;
          setCurrentTime(time);
          onTimeUpdate(time);
        } catch (e) {}
      }
    }, 100);

    return () => clearInterval(timerRef.current);
  }, [isReady, onTimeUpdate, isMonitor]);

  // Synchronize browser Fullscreen changes & ESC key
  useEffect(() => {
    const handleFsChange = () => {
      const isFs = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullView(isFs);
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('mozfullscreenchange', handleFsChange);
    document.addEventListener('MSFullscreenChange', handleFsChange);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullView) {
        handleToggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('mozfullscreenchange', handleFsChange);
      document.removeEventListener('MSFullscreenChange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullView]);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;

    const isCurrentlyFullscreen = !!(
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement
    );

    if (!isCurrentlyFullscreen && !isFullView) {
      setIsFullView(true);
      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if ((el as any).webkitRequestFullscreen) {
          await (el as any).webkitRequestFullscreen();
        } else if ((el as any).msRequestFullscreen) {
          await (el as any).msRequestFullscreen();
        }
      } catch (err) {
        // Fallback to CSS full-viewport overlay mode
      }
    } else {
      setIsFullView(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        }
      } catch (err) {}
    }
  };

  const handleTogglePlay = () => {
    if (!playerRef.current || !isReady) return;
    if (isPlaying) {
      playerRef.current.pauseVideo();
    } else {
      playerRef.current.playVideo();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    currentTimeRef.current = newTime;
    if (playerRef.current && isReady) {
      playerRef.current.seekTo(newTime, true);
    }
    if (onSeek) {
      onSeek(newTime);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isMonitor) return;
    const val = parseInt(e.target.value, 10);
    setVolume(val);
    let nextMuted = isMuted;
    if (val === 0) {
      nextMuted = true;
      setIsMuted(true);
    } else if (isMuted) {
      nextMuted = false;
      setIsMuted(false);
    }
    if (playerRef.current && isReady) {
      try {
        if (nextMuted) {
          playerRef.current.mute();
        } else {
          playerRef.current.unMute();
          playerRef.current.setVolume(val);
        }
      } catch (e) {}
    }
    if (onVolumeChange) {
      onVolumeChange(val, nextMuted);
    }
  };

  const handleToggleMute = () => {
    if (isMonitor || !playerRef.current || !isReady) return;
    const nextMute = !isMuted;
    setIsMuted(nextMute);
    try {
      if (nextMute) {
        playerRef.current.mute();
      } else {
        playerRef.current.unMute();
        playerRef.current.setVolume(volume || 80);
      }
    } catch (e) {}
    if (onVolumeChange) {
      onVolumeChange(volume, nextMute);
    }
  };

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl transition-all duration-300 ${
        isFullView ? 'fixed inset-0 z-[9999] w-screen h-screen rounded-none bg-black flex flex-col' : ''
      }`}
    >
      {/* Video Stage */}
      <div
        className={`relative w-full ${
          isFullView ? 'flex-1 h-full min-h-0' : 'aspect-video max-h-[480px]'
        } bg-black flex items-center justify-center overflow-hidden`}
      >
        <div id={playerId} className={`w-full h-full ${isMonitor ? 'pointer-events-none' : 'pointer-events-auto'}`} />

        {needsTap && (
          <button className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full bg-rose-600 text-white text-sm font-bold"
            onClick={() => { playerRef.current?.unMute(); playerRef.current?.setVolume(volume || 80); playerRef.current?.playVideo(); setNeedsTap(false); }}>
            🔊 แตะเพื่อเปิดเสียง
          </button>
        )}

        {/* Floating Exit Fullscreen Button */}
        {isFullView && (
          <button
            onClick={handleToggleFullscreen}
            className="absolute top-4 right-4 z-30 px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white border border-slate-700 shadow-xl backdrop-blur-md transition-all active:scale-95 flex items-center gap-1.5 text-xs font-bold"
          >
            <Minimize className="w-3.5 h-3.5 text-rose-400" />
            <span>ย่อหน้าจอ (ESC)</span>
          </button>
        )}

        {/* Real Vocal Cut Mode Active Badge */}
        {vocalCutFilterActive && (
          <div className="absolute top-4 left-4 pointer-events-none z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-950/90 border border-rose-500/60 text-rose-200 text-xs font-bold backdrop-blur-md shadow-lg shadow-rose-950/80 animate-pulse">
            <Radio className="w-3.5 h-3.5 text-rose-400" />
            <span>🎤 โหมดตัดเสียงร้อง: กำลังเล่นดนตรีคาราโอเกะ (Vocal Cut Active)</span>
          </div>
        )}
      </div>

      {/* Control Bar */}
      {!hideControls && (
        <div className="p-3 sm:p-4 bg-slate-900/95 border-t border-slate-800/80 flex flex-col gap-2">
          {/* Timeline Slider */}
          <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
            <span>{formatSeconds(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.5}
              value={currentTime}
              onChange={handleSeek}
              className="flex-1 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-rose-500 hover:h-2 transition-all"
            />
            <span>{formatSeconds(duration)}</span>
          </div>

          {/* Action Controls */}
          <div className="flex items-center justify-between gap-2 mt-1">
            {/* Song Info */}
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {song?.thumbnail && (
                <img
                  src={song.thumbnail}
                  alt={song.title}
                  className="w-10 h-10 rounded-lg object-cover border border-slate-700 hidden sm:block shrink-0"
                />
              )}
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-white truncate">
                  {song?.title || 'เลือกเพลงเพื่อเริ่มร้อง'}
                </h4>
                <p className="text-xs text-slate-400 truncate">
                  {song?.artist || 'YouTube Karaoke'}
                </p>
              </div>
            </div>

            {/* Player Buttons */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Replay */}
              <button
                onClick={() => {
                  if (playerRef.current) playerRef.current.seekTo(0, true);
                }}
                title="ร้องใหม่ตั้งแต่ต้น"
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {/* Play/Pause */}
              <button
                onClick={handleTogglePlay}
                className="p-2.5 sm:p-3 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-lg shadow-rose-500/30 hover:scale-105 active:scale-95 transition-all"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current translate-x-0.5" />
                )}
              </button>

              {/* Next / Skip */}
              <button
                onClick={() => {
                  onPlayStateChange(true);
                  onEnded();
                }}
                title="ข้ามเพลงแล้วเริ่มเล่นเพลงต่อไปทันที"
                className="p-2 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <SkipForward className="w-5 h-5" />
              </button>

              {/* Volume */}
              <div className="hidden md:flex items-center gap-2 ml-2 pl-2 border-l border-slate-800">
                <button
                  onClick={handleToggleMute}
                  className="p-1.5 text-slate-400 hover:text-white"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-16 sm:w-20 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-rose-500"
                />
              </div>

              {/* Fullscreen / Full Stage */}
              <button
                onClick={handleToggleFullscreen}
                title={isFullView ? 'ย่อหน้าจอ (ESC)' : 'ขยายเต็มหน้าจอ'}
                className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors ml-1"
              >
                {isFullView ? <Minimize className="w-4 h-4 text-rose-400" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
