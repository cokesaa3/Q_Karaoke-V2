import { RoomState, QueueItem, Song } from './types';

/**
 * Cross-device room relay on Firebase Realtime Database (REST + streaming, no SDK).
 *   rooms/<room>/events : commands from any device; the main screen deletes them once applied
 *   rooms/<room>/state  : the room as the main screen sees it; remotes follow this
 */

const DB = 'https://q-karaoke-default-rtdb.asia-southeast1.firebasedatabase.app';

export function roomTopic(roomId: string): string {
  return String(roomId || 'KARA-8888').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function trimSong(song: Song | null | undefined): Song | null {
  if (!song || !song.id) return null;
  return {
    id: song.id,
    title: song.title || 'Unknown',
    artist: song.artist || '',
    thumbnail: `https://i.ytimg.com/vi/${song.id}/mqdefault.jpg`,
    youtubeUrl: `https://www.youtube.com/watch?v=${song.id}`,
    duration: song.duration,
    durationFormatted: song.durationFormatted,
    isKaraokeVersion: song.isKaraokeVersion,
  };
}

function trimItem(item: QueueItem | null | undefined): QueueItem | null {
  if (!item || !item.song) return null;
  return {
    queueId: item.queueId,
    song: trimSong(item.song)!,
    requestedBy: item.requestedBy || { id: 'guest', name: 'Guest', avatar: '🎤' },
    addedAt: item.addedAt,
    status: item.status,
  };
}

/** Compact state for transport: lyrics stay on each device (they are large). */
export function compactRoom(room: RoomState) {
  return {
    roomId: room.roomId,
    currentSong: trimItem(room.currentSong),
    queue: (room.queue || []).map(trimItem).filter(Boolean).slice(0, 60),
    history: (room.history || []).map(trimItem).filter(Boolean).slice(0, 30),
    isPlaying: !!room.isPlaying,
    currentTime: Math.max(0, Math.round(Number(room.currentTime) || 0)),
    volume: room.volume,
    isMuted: room.isMuted,
    members: room.members || [],
    keyShift: room.keyShift || 0,
    vocalCut: !!room.vocalCut,
  };
}

export function expandRoom(compact: any, fallback: RoomState): RoomState {
  const fix = (item: any): QueueItem | null => {
    if (!item || !item.song) return null;
    return {
      ...item,
      song: trimSong(item.song)!,
      requestedBy: item.requestedBy || { id: 'guest', name: 'Guest', avatar: '🎤' },
    } as QueueItem;
  };
  return {
    ...fallback,
    keyShift: compact.keyShift || 0,
    vocalCut: !!compact.vocalCut,
    roomId: compact.roomId || fallback.roomId,
    currentSong: fix(compact.currentSong),
    queue: (compact.queue || []).map(fix).filter(Boolean) as QueueItem[],
    history: (compact.history || []).map(fix).filter(Boolean) as QueueItem[],
    isPlaying: !!compact.isPlaying,
    currentTime: Number(compact.currentTime) || 0,
    volume: typeof compact.volume === 'number' ? compact.volume : fallback.volume,
    isMuted: typeof compact.isMuted === 'boolean' ? compact.isMuted : fallback.isMuted,
    members: Array.isArray(compact.members) ? compact.members : fallback.members,
  };
}

export type RelayAction = { a: string; p: any; s: string; t: number };

const roomUrl = (topic: string, path: string) => `${DB}/rooms/${topic}/${path}.json`;

async function send(url: string, method: string, body?: object): Promise<boolean> {
  try {
    const res = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined });
    return res.ok;
  } catch {
    return false;
  }
}

export function publishAction(topic: string, action: string, payload: any, src: string) {
  const msg: RelayAction = { a: action, p: payload, s: src, t: Date.now() };
  // Stored as text so Firebase doesn't drop null or empty values
  return send(roomUrl(topic, 'events'), 'POST', { m: JSON.stringify(msg) });
}

export function publishState(topic: string, room: RoomState) {
  return send(roomUrl(topic, 'state'), 'PUT', { d: JSON.stringify(compactRoom(room)) });
}

export function subscribe(
  topic: string,
  isHost: boolean,
  handlers: {
    onAction: (msg: RelayAction) => void;
    onState: (compact: any) => void;
    onStatus?: (connected: boolean) => void;
  }
): () => void {
  if (typeof EventSource === 'undefined') return () => {};

  // EventSource reconnects by itself; Firebase then resends what is currently stored
  const listen = (url: string, onData: (path: string, data: any) => void) => {
    const source = new EventSource(url);
    const handle = (event: Event) => {
      try {
        const { path, data } = JSON.parse((event as MessageEvent).data);
        onData(path, data);
      } catch {}
    };
    source.addEventListener('put', handle);
    source.addEventListener('patch', handle);
    source.onopen = () => handlers.onStatus?.(true);
    source.onerror = () => handlers.onStatus?.(false);
    return source;
  };

  const seen = new Set<string>();
  let first = true;

  const handleEvent = (key: string, value: any, old: boolean) => {
    if (!value?.m || seen.has(key)) return;
    seen.add(key);
    try {
      const msg = JSON.parse(value.m) as RelayAction;
      // Remotes get old history from `state`. The main screen still applies recent waiting commands.
      if (!old || (isHost && Math.abs(Date.now() - msg.t) < 5 * 60 * 1000)) handlers.onAction(msg);
    } catch {}
    if (isHost) send(roomUrl(topic, `events/${key}`), 'DELETE');
  };

  const sources = [
    listen(`${roomUrl(topic, 'events')}?orderBy=%22%24key%22&limitToLast=50`, (path, data) => {
      if (path === '/') {
        Object.keys(data || {})
          .sort()
          .forEach((key) => handleEvent(key, data[key], first));
        first = false;
      } else {
        handleEvent(path.slice(1), data, false);
      }
    }),
  ];

  if (!isHost) {
    sources.push(
      listen(roomUrl(topic, 'state'), (_path, data) => {
        if (!data?.d) return;
        try {
          handlers.onState(JSON.parse(data.d));
        } catch {}
      })
    );
  }

  return () => sources.forEach((source) => source.close());
}
