import { updateRoom } from '../store.js';
function applyAction(room, action, payload = {}) {
  switch (action) {
    case 'QUEUE_ADD': {
      if (!payload.song?.id) return;
      const item = { queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, song: payload.song, requestedBy: payload.requestedBy || { id: 'anon', name: 'Guest', avatar: '🎤' }, addedAt: Date.now(), status: 'waiting' };
      payload.priority ? room.queue.unshift(item) : room.queue.push(item);
      if (!room.currentSong) { room.currentSong = room.queue.shift(); room.currentSong.status = 'playing'; room.isPlaying = true; room.currentTime = 0; }
      break;
    }
    case 'PLAY_NOW':
      if (!payload.song?.id) return;
      if (room.currentSong) room.history.unshift({ ...room.currentSong, status: 'completed' });
      room.currentSong = { queueId: `now-${Date.now()}`, song: payload.song, requestedBy: payload.requestedBy || { id: 'guest', name: 'Guest', avatar: '🎤' }, addedAt: Date.now(), status: 'playing' };
      room.currentLyrics = null; room.isPlaying = true; room.currentTime = 0; break;
    case 'QUEUE_REMOVE': room.queue = room.queue.filter(item => item.queueId !== payload.queueId); break;
    case 'QUEUE_REORDER': { const { sourceIndex, destinationIndex } = payload; if (sourceIndex >= 0 && sourceIndex < room.queue.length && destinationIndex >= 0 && destinationIndex < room.queue.length) room.queue.splice(destinationIndex, 0, room.queue.splice(sourceIndex, 1)[0]); break; }
    case 'NEXT_SONG': if (room.currentSong) room.history.unshift({ ...room.currentSong, status: 'completed' }); room.currentSong = room.queue.shift() || null; if (room.currentSong) room.currentSong.status = 'playing'; room.isPlaying = !!room.currentSong; room.currentTime = 0; room.currentLyrics = null; break;
    case 'TOGGLE_PLAY': room.isPlaying = !room.isPlaying; break;
    case 'PLAY': room.isPlaying = true; break;
    case 'PAUSE': room.isPlaying = false; break;
    case 'PLAYER_SYNC': if (typeof payload.isPlaying === 'boolean') room.isPlaying = payload.isPlaying; if (typeof payload.currentTime === 'number') room.currentTime = payload.currentTime; if (typeof payload.volume === 'number') room.volume = payload.volume; if (typeof payload.isMuted === 'boolean') room.isMuted = payload.isMuted; break;
    case 'UPDATE_LYRICS': room.currentLyrics = payload.lyrics ?? null; break;
    case 'SEND_REACTION': room.reaction = { id: `react-${Date.now()}`, type: payload.type || 'applause', sender: payload.sender || 'เพื่อนร่วมตี้', timestamp: Date.now() }; break;
  }
}
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { action, payload = {} } = req.body || {};
  if (typeof action !== 'string') return res.status(400).json({ error: 'Invalid room action' });
  try { const room = await updateRoom(req.query.roomId, current => applyAction(current, action, payload)); return res.status(200).json({ success: true, room }); }
  catch (error) { console.error('Room action failed', error); return res.status(503).json({ error: 'Room storage unavailable' }); }
}
