import { useState, useEffect, useRef, useCallback } from 'react';
import { RoomState, Song, UserProfile, Playlist, QueueItem, LyricsData } from '../types';
import { POPULAR_KARAOKE_HITS } from './defaultCatalog';
import { audioEngine } from './audioEngine';
import {
  roomTopic,
  publishAction,
  publishSnapshot,
  requestSnapshot,
  fetchRecentSnapshot,
  expandRoom,
  subscribe,
} from './roomRelay';

const DEFAULT_USER: UserProfile = {
  id: 'user-' + Math.random().toString(36).substring(2, 7),
  name: 'นักร้องเสียงใส 🎤',
  avatar: '🎤',
  favorites: [POPULAR_KARAOKE_HITS[0]],
  playlists: [
    {
      id: 'pl-favorites',
      name: 'เพลงโปรดของฉัน ❤️',
      description: 'เพลงที่ร้องบ่อยและชอบมากที่สุด',
      songs: [POPULAR_KARAOKE_HITS[0], POPULAR_KARAOKE_HITS[2]],
      createdAt: Date.now(),
      color: '#ec4899',
    },
    {
      id: 'pl-party',
      name: 'ปาร์ตี้สุดมันส์ 🎸🔥',
      description: 'เพลงเร็ว ดนตรีร็อค ปลุกพลังทั้งตี้',
      songs: [POPULAR_KARAOKE_HITS[1], POPULAR_KARAOKE_HITS[3]],
      createdAt: Date.now(),
      color: '#f59e0b',
    },
  ],
};

