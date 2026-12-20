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
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await get(key(id), { access: 'private', useCache: false });
    const room = existing ? JSON.parse(await new Response(existing.stream).text()) : blank(id);
    const shouldWrite = mutate(room);
    // Skip Blob put() (Advanced Operation) when the action caused no state change
    if (shouldWrite === false) return room;
    try {
      await put(key(id), JSON.stringify(room), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
      return room;
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 75 * (2 ** attempt)));
    }
  }
  throw new Error('Could not update karaoke room');
}
