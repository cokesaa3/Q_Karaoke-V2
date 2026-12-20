import { get, put } from '@vercel/blob';

const key = (roomId) => `rooms/${String(roomId || 'KARA-8888').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)}.json`;
const blank = (roomId) => ({ roomId, currentSong: null, queue: [], history: [], isPlaying: false, currentTime: 0, volume: 85, isMuted: false, members: [] });

export async function readRoom(roomId) {
  const id = String(roomId || 'KARA-8888').toUpperCase();
  const blob = await get(key(id), { access: 'private', useCache: false });
  if (!blob) return blank(id);
  return JSON.parse(await new Response(blob.stream).text());
}

export async function updateRoom(roomId, mutate) {
  const id = String(roomId || 'KARA-8888').toUpperCase();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await get(key(id), { access: 'private', useCache: false });
    const room = existing ? JSON.parse(await new Response(existing.stream).text()) : blank(id);
    mutate(room);
    try {
      await put(key(id), JSON.stringify(room), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: !!existing, ...(existing ? { ifMatch: existing.blob.etag } : {}) });
      return room;
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
  throw new Error('Could not update karaoke room');
}