function loadSavedRoom(roomId: string): RoomState {
  const blank: RoomState = {
    roomId,
    currentSong: null,
    queue: [],
    history: [],
    isPlaying: false,
    currentTime: 0,
    volume: 85,
    isMuted: false,
    members: [],
  };
  try {
    const raw = localStorage.getItem(`karaoke_room_${roomId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...blank, ...parsed, roomId };
      }
    }
  } catch {}
  return blank;
}

function saveRoomLocal(room: RoomState) {
  try {
    localStorage.setItem(`karaoke_room_${room.roomId}`, JSON.stringify(room));
  } catch {}
}

// Only the main screen owns the room state. Remotes and monitors just follow it.
function detectHost(): boolean {
  const q = new URLSearchParams(window.location.search);
  const flag = (k: string) => q.get(k) === '1' || q.get(k) === 'true';
  return !flag('remote') && !flag('monitor') && window.innerWidth >= 768;
}

// A random room per main screen, so strangers using the app don't share one room.
function ownRoomId(): string {
  let id = localStorage.getItem('karaoke_own_room');
  if (!id) {
    id = 'KARA-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem('karaoke_own_room', id);
  }
  return id;
}

function applyRoomActionLocal(prev: RoomState, action: string, payload: any = {}): RoomState {
  const room: RoomState = {
    ...prev,
    queue: [...(prev.queue || [])],
    history: [...(prev.history || [])],
  };
  switch (action) {
    case 'QUEUE_ADD': {
      if (!payload.song?.id) return prev;
      if (
        payload.queueId &&
        [room.currentSong, ...room.queue, ...room.history].some((i) => i?.queueId === payload.queueId)
      ) {
        return prev;
      }
      const item: QueueItem = {
        queueId: payload.queueId || `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        song: payload.song,
        requestedBy: payload.requestedBy || { id: 'anon', name: 'Guest', avatar: '🎤' },
        addedAt: payload.addedAt || Date.now(),
        status: 'waiting',
      };
      if (payload.priority) {
        room.queue.unshift(item);
      } else {
        room.queue.push(item);
      }
      if (!room.currentSong) {
        const next = room.queue.shift()!;
        room.currentSong = { ...next, status: 'playing' };
        room.isPlaying = true;
        room.currentTime = 0;
        room.currentLyrics = null;
      }
      return room;
    }
    case 'PLAY_NOW': {
      if (!payload.song?.id) return prev;
      if (payload.queueId && room.currentSong?.queueId === payload.queueId) return prev;
      if (room.currentSong) {
        room.history.unshift({ ...room.currentSong, status: 'completed' });
      }
      room.currentSong = {
        queueId: payload.queueId || `now-${Date.now()}`,
        song: payload.song,
        requestedBy: payload.requestedBy || { id: 'guest', name: 'Guest', avatar: '🎤' },
        addedAt: payload.addedAt || Date.now(),
        status: 'playing',
      };
      room.currentLyrics = null;
      room.isPlaying = true;
      room.currentTime = 0;
      return room;
    }
    case 'QUEUE_REMOVE':
      room.queue = room.queue.filter((item) => item.queueId !== payload.queueId);
      return room;
    case 'QUEUE_REORDER': {
      const { sourceIndex, destinationIndex } = payload;
      if (
        sourceIndex === destinationIndex ||
        sourceIndex < 0 ||
        sourceIndex >= room.queue.length ||
        destinationIndex < 0 ||
        destinationIndex >= room.queue.length
      ) {
        return prev;
      }
      const [moved] = room.queue.splice(sourceIndex, 1);
      room.queue.splice(destinationIndex, 0, moved);
      return room;
    }
    case 'NEXT_SONG': {
      // Ignore a repeated or outdated "skip" for a song that is no longer playing
      if (payload.fromQueueId && room.currentSong?.queueId !== payload.fromQueueId) return prev;
      if (room.currentSong) {
        room.history.unshift({ ...room.currentSong, status: 'completed' });
      }
      const next = room.queue.shift() || null;
      room.currentSong = next ? { ...next, status: 'playing' } : null;
      room.isPlaying = !!room.currentSong;
      room.currentTime = 0;
      room.currentLyrics = null;
      return room;
    }
    case 'REPLAY_SONG':
      if (!room.currentSong) return prev;
      room.currentTime = 0;
      room.isPlaying = true;
      return room;
    case 'TOGGLE_PLAY':
      room.isPlaying = !room.isPlaying;
      return room;
    case 'PLAY':
      room.isPlaying = true;
      return room;
    case 'PAUSE':
      room.isPlaying = false;
      return room;
    case 'PLAYER_SYNC':
      if (typeof payload.isPlaying === 'boolean') room.isPlaying = payload.isPlaying;
      if (typeof payload.currentTime === 'number') room.currentTime = payload.currentTime;
      if (typeof payload.volume === 'number') room.volume = payload.volume;
      if (typeof payload.isMuted === 'boolean') room.isMuted = payload.isMuted;
      return room;
    case 'UPDATE_LYRICS':
      room.currentLyrics = payload.lyrics ?? null;
      return room;
    case 'SEND_REACTION':
      room.reaction = {
        id: `react-${Date.now()}`,
        type: payload.type || 'applause',
        sender: payload.sender || 'เพื่อนร่วมตี้',
        timestamp: Date.now(),
      };
      return room;
    default:
      return prev;
  }
}

