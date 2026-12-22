import { RoomState, QueueItem, Song } from './types';

/**
 * Cross-device room relay.
 *
 * Vercel Blob storage for this account is suspended (usage quota), so rooms are
 * synchronised through a free public pub/sub service (ntfy.sh) instead:
 *   - every queue / player change is published as one small message
 *   - a whole room state is published as numbered chunks when a device joins
 *   - devices listen with Server-Sent Events, so no polling and no quota cost
 * Nothing secret is sent: only song titles, queue order and playback flags.
 */

const BASE = 'https://ntfy.sh';
// App salt keeps room topics from being trivially guessable.
const SALT = 'qkaraoke-v2';

export const RELAY_ENABLED = true;

export function roomTopic(roomId: string): string {
  return `${SALT}-${String(roomId || 'KARA-8888')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
}

const PREFIX = 'qk1:';
const CHUNK_BYTES = 3200;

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

export type RelayMessage =
  | { k: 'a'; a: string; p: any; s: string; t: number }
  | { k: 's'; i: number; n: number; d: string; t: number }
  | { k: 'q'; s: string; t: number };

let blockedUntil = 0;

async function post(topic: string, payload: object): Promise<boolean> {
  if (Date.now() < blockedUntil) return false;
  try {
    const res = await fetch(`${BASE}/${topic}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: PREFIX + JSON.stringify(payload),
    });
    if (res.status === 429) {
      blockedUntil = Date.now() + 12000;
      return false;
    }
    return res.ok;
  } catch {
    return false;
  }
}

export function publishAction(topic: string, action: string, payload: any, src: string) {
  return post(topic, { k: 'a', a: action, p: payload, s: src, t: Date.now() });
}

export function requestSnapshot(topic: string, src: string) {
  return post(topic, { k: 'q', s: src, t: Date.now() });
}

/** Split a room state into <=3.2KB messages so Thai text never overflows the limit. */
export async function publishSnapshot(topic: string, room: RoomState, stamp = Date.now()) {
  const text = JSON.stringify({ k: 's', t: stamp, c: compactRoom(room) });
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const char of text) {
    const bytes = encoder.encode(char).length;
    if (currentBytes + bytes > CHUNK_BYTES) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += char;
    currentBytes += bytes;
  }
  if (current) chunks.push(current);
  const total = chunks.length;
  for (let i = 0; i < total; i++) {
    const body = { k: 's', i, n: total, d: chunks[i], t: stamp };
    const ok = await post(topic, body);
    if (!ok) return false;
  }
  return true;
}

function parseLine(raw: string): RelayMessage | null {
  if (!raw || !raw.startsWith(PREFIX)) return null;
  try {
    return JSON.parse(raw.slice(PREFIX.length)) as RelayMessage;
  } catch {
    return null;
  }
}

/**
 * Read the last minutes of the topic so a freshly opened device can rebuild the
 * room before the live stream connects.
 */
export async function fetchRecentSnapshot(topic: string): Promise<any | null> {
  try {
    const res = await fetch(`${BASE}/${topic}/json?poll=1&since=15m`);
    if (!res.ok) return null;
    const lines = (await res.text()).split('\n').filter(Boolean);
    const chunksByStamp = new Map<number, { n: number; parts: Map<number, string> }>();
    let latest: any = null;
    for (const line of lines) {
      let event: any;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      if (event.event !== 'message') continue;
      const msg = parseLine(event.message);
      if (!msg || msg.k !== 's') continue;
      const entry = chunksByStamp.get(msg.t) || { n: msg.n, parts: new Map<number, string>() };
      entry.n = msg.n;
      entry.parts.set(msg.i, msg.d);
      chunksByStamp.set(msg.t, entry);
    }
    for (const [stamp, entry] of Array.from(chunksByStamp.entries()).sort((a, b) => a[0] - b[0])) {
      if (entry.parts.size < entry.n) continue;
      let text = '';
      for (let i = 0; i < entry.n; i++) text += entry.parts.get(i) || '';
      try {
        latest = { stamp, state: JSON.parse(text).c };
      } catch {}
    }
    return latest;
  } catch {
    return null;
  }
}

export function subscribe(
  topic: string,
  handlers: {
    onAction: (msg: Extract<RelayMessage, { k: 'a' }>) => void;
    onSnapshotChunk: (msg: Extract<RelayMessage, { k: 's' }>) => void;
    onRequest: (msg: Extract<RelayMessage, { k: 'q' }>) => void;
    onStatus?: (connected: boolean) => void;
  }
): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  let source: EventSource | null = new EventSource(`${BASE}/${topic}/sse`);
  let retry: any = null;
  let lastId = ''; // resume after this message on reconnect: nothing lost, nothing repeated

  const attach = () => {
    if (!source) return;
    source.onopen = () => handlers.onStatus?.(true);
    source.onerror = () => {
      handlers.onStatus?.(false);
      source?.close();
      clearTimeout(retry);
      retry = setTimeout(() => {
        const since = lastId ? `?since=${lastId}` : '';
        source = new EventSource(`${BASE}/${topic}/sse${since}`);
        attach();
      }, 4000);
    };
    source.onmessage = (event) => {
      let outer: any;
      try {
        outer = JSON.parse(event.data);
      } catch {
        return;
      }
      if (outer.event !== 'message') return;
      if (outer.id) lastId = outer.id;
      const msg = parseLine(outer.message);
      if (!msg) return;
      if (msg.k === 'a') handlers.onAction(msg);
      else if (msg.k === 's') handlers.onSnapshotChunk(msg);
      else if (msg.k === 'q') handlers.onRequest(msg);
    };
  };

  attach();
  return () => {
    clearTimeout(retry);
    source?.close();
    source = null;
  };
}
