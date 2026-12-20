import { updateRoom } from '../store.js';

function applyAction(room, action, payload = {}) {
  switch (action) {
    case 'QUEUE_ADD': {
      if (!payload.song?.id) return false;
      const item = {
        queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        song: payload.song,
        requestedBy: payload.requestedBy || { id: 'anon', name: 'Guest', avatar: '🎤' },
        addedAt: Date.now(),
        status: 'waiting',
      };
      payload.priority ? room.queue.unshift(item) : room.queue.push(item);
      if (!room.currentSong) {
        room.currentSong = room.queue.shift();
        room.currentSong.status = 'playing';
        room.isPlaying = true;
        room.currentTime = 0;
        room.currentLyrics = null;
      }
      return true;
    }
    case 'PLAY_NOW':
      if (!payload.song?.id) return false;
      if (room.currentSong) room.history.unshift({ ...room.currentSong, status: 'completed' });
      room.currentSong = {
        queueId: `now-${Date.now()}`,
        song: payload.song,
        requestedBy: payload.requestedBy || { id: 'guest', name: 'Guest', avatar: '🎤' },
        addedAt: Date.now(),
        status: 'playing',
      };
      room.currentLyrics = null;
      room.isPlaying = true;
      room.currentTime = 0;
      return true;
    case 'QUEUE_REMOVE': {
      const before = room.queue.length;
      room.queue = room.queue.filter((item) => item.queueId !== payload.queueId);
      return room.queue.length !== before;
    }
    case 'QUEUE_REORDER': {
      const { sourceIndex, destinationIndex } = payload;
      if (
        sourceIndex === destinationIndex ||
        sourceIndex < 0 ||
        sourceIndex >= room.queue.length ||
        destinationIndex < 0 ||
        destinationIndex >= room.queue.length
      ) {
        return false;
      }
      room.queue.splice(destinationIndex, 0, room.queue.splice(sourceIndex, 1)[0]);
      return true;
    }
    case 'NEXT_SONG':
      if (!room.currentSong && room.queue.length === 0) return false;
      if (room.currentSong) room.history.unshift({ ...room.currentSong, status: 'completed' });
      room.currentSong = room.queue.shift() || null;
      if (room.currentSong) room.currentSong.status = 'playing';
      room.isPlaying = !!room.currentSong;
      room.currentTime = 0;
      room.currentLyrics = null;
      return true;
    case 'REPLAY_SONG':
      if (!room.currentSong) return false;
      room.currentTime = 0;
      room.isPlaying = true;
      return true;
    case 'TOGGLE_PLAY':
      room.isPlaying = !room.isPlaying;
      return true;
    case 'PLAY':
      if (room.isPlaying) return false;
      room.isPlaying = true;
      return true;
    case 'PAUSE':
      if (!room.isPlaying) return false;
      room.isPlaying = false;
      return true;
    case 'PLAYER_SYNC': {
      let changed = false;
      if (typeof payload.isPlaying === 'boolean' && payload.isPlaying !== room.isPlaying) {
        room.isPlaying = payload.isPlaying;
        changed = true;
      }
      if (typeof payload.volume === 'number' && payload.volume !== room.volume) {
        room.volume = payload.volume;
        changed = true;
      }
      if (typeof payload.isMuted === 'boolean' && payload.isMuted !== room.isMuted) {
        room.isMuted = payload.isMuted;
        changed = true;
      }
      if (changed && typeof payload.currentTime === 'number') {
        room.currentTime = payload.currentTime;
      }
      return changed;
    }
    case 'UPDATE_LYRICS':
      room.currentLyrics = payload.lyrics ?? null;
      return true;
    case 'SEND_REACTION':
      room.reaction = {
        id: `react-${Date.now()}`,
        type: payload.type || 'applause',
        sender: payload.sender || 'เพื่อนร่วมตี้',
        timestamp: Date.now(),
      };
      return true;
    default:
      return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { action, payload = {} } = req.body || {};
  if (typeof action !== 'string') return res.status(400).json({ error: 'Invalid room action' });
  try {
    const room = await updateRoom(req.query.roomId, (current) => applyAction(current, action, payload));
    return res.status(200).json({ success: true, room });
  } catch (error) {
    console.error('Room action failed', error);
    return res.status(503).json({ error: 'Room storage unavailable' });
  }
}