export function useRoomSync() {
  const [roomId, setRoomId] = useState<string>(() => {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('room')?.toUpperCase() || ownRoomId();
  });

  const [user, setUser] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('karaoke_user_profile');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return DEFAULT_USER;
  });

  const [roomState, setRoomState] = useState<RoomState>(() => loadSavedRoom(roomId));

  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<any>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const lastWsSyncRef = useRef<number>(0);
  const lastSyncedPlayerRef = useRef<{ isPlaying?: boolean; volume?: number; isMuted?: boolean }>({});
  // Circuit breaker for the legacy Vercel Blob API (kept as a harmless fallback)
  const remoteBlockedUntilRef = useRef<number>(Number.MAX_SAFE_INTEGER);
  const deviceIdRef = useRef<string>('dev-' + Math.random().toString(36).slice(2, 10));
  const roomRef = useRef<RoomState>(roomState);
  roomRef.current = roomState;
  const lastSnapshotSentRef = useRef<number>(0);
  const isHostRef = useRef<boolean>(detectHost());
  const [relayError, setRelayError] = useState(false);

  // BroadcastChannel for instant 0ms sync between tabs/windows on the same browser (e.g. Main Screen & Popout Monitor)
  useEffect(() => {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channelName = `karaoke_sync_${roomId}`;
      const bc = new BroadcastChannel(channelName);
      bcRef.current = bc;

      bc.onmessage = (event) => {
        const data = event.data;
        if (!data) return;
        if (data.type === 'PLAYER_SYNC') {
          const now = Date.now();
          const latency = data.timestamp ? Math.max(0, (now - data.timestamp) / 1000) : 0;
          const adjustedTime = typeof data.currentTime === 'number'
            ? data.currentTime + (data.isPlaying ? latency : 0)
            : undefined;

          setRoomState((prev) => ({
            ...prev,
            isPlaying: typeof data.isPlaying === 'boolean' ? data.isPlaying : prev.isPlaying,
            currentTime: typeof adjustedTime === 'number' ? adjustedTime : prev.currentTime,
            volume: typeof data.volume === 'number' ? data.volume : prev.volume,
            isMuted: typeof data.isMuted === 'boolean' ? data.isMuted : prev.isMuted,
          }));
        } else if (data.type === 'ROOM_ACTION_NOTIFY') {
          if (data.room) {
            setRoomState(data.room);
          }
        } else if (data.type === 'LYRICS_UPDATE') {
          setRoomState((prev) => ({ ...prev, currentLyrics: data.lyrics ?? null }));
        }
      };

      return () => {
        bc.close();
        bcRef.current = null;
      };
    }
  }, [roomId]);

  // Save user profile locally
  useEffect(() => {
    localStorage.setItem('karaoke_user_profile', JSON.stringify(user));
  }, [user]);

  // Connect to WebSocket & Room
  const connectSocket = useCallback(() => {
    if (import.meta.env.PROD) {
      setIsConnected(false);
      return;
    }
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.close();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        // Send join room message
        const joinMsg = {
          type: 'JOIN_ROOM',
          roomId,
          member: {
            id: user.id,
            name: user.name,
            avatar: user.avatar,
            isHost: window.innerWidth >= 768,
            deviceType: window.innerWidth < 768 ? 'mobile' : 'desktop',
          },
        };
        ws.send(JSON.stringify(joinMsg));
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'ROOM_UPDATE' && data.room) {
            setRoomState(data.room);

            // Handle party reactions audio
            if (data.room.reaction?.id) {
              const rx = data.room.reaction;
              if (Date.now() - rx.timestamp < 3000) {
                audioEngine.playSfx(rx.type);
              }
            }
          }
        } catch (e) {
          console.error('Error parsing room update', e);
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        // Attempt reconnect after 3 seconds
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = setTimeout(connectSocket, 3000);
      };

      ws.onerror = () => {
        setIsConnected(false);
      };
    } catch (e) {
      console.warn('WebSocket connection failed, falling back to HTTP sync', e);
    }
  }, [roomId, user.id, user.name, user.avatar]);

  // Broadcast member info change when user changes their name/avatar
  useEffect(() => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          roomId,
          member: {
            id: user.id,
            name: user.name,
            avatar: user.avatar,
            isHost: window.innerWidth >= 768,
            deviceType: window.innerWidth < 768 ? 'mobile' : 'desktop',
          },
        })
      );
    }
  }, [user.name, user.avatar, roomId, user.id]);

  // Cross-device room relay (ntfy.sh pub/sub, no Vercel storage involved)
  useEffect(() => {
    let isMounted = true;
    let unsubscribe: () => void = () => {};

    // Load local room snapshot immediately when switching rooms
    setRoomState(loadSavedRoom(roomId));

    const topic = roomTopic(roomId);

    const applyIncomingAction = (msg: { a: string; p: any; s: string; t: number }) => {
      if (!msg.s || msg.s === deviceIdRef.current) return;
      if (msg.a === 'SEND_REACTION' && msg.p && Date.now() - msg.t < 5000) {
        audioEngine.playSfx(msg.p.type || 'applause');
      }
      setRoomState((prev) => {
        const next = applyRoomActionLocal(prev, msg.a, msg.p || {});
        if (next === prev) return prev;
        saveRoomLocal(next);
        // The main screen already knows this state: don't echo it back to the relay
        if (msg.a === 'PLAY' || msg.a === 'PAUSE') {
          lastSyncedPlayerRef.current.isPlaying = next.isPlaying;
        }
        if (isHostRef.current && bcRef.current && msg.a !== 'PLAYER_SYNC') {
          try {
            bcRef.current.postMessage({ type: 'ROOM_ACTION_NOTIFY', room: next });
          } catch (e) {}
        }
        return next;
      });
    };

    const pendingSnapshots = new Map<number, { n: number; parts: Map<number, string> }>();
    const applySnapshotChunk = (msg: { i: number; n: number; d: string; t: number }) => {
      if (isHostRef.current) return; // nobody may overwrite the main screen
      if (!msg || typeof msg.t !== 'number' || typeof msg.n !== 'number') return;
      const entry = pendingSnapshots.get(msg.t) || { n: msg.n, parts: new Map<number, string>() };
      entry.parts.set(msg.i, msg.d);
      pendingSnapshots.set(msg.t, entry);
      if (pendingSnapshots.size > 16) {
        const oldest = Array.from(pendingSnapshots.keys()).sort((a, b) => a - b)[0];
        if (oldest !== msg.t) pendingSnapshots.delete(oldest);
      }
      if (entry.parts.size < entry.n) return;
      let text = '';
      for (let i = 0; i < entry.n; i++) text += entry.parts.get(i) || '';
      pendingSnapshots.delete(msg.t);
      try {
        const parsed = JSON.parse(text);
        const expanded = expandRoom(parsed.c, roomRef.current);
        expanded.currentLyrics = roomRef.current.currentLyrics;
        setRoomState(expanded);
        saveRoomLocal(expanded);
      } catch (e) {}
    };

    const sendSnapshot = async () => {
      if (!isHostRef.current) return;
      const now = Date.now();
      if (now - lastSnapshotSentRef.current < 3000) return;
      lastSnapshotSentRef.current = now;
      setRelayError(!(await publishSnapshot(topic, roomRef.current)));
    };

    let lastRequest = 0;
    const askForState = () => {
      if (isHostRef.current || Date.now() - lastRequest < 10000) return;
      lastRequest = Date.now();
      requestSnapshot(topic, deviceIdRef.current);
    };

    (async () => {
      // Rebuild the room from a snapshot published in the last 15 minutes (if any)
      const recent = await fetchRecentSnapshot(topic);
      if (isMounted && !isHostRef.current && recent?.state) {
        const expanded = expandRoom(recent.state, roomRef.current);
        expanded.currentLyrics = roomRef.current.currentLyrics;
        setRoomState(expanded);
        saveRoomLocal(expanded);
      }
      if (!isMounted) return;
      unsubscribe = subscribe(topic, {
        onAction: applyIncomingAction,
        onSnapshotChunk: applySnapshotChunk,
        onRequest: (msg) => {
          if (msg.s !== deviceIdRef.current) sendSnapshot();
        },
        onStatus: (ok) => {
          setIsConnected(ok);
          if (ok) askForState();
        },
      });
    })();

    const handleVisibilityChange = () => {
      if (!document.hidden) askForState();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [roomId]);

  useEffect(() => {
    connectSocket();
    return () => {
      clearTimeout(reconnectTimeoutRef.current);
      if (socketRef.current) {
        socketRef.current.close();
      }
    };
  }, [connectSocket]);

  // Send action to server with instant optimistic local update + localStorage/BroadcastChannel persistence
  const sendAction = useCallback(
    async (action: string, payload: any) => {
      // 1. Always apply immediately in local state + localStorage + BroadcastChannel (0ms latency)
      setRoomState((prev) => {
        const next = applyRoomActionLocal(prev, action, payload);
        saveRoomLocal(next);
        if (bcRef.current && action !== 'PLAYER_SYNC') {
          try {
            bcRef.current.postMessage({ type: 'ROOM_ACTION_NOTIFY', room: next });
          } catch (e) {}
        }
        return next;
      });

      // 2. Sync to WebSocket (dev) or HTTP API (prod) if remote storage isn't in backoff
      if (!import.meta.env.PROD && socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: 'ACTION',
            roomId,
            action,
            payload,
          })
        );
        return;
      }

      if (Date.now() < remoteBlockedUntilRef.current) {
        // 2. Publish the action to the free cross-device relay (phones, TV browsers, etc.)
        const ok = await publishAction(roomTopic(roomId), action, payload, deviceIdRef.current);
        setRelayError(!ok);
        return;
      }

      try {
        const res = await fetch(`/api/room/${roomId}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, payload }),
        });
        if (res.ok) {
          remoteBlockedUntilRef.current = 0;
          const data = await res.json();
          if (data.room) {
            setRoomState(data.room);
            saveRoomLocal(data.room);
          }
        } else if (res.status === 503 || res.status === 403) {
          // Remote Blob storage unavailable (e.g. quota exceeded) -> keep local state and back off
          remoteBlockedUntilRef.current = Date.now() + 5 * 60 * 1000;
        }
      } catch (e) {
        console.warn('Remote sync unavailable, running in local room mode', e);
      }
    },
    [roomId]
  );

  // High-level Actions
  const addToQueue = useCallback(
    (song: Song, priority = false) => {
      sendAction('QUEUE_ADD', {
        song,
        priority,
        queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        addedAt: Date.now(),
        requestedBy: {
          id: user.id,
          name: user.name,
          avatar: user.avatar,
        },
      });
    },
    [sendAction, user]
  );

  const removeFromQueue = useCallback(
    (queueId: string) => {
      sendAction('QUEUE_REMOVE', { queueId });
    },
    [sendAction]
  );

  const reorderQueue = useCallback(
    (sourceIndex: number, destinationIndex: number) => {
      sendAction('QUEUE_REORDER', { sourceIndex, destinationIndex });
    },
    [sendAction]
  );

  const playNow = useCallback(
    (song: Song) => {
      sendAction('PLAY_NOW', {
        song,
        queueId: `now-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        addedAt: Date.now(),
        requestedBy: {
          id: user.id,
          name: user.name,
          avatar: user.avatar,
        },
      });
    },
    [sendAction, user]
  );

  const nextSong = useCallback(() => {
    sendAction('NEXT_SONG', { fromQueueId: roomRef.current.currentSong?.queueId });
  }, [sendAction]);

  const replaySong = useCallback(() => {
    sendAction('REPLAY_SONG', {});
  }, [sendAction]);

  const togglePlay = useCallback(() => {
    // Send the wanted result, so devices that are out of step can't flip it the wrong way
    sendAction(roomRef.current.isPlaying ? 'PAUSE' : 'PLAY', {});
  }, [sendAction]);

  const setPlayState = useCallback(
    (isPlaying: boolean) => {
      sendAction(isPlaying ? 'PLAY' : 'PAUSE', {});
    },
    [sendAction]
  );

  const syncPlayerState = useCallback(
    (isPlaying: boolean, currentTime: number, volume?: number, isMuted?: boolean) => {
      const now = Date.now();
      // Send high-frequency immediate sync to BroadcastChannel (0ms latency between tabs/windows)
      if (bcRef.current) {
        try {
          bcRef.current.postMessage({
            type: 'PLAYER_SYNC',
            isPlaying,
            currentTime,
            volume,
            isMuted,
            timestamp: now,
          });
        } catch (e) {}
      }
      // In PROD, avoid periodic Blob put() (Advanced Operations): only write when play/volume/mute actually changes
      if (import.meta.env.PROD) {
        const prev = lastSyncedPlayerRef.current;
        const stateChanged =
          prev.isPlaying !== isPlaying ||
          (typeof volume === 'number' && prev.volume !== volume) ||
          (typeof isMuted === 'boolean' && prev.isMuted !== isMuted);
        if (stateChanged && now - lastWsSyncRef.current > 800) {
          lastWsSyncRef.current = now;
          lastSyncedPlayerRef.current = { isPlaying, volume, isMuted };
          sendAction('PLAYER_SYNC', { isPlaying, currentTime, volume, isMuted, timestamp: now });
        }
      } else if (now - lastWsSyncRef.current > 500) {
        lastWsSyncRef.current = now;
        sendAction('PLAYER_SYNC', { isPlaying, currentTime, volume, isMuted, timestamp: now });
      }
    },
    [sendAction]
  );

  const sendReaction = useCallback(
    (type: 'applause' | 'cheer' | 'horn' | 'heart') => {
      audioEngine.playSfx(type);
      sendAction('SEND_REACTION', {
        type,
        sender: user.name,
      });
    },
    [sendAction, user.name]
  );

  const updateLyrics = useCallback(
    (lyrics: LyricsData | null, persistToRoom = false) => {
      setRoomState((prev) => ({ ...prev, currentLyrics: lyrics }));
      if (bcRef.current) {
        try {
          bcRef.current.postMessage({ type: 'LYRICS_UPDATE', lyrics });
        } catch (e) {}
      }
      // Conserve Vercel Blob put() quota: only persist manual lyrics overrides in PROD
      if (!import.meta.env.PROD || persistToRoom) {
        sendAction('UPDATE_LYRICS', { lyrics });
      }
    },
    [sendAction]
  );

  // User Playlist & Favorite Management
  const toggleFavorite = useCallback((song: Song) => {
    setUser((prev) => {
      const exists = prev.favorites.some((s) => s.id === song.id);
      const newFavs = exists
        ? prev.favorites.filter((s) => s.id !== song.id)
        : [song, ...prev.favorites];
      return { ...prev, favorites: newFavs };
    });
  }, []);

  const createPlaylist = useCallback((name: string, description = '') => {
    const colors = ['#ec4899', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#06b6d4'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];
    const newPlaylist: Playlist = {
      id: 'pl-' + Date.now(),
      name: name.trim() || 'เพลย์ลิสต์ใหม่',
      description,
      songs: [],
      createdAt: Date.now(),
      color: randomColor,
    };
    setUser((prev) => ({
      ...prev,
      playlists: [newPlaylist, ...prev.playlists],
    }));
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setUser((prev) => ({
      ...prev,
      playlists: prev.playlists.filter((p) => p.id !== playlistId),
    }));
  }, []);

  const addSongToPlaylist = useCallback((playlistId: string, song: Song) => {
    setUser((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) => {
        if (pl.id === playlistId) {
          const exists = pl.songs.some((s) => s.id === song.id);
          return exists ? pl : { ...pl, songs: [...pl.songs, song] };
        }
        return pl;
      }),
    }));
  }, []);

  const removeSongFromPlaylist = useCallback((playlistId: string, songId: string) => {
    setUser((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) =>
        pl.id === playlistId
          ? { ...pl, songs: pl.songs.filter((s) => s.id !== songId) }
          : pl
      ),
    }));
  }, []);

  const changeRoom = useCallback((newId: string) => {
    const cleanId = newId.trim().toUpperCase();
    if (cleanId) {
      setRoomId(cleanId);
      const url = new URL(window.location.href);
      url.searchParams.set('room', cleanId);
      window.history.pushState({}, '', url.toString());
    }
  }, []);

  return {
    roomId,
    user,
    setUser,
    roomState,
    isConnected,
    relayError,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    playNow,
    nextSong,
    replaySong,
    togglePlay,
    setPlayState,
    syncPlayerState,
    sendReaction,
    updateLyrics,
    toggleFavorite,
    createPlaylist,
    deletePlaylist,
    addSongToPlaylist,
    removeSongFromPlaylist,
    changeRoom,
  };
}
