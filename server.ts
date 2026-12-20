import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const server = http.createServer(app);
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

// Lazy init Gemini client
let geminiClient: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI {
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

// In-Memory Caches to avoid duplicate API calls and reduce latency
const lyricsCache = new Map<string, any>();
const songAnalysisCache = new Map<string, any>();

// Helper delay
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Circuit-breaker / Cooldown for Gemini quota limits (HTTP 429 RESOURCE_EXHAUSTED)
let geminiQuotaBlockedUntil = 0;

function isGeminiQuotaBlocked(): boolean {
  return Date.now() < geminiQuotaBlockedUntil;
}

function recordGeminiQuotaExhausted() {
  geminiQuotaBlockedUntil = Date.now() + 15000; // 15s cooldown to let rate limit reset
}

// Helper to determine if an error is transient / temporary high demand or quota limit
function isTransientGeminiError(error: any): boolean {
  if (!error) return false;
  const msg = typeof error === 'string' ? error : (error.message || JSON.stringify(error));
  const is429 = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
  if (is429) {
    recordGeminiQuotaExhausted();
  }
  return (
    is429 ||
    msg.includes('503') ||
    msg.includes('high demand') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('overloaded') ||
    msg.includes('try again later') ||
    msg.includes('FetchError')
  );
}

// Resilient Gemini text generation with retry and model fallback
async function generateContentResilient(params: {
  primaryModel?: string;
  fallbackModel?: string;
  prompt: string;
  config?: any;
  maxRetries?: number;
}): Promise<string | null> {
  const primaryModel = params.primaryModel || 'gemini-3.1-flash-lite';
  const fallbackModel = params.fallbackModel || 'gemini-flash-latest';
  const maxRetries = params.maxRetries ?? 1;

  const modelsToTry = [primaryModel];
  if (fallbackModel && fallbackModel !== primaryModel) {
    modelsToTry.push(fallbackModel);
  }
  if (!modelsToTry.includes('gemini-3.8-flash')) {
    modelsToTry.push('gemini-3.8-flash');
  }

  const ai = getGemini();

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: params.prompt,
          config: params.config,
        });
        const text = res.text?.trim();
        if (text) {
          return text;
        }
      } catch (err: any) {
        const isTransient = isTransientGeminiError(err);
        if (attempt < maxRetries && isTransient) {
          const delayMs = 300 * Math.pow(2, attempt) + Math.floor(Math.random() * 150);
          await wait(delayMs);
          continue;
        }
        // If error on this model, switch to the next available model
        break;
      }
    }
  }
  return null;
}

// Extract closed captions/lyrics directly from YouTube video without any Gemini quota
async function fetchYouTubeCaptions(videoId: string): Promise<string | null> {
  if (!videoId || videoId.length !== 11) return null;
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/"captionTracks":\s*(\[.*?\])/);
    if (!match || !match[1]) return null;
    const tracks = JSON.parse(match[1]);
    if (!Array.isArray(tracks) || tracks.length === 0) return null;
    // Prefer Thai (th) or first available subtitle track
    const track = tracks.find((t: any) => t.languageCode === 'th') || tracks[0];
    if (!track || !track.baseUrl) return null;
    const capRes = await fetch(track.baseUrl);
    if (!capRes.ok) return null;
    const xml = await capRes.text();
    const textMatches = [...xml.matchAll(/<text[^>]*>(.*?)<\/text>/g)];
    if (textMatches.length >= 4) {
      const decodedLines = textMatches
        .map((m) =>
          m[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/\n/g, ' ')
            .trim()
        )
        .filter(Boolean);
      const fullText = decodedLines.join('\n');
      if (fullText.length > 50) {
        return fullText;
      }
    }
  } catch {
    // Non-fatal, fallback to other sources
  }
  return null;
}

// In-Memory Real-Time Karaoke Room Management
interface RoomMember {
  id: string;
  name: string;
  avatar: string;
  isHost: boolean;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  joinedAt: number;
}

interface QueueItem {
  queueId: string;
  song: {
    id: string;
    title: string;
    artist: string;
    channelTitle?: string;
    thumbnail: string;
    durationFormatted?: string;
    youtubeUrl: string;
    isKaraokeVersion?: boolean;
    karaokeAlternativeId?: string;
  };
  requestedBy: {
    id: string;
    name: string;
    avatar: string;
  };
  addedAt: number;
  status: 'playing' | 'waiting' | 'completed';
}

interface RoomData {
  roomId: string;
  currentSong: QueueItem | null;
  queue: QueueItem[];
  history: QueueItem[];
  isPlaying: boolean;
  currentTime: number;
  volume?: number;
  isMuted?: boolean;
  members: Map<string, RoomMember>;
  currentLyrics?: any;
  reaction?: {
    id: string;
    type: 'applause' | 'cheer' | 'horn' | 'heart';
    sender: string;
    timestamp: number;
  };
}

const rooms = new Map<string, RoomData>();

function getOrCreateRoom(roomId: string): RoomData {
  const normalizedId = roomId.toUpperCase().trim();
  if (!rooms.has(normalizedId)) {
    rooms.set(normalizedId, {
      roomId: normalizedId,
      currentSong: {
        queueId: 'init-1',
        song: {
          id: 'f8G6yX8z17Y',
          title: 'โต๊ะริม (melt)',
          artist: 'NONT TANONT',
          channelTitle: 'LOVEiS+',
          thumbnail: 'https://img.youtube.com/vi/f8G6yX8z17Y/hqdefault.jpg',
          durationFormatted: '4:15',
          youtubeUrl: 'https://www.youtube.com/watch?v=f8G6yX8z17Y',
        },
        requestedBy: {
          id: 'host',
          name: 'Karaoke Host',
          avatar: '🎤',
        },
        addedAt: Date.now(),
        status: 'playing',
      },
      queue: [
        {
          queueId: 'init-2',
          song: {
            id: 't-7cTfW_mG0',
            title: 'ทรงอย่างแบด (Bad Boy)',
            artist: 'Paper Planes',
            channelTitle: 'Genierock',
            thumbnail: 'https://img.youtube.com/vi/t-7cTfW_mG0/hqdefault.jpg',
            durationFormatted: '3:20',
            youtubeUrl: 'https://www.youtube.com/watch?v=t-7cTfW_mG0',
          },
          requestedBy: {
            id: 'guest-1',
            name: 'ปาร์ตี้บอย',
            avatar: '🎸',
          },
          addedAt: Date.now() + 1000,
          status: 'waiting',
        },
        {
          queueId: 'init-3',
          song: {
            id: 'J0t_7vTfVUk',
            title: 'ใจสั่งมา',
            artist: 'เสก โลโซ (LOSO)',
            channelTitle: 'GMM GRAMMY OFFICIAL',
            thumbnail: 'https://img.youtube.com/vi/J0t_7vTfVUk/hqdefault.jpg',
            durationFormatted: '3:35',
            youtubeUrl: 'https://www.youtube.com/watch?v=J0t_7vTfVUk',
          },
          requestedBy: {
            id: 'guest-2',
            name: 'สายร็อค',
            avatar: '🔥',
          },
          addedAt: Date.now() + 2000,
          status: 'waiting',
        }
      ],
      history: [],
      isPlaying: false,
      currentTime: 0,
      volume: 85,
      isMuted: false,
      members: new Map(),
    });
  }
  return rooms.get(normalizedId)!;
}

function serializeRoom(room: RoomData) {
  return {
    roomId: room.roomId,
    currentSong: room.currentSong,
    queue: room.queue,
    history: room.history,
    isPlaying: room.isPlaying,
    currentTime: room.currentTime,
    volume: typeof room.volume === 'number' ? room.volume : 85,
    isMuted: typeof room.isMuted === 'boolean' ? room.isMuted : false,
    members: Array.from(room.members.values()),
    currentLyrics: room.currentLyrics,
    reaction: room.reaction,
  };
}

// WebSocket Server for Multi-Device Real-time Karaoke Sync
const wss = new WebSocketServer({ noServer: true });
const clientRoomMap = new Map<WebSocket, { roomId: string; userId: string }>();

function broadcastRoom(roomId: string) {
  const room = rooms.get(roomId);
  if (!room) return;
  const payload = JSON.stringify({
    type: 'ROOM_UPDATE',
    room: serializeRoom(room),
  });

  for (const [ws, info] of clientRoomMap.entries()) {
    if (info.roomId === roomId && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

wss.on('connection', (ws, req) => {
  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg.toString());
      if (data.type === 'JOIN_ROOM') {
        const { roomId, member } = data;
        const room = getOrCreateRoom(roomId);
        if (member?.id) {
          room.members.set(member.id, {
            id: member.id,
            name: member.name || 'Singer',
            avatar: member.avatar || '🎵',
            isHost: !!member.isHost,
            deviceType: member.deviceType || 'desktop',
            joinedAt: Date.now(),
          });
          clientRoomMap.set(ws, { roomId: room.roomId, userId: member.id });
        }
        ws.send(JSON.stringify({ type: 'ROOM_UPDATE', room: serializeRoom(room) }));
        broadcastRoom(room.roomId);
      } else if (data.type === 'ACTION') {
        const { roomId, action, payload } = data;
        handleRoomAction(roomId, action, payload);
      }
    } catch (err) {
      console.error('WS error:', err);
    }
  });

  ws.on('close', () => {
    const info = clientRoomMap.get(ws);
    if (info) {
      const room = rooms.get(info.roomId);
      if (room) {
        room.members.delete(info.userId);
        broadcastRoom(info.roomId);
      }
      clientRoomMap.delete(ws);
    }
  });
});

function handleRoomAction(roomId: string, action: string, payload: any) {
  const room = getOrCreateRoom(roomId);
  switch (action) {
    case 'QUEUE_ADD': {
      const newQueueItem: QueueItem = {
        queueId: `q-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        song: payload.song,
        requestedBy: payload.requestedBy || { id: 'anon', name: 'Guest', avatar: '🎤' },
        addedAt: Date.now(),
        status: 'waiting',
      };
      if (payload.priority) {
        // Priority insert to front
        room.queue.unshift(newQueueItem);
      } else {
        room.queue.push(newQueueItem);
      }
      // If no song playing, automatically play it
      if (!room.currentSong) {
        room.currentSong = room.queue.shift() || null;
        if (room.currentSong) {
          room.currentSong.status = 'playing';
          room.isPlaying = true;
          room.currentTime = 0;
        }
      }
      break;
    }
    case 'QUEUE_REMOVE': {
      room.queue = room.queue.filter(item => item.queueId !== payload.queueId);
      break;
    }
    case 'QUEUE_REORDER': {
      const { sourceIndex, destinationIndex } = payload;
      if (
        sourceIndex >= 0 &&
        sourceIndex < room.queue.length &&
        destinationIndex >= 0 &&
        destinationIndex < room.queue.length
      ) {
        const [moved] = room.queue.splice(sourceIndex, 1);
        room.queue.splice(destinationIndex, 0, moved);
      }
      break;
    }
    case 'PLAY_NOW': {
      const targetSong = payload.song;
      if (room.currentSong) {
        room.history.unshift({ ...room.currentSong, status: 'completed' });
      }
      room.currentSong = {
        queueId: `now-${Date.now()}`,
        song: targetSong,
        requestedBy: payload.requestedBy || { id: 'host', name: 'DJ', avatar: '✨' },
        addedAt: Date.now(),
        status: 'playing',
      };
      room.currentLyrics = payload.lyrics || null;
      room.isPlaying = true;
      room.currentTime = 0;
      break;
    }
    case 'NEXT_SONG': {
      if (room.currentSong) {
        room.history.unshift({ ...room.currentSong, status: 'completed' });
        if (room.history.length > 50) room.history.pop();
      }
      const next = room.queue.shift();
      if (next) {
        next.status = 'playing';
        room.currentSong = next;
        room.currentLyrics = null;
        room.isPlaying = true;
        room.currentTime = 0;
      } else {
        room.currentSong = null;
        room.currentLyrics = null;
        room.isPlaying = false;
        room.currentTime = 0;
      }
      break;
    }
    case 'UPDATE_LYRICS': {
      if (payload && 'lyrics' in payload) {
        room.currentLyrics = payload.lyrics;
      }
      break;
    }
    case 'REPLAY_SONG': {
      room.currentTime = 0;
      room.isPlaying = true;
      break;
    }
    case 'TOGGLE_PLAY': {
      room.isPlaying = !room.isPlaying;
      break;
    }
    case 'PLAY': {
      room.isPlaying = true;
      break;
    }
    case 'PAUSE': {
      room.isPlaying = false;
      break;
    }
    case 'PLAYER_SYNC': {
      if (typeof payload.isPlaying === 'boolean') room.isPlaying = payload.isPlaying;
      if (typeof payload.currentTime === 'number') room.currentTime = payload.currentTime;
      if (typeof payload.volume === 'number') room.volume = payload.volume;
      if (typeof payload.isMuted === 'boolean') room.isMuted = payload.isMuted;
      break;
    }
    case 'SEND_REACTION': {
      room.reaction = {
        id: `react-${Date.now()}`,
        type: payload.type || 'applause',
        sender: payload.sender || 'เพื่อนร่วมตี้',
        timestamp: Date.now(),
      };
      break;
    }
    case 'UPDATE_MEMBER': {
      if (payload?.id) {
        const existing = room.members.get(payload.id);
        room.members.set(payload.id, {
          id: payload.id,
          name: payload.name || existing?.name || 'Singer',
          avatar: payload.avatar || existing?.avatar || '🎤',
          isHost: existing ? existing.isHost : !!payload.isHost,
          deviceType: payload.deviceType || existing?.deviceType || 'mobile',
          joinedAt: existing ? existing.joinedAt : Date.now(),
        });
      }
      break;
    }
  }
  broadcastRoom(room.roomId);
}

// Upgrade WebSocket connections
server.on('upgrade', (request, socket, head) => {
  const pathname = request.url ? new URL(request.url, `http://${request.headers.host}`).pathname : '';
  if (pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

// ==========================================
// REST API Endpoints
// ==========================================

// 1. Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// 2. Room State & Action endpoints (HTTP fallback)
app.get('/api/room/:roomId', (req, res) => {
  const room = getOrCreateRoom(req.params.roomId);
  res.json(serializeRoom(room));
});

app.post('/api/room/:roomId/action', (req, res) => {
  const { action, payload } = req.body;
  handleRoomAction(req.params.roomId, action, payload);
  const room = getOrCreateRoom(req.params.roomId);
  res.json({ success: true, room: serializeRoom(room) });
});

// Helper to extract clean Song Title and Artist from YouTube raw titles & channels
function parseYouTubeTitleAndArtist(rawTitle: string, authorName?: string): { title: string; artist: string } {
  if (!rawTitle) {
    return { title: 'เพลงคาราโอเกะ', artist: authorName || 'YouTube' };
  }

  // Strip generic video wrapper tags
  let clean = rawTitle
    .replace(/\s*[\[\(](Official\s*(Music\s*Video|Audio|Video|MV|Lyric\s*Video|Visualizer|HD|4K|4K UPGRADE|คาราโอเกะ|Karaoke)?)[\]\)]/gi, '')
    .replace(/\s*[\[\(](MV|Official\s*MV|Official)[\]\)]/gi, '')
    .replace(/\|\s*Official\s*MV/gi, '')
    .replace(/\|\s*Official\s*Lyric\s*Video/gi, '')
    .replace(/【.*?】/g, '')
    .trim();

  let artist = (authorName || '').replace(/ - Topic$/i, '').replace(/VEVO$/i, '').trim();
  let title = clean;

  // Check for common separators: " - ", " – ", " — ", " : ", " | "
  const separatorMatch = clean.match(/^(.+?)\s*[-–—:|]\s*(.+)$/);
  if (separatorMatch) {
    const part1 = separatorMatch[1].trim();
    const part2 = separatorMatch[2].trim();
    if (authorName && part2.toLowerCase().includes(authorName.toLowerCase())) {
      title = part1;
      artist = part2;
    } else {
      artist = part1;
      title = part2;
    }
  }

  // Strip remaining noise tags
  title = title
    .replace(/\s*[\(\[](MV|Karaoke|คาราโอเกะ|Audio|Lyric|Official|4K)[^\)\]]*[\)\]]/gi, '')
    .trim();

  return {
    title: title || rawTitle,
    artist: artist || authorName || 'YouTube Artist',
  };
}

// 3. YouTube URL extractor & Video Info
function extractYouTubeId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  const regexPatterns = [
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/,
  ];
  for (const regex of regexPatterns) {
    const match = trimmed.match(regex);
    if (match && match[1]) return match[1];
  }
  return null;
}

app.get('/api/youtube/info', async (req, res) => {
  try {
    const videoId = req.query.id as string;
    const url = req.query.url as string;
    const targetId = videoId || extractYouTubeId(url);

    if (!targetId) {
      return res.status(400).json({ error: 'Valid YouTube URL or ID required' });
    }

    // Fetch via YouTube oEmbed to get the authentic title and author
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${targetId}&format=json`
      );
      if (oembedRes.ok) {
        const data: any = await oembedRes.json();
        const parsed = parseYouTubeTitleAndArtist(data.title || '', data.author_name || '');
        return res.json({
          id: targetId,
          title: parsed.title,
          artist: parsed.artist,
          rawTitle: data.title,
          channelTitle: data.author_name,
          thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${targetId}/hqdefault.jpg`,
          durationFormatted: '3:30',
          youtubeUrl: `https://www.youtube.com/watch?v=${targetId}`,
        });
      }
    } catch {
      // Fallback below
    }

    res.json({
      id: targetId,
      title: `YouTube Video (${targetId})`,
      artist: 'YouTube',
      thumbnail: `https://img.youtube.com/vi/${targetId}/hqdefault.jpg`,
      durationFormatted: '3:30',
      youtubeUrl: `https://www.youtube.com/watch?v=${targetId}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. YouTube Search Proxy
app.get('/api/youtube/search', async (req, res) => {
  try {
    const query = (req.query.q as string || '').trim();
    if (!query) {
      return res.json({ results: [] });
    }

    // Check if query is directly a YouTube URL or direct Video ID
    const directId = extractYouTubeId(query);
    if (directId) {
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${directId}&format=json`
        );
        if (oembedRes.ok) {
          const data: any = await oembedRes.json();
          const parsed = parseYouTubeTitleAndArtist(data.title || '', data.author_name || '');
          return res.json({
            results: [
              {
                id: directId,
                title: parsed.title,
                artist: parsed.artist,
                rawTitle: data.title,
                channelTitle: data.author_name || 'YouTube',
                thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${directId}/hqdefault.jpg`,
                durationFormatted: '3:30',
                youtubeUrl: `https://www.youtube.com/watch?v=${directId}`,
                isFromLink: true,
              },
            ],
          });
        }
      } catch (err) {
        console.warn('oEmbed fetch failed for direct link', err);
      }

      // Fallback if oembed temporarily fails
      return res.json({
        results: [
          {
            id: directId,
            title: `YouTube Video (${directId})`,
            artist: 'YouTube',
            channelTitle: 'Direct Link',
            thumbnail: `https://img.youtube.com/vi/${directId}/hqdefault.jpg`,
            durationFormatted: '3:30',
            youtubeUrl: `https://www.youtube.com/watch?v=${directId}`,
            isFromLink: true,
          },
        ],
      });
    }

    // Perform live scrape of YouTube search results
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' คาราโอเกะ karaoke')}`;
    const searchRes = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
      },
    });

    const html = await searchRes.text();
    const results: any[] = [];
    const seenIds = new Set<string>();

    // Extract ytInitialData from HTML
    const jsonMatch = html.match(/var ytInitialData = ({.*?});<\/script>/);
    if (jsonMatch && jsonMatch[1]) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        const contents =
          parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents
            ?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

        for (const item of contents) {
          const video = item.videoRenderer;
          if (video && video.videoId && !seenIds.has(video.videoId)) {
            seenIds.add(video.videoId);
            const rawTitle = video.title?.runs?.map((r: any) => r.text).join('') || '';
            const channel = video.ownerText?.runs?.map((r: any) => r.text).join('') || '';
            const duration = video.lengthText?.simpleText || '3:30';
            const thumbnail =
              video.thumbnail?.thumbnails?.[video.thumbnail.thumbnails.length - 1]?.url ||
              `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`;

            const parsedName = parseYouTubeTitleAndArtist(rawTitle, channel);

            results.push({
              id: video.videoId,
              title: parsedName.title,
              artist: parsedName.artist,
              rawTitle,
              channelTitle: channel,
              thumbnail,
              durationFormatted: duration,
              youtubeUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
              isKaraokeVersion: rawTitle.toLowerCase().includes('karaoke') || rawTitle.includes('คาราโอเกะ') || rawTitle.toLowerCase().includes('backing track'),
            });
            if (results.length >= 15) break;
          }
        }
      } catch (e) {
        console.warn('Error parsing ytInitialData', e);
      }
    }

    // Fallback if parsing returned nothing: check for videoId patterns
    if (results.length === 0) {
      const videoIdMatches = html.matchAll(/\/watch\?v=([a-zA-Z0-9_-]{11})/g);
      for (const m of videoIdMatches) {
        const vId = m[1];
        if (!seenIds.has(vId) && vId.length === 11) {
          seenIds.add(vId);
          results.push({
            id: vId,
            title: `${query} (เพลงที่ ${results.length + 1})`,
            artist: 'YouTube',
            channelTitle: 'YouTube Karaoke',
            thumbnail: `https://img.youtube.com/vi/${vId}/hqdefault.jpg`,
            durationFormatted: '3:30',
            youtubeUrl: `https://www.youtube.com/watch?v=${vId}`,
            isKaraokeVersion: true,
          });
          if (results.length >= 10) break;
        }
      }
    }

    res.json({ results });
  } catch (err: any) {
    console.error('YouTube search error:', err);
    res.status(500).json({ error: err.message, results: [] });
  }
});

// 5. Automatic Karaoke Instrumental Version Finder & Pair Switcher
app.get('/api/youtube/karaoke-version', async (req, res) => {
  try {
    const title = (req.query.title as string || '').trim();
    const artist = (req.query.artist as string || '').trim();
    const originalId = (req.query.originalId as string || '').trim();
    const wantOriginal = req.query.wantOriginal === 'true';

    if (!title) return res.status(400).json({ error: 'Title required' });

    // If user wants to switch back to original vocal version:
    const searchQuery = wantOriginal
      ? `${title} ${artist} Official MV`
      : `${title} ${artist} คาราโอเกะ ดนตรีเปล่า backing track instrumental`;

    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;

    const searchRes = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
      },
    });

    const html = await searchRes.text();
    const jsonMatch = html.match(/var ytInitialData = ({.*?});<\/script>/);
    if (jsonMatch && jsonMatch[1]) {
      const parsed = JSON.parse(jsonMatch[1]);
      const contents =
        parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents
          ?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

      for (const item of contents) {
        const video = item.videoRenderer;
        if (video && video.videoId && video.videoId !== originalId) {
          const rawTitle = video.title?.runs?.map((r: any) => r.text).join('') || '';
          const channel = video.ownerText?.runs?.map((r: any) => r.text).join('') || artist;
          const parsedInfo = parseYouTubeTitleAndArtist(rawTitle, channel);

          return res.json({
            found: true,
            karaokeSong: {
              id: video.videoId,
              title: wantOriginal ? parsedInfo.title : `${parsedInfo.title} (ดนตรีคาราโอเกะ)`,
              artist: parsedInfo.artist,
              rawTitle,
              thumbnail: `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`,
              durationFormatted: video.lengthText?.simpleText || '3:30',
              youtubeUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
              isKaraokeVersion: !wantOriginal,
            },
          });
        }
      }
    }

    res.json({ found: false });
  } catch (err: any) {
    res.status(500).json({ found: false, error: err.message });
  }
});

// 6. Complete and Accurate Lyrics Engine (No timestamp segmentation, pure authentic lyrics)
function cleanLyricsText(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '');
  // Remove LRC timestamps like [01:23.45] or [00:15]
  text = text.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '');
  // Remove guitar chords [Am], [C], [G/B]
  text = text.replace(/\[[A-G][b#]?(?:m|maj|min|dim|aug|sus)?[0-9]?(?:\/[A-G][b#]?)?\]/g, '');
  // Remove header tags like [ti:...], [ar:...]
  text = text.replace(/\[(ti|ar|al|by|offset|length|re|ve):[^\]]*\]/gi, '');

  const rawLines = text.split('\n');
  const cleanedLines: string[] = [];
  let prevEmpty = false;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (!prevEmpty && cleanedLines.length > 0) {
        cleanedLines.push('');
        prevEmpty = true;
      }
    } else {
      // Filter out conversational preamble lines
      if (/^(here are the lyrics|sure,|certainly,|เนื้อเพลง\s*:|lyrics\s*:|official lyrics)/i.test(trimmed)) {
        continue;
      }
      cleanedLines.push(trimmed);
      prevEmpty = false;
    }
  }

  return cleanedLines.join('\n').trim();
}

function extractParagraphs(cleanText: string): string[] {
  if (!cleanText) return [];
  const parts = cleanText.split(/\n\s*\n/);
  const result: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (t) result.push(t);
  }
  return result.length > 0 ? result : [cleanText];
}

function normalizeCompareStr(str: string): string {
  return (str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();
}

function calculateMatchScore(
  searchTitle: string,
  searchArtist: string | undefined,
  candidateTitle: string,
  candidateArtist: string
): number {
  const normSTitle = normalizeCompareStr(searchTitle);
  const normCTitle = normalizeCompareStr(candidateTitle);
  const normSArtist = normalizeCompareStr(searchArtist || '');
  const normCArtist = normalizeCompareStr(candidateArtist || '');

  if (!normSTitle || !normCTitle) return 0;

  // Title similarity comparison
  let titleScore = 0;
  if (normCTitle === normSTitle) {
    titleScore = 1.0;
  } else if (normCTitle.includes(normSTitle) || normSTitle.includes(normCTitle)) {
    titleScore = 0.88;
  } else {
    const sWords = searchTitle.toLowerCase().split(/\s+/).filter(Boolean);
    const cWords = candidateTitle.toLowerCase().split(/\s+/).filter(Boolean);
    const matched = sWords.filter((w) => cWords.includes(w)).length;
    if (sWords.length > 0 && matched > 0) {
      titleScore = (matched / sWords.length) * 0.75;
    }
  }

  // If title similarity is below 0.35, candidate is unsuitable
  if (titleScore < 0.35) return 0;

  // If artist is NOT specified by the user (artist is optional: "ไม่บังคับ")
  if (!normSArtist) {
    return titleScore * 100;
  }

  // If artist IS specified, compare candidate artist with search artist
  let artistScore = 0;
  if (normCArtist === normSArtist) {
    artistScore = 1.0;
  } else if (normCArtist.includes(normSArtist) || normSArtist.includes(normCArtist)) {
    artistScore = 0.88;
  } else {
    const aWords = (searchArtist || '').toLowerCase().split(/\s+/).filter(Boolean);
    const caWords = candidateArtist.toLowerCase().split(/\s+/).filter(Boolean);
    const matched = aWords.filter((w) => caWords.includes(w)).length;
    if (aWords.length > 0 && matched > 0) {
      artistScore = (matched / aWords.length) * 0.75;
    } else {
      artistScore = 0.25; // artist specified but not matched
    }
  }

  return titleScore * 60 + artistScore * 40;
}

app.get('/api/lyrics', async (req, res) => {
  try {
    let title = (req.query.title as string || '').trim();
    let artist = (req.query.artist as string || '').trim();
    const videoId = (req.query.videoId as string || '').trim();
    const isManual = req.query.isManual === 'true';
    const forceRefresh = req.query.refresh === 'true' || isManual;

    // If videoId is provided and title is completely missing or generic (AND not a manual search):
    if (
      !isManual &&
      videoId &&
      (!title ||
        title.startsWith('http') ||
        title.includes('เพลงจากลิงก์') ||
        title.includes('YouTube Video'))
    ) {
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
        );
        if (oembedRes.ok) {
          const odata: any = await oembedRes.json();
          const parsed = parseYouTubeTitleAndArtist(odata.title || '', odata.author_name || '');
          if (!title || title.startsWith('http') || title.includes('YouTube Video')) {
            title = parsed.title;
          }
          if (!artist || artist === 'YouTube') {
            artist = parsed.artist;
          }
        }
      } catch (err) {
        console.warn('oEmbed lookup in lyrics endpoint failed', err);
      }
    }

    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const cleanTitle = isManual
      ? title.trim()
      : title
          .replace(/\(Official.*?\)/gi, '')
          .replace(/\[Official.*?\]/gi, '')
          .replace(/\(ดนตรีคาราโอเกะ\)/gi, '')
          .replace(/MV/gi, '')
          .replace(/Karaoke/gi, '')
          .replace(/คาราโอเกะ/gi, '')
          .replace(/ดนตรีเปล่า/gi, '')
          .replace(/Backing Track/gi, '')
          .replace(/Instrumental/gi, '')
          .replace(/เนื้อเพลง/gi, '')
          .replace(/Lyrics/gi, '')
          .replace(/4K|HD/gi, '')
          .trim();

    const cleanArtist = (artist || '')
      .replace(/ - Topic$/i, '')
      .replace(/VEVO$/i, '')
      .replace(/Official$/i, '')
      .trim();

    const cacheKey = `accurate-${isManual ? 'manual-' : (videoId || '')}-${cleanTitle.toLowerCase()}-${cleanArtist.toLowerCase()}`;
    if (!forceRefresh && lyricsCache.has(cacheKey)) {
      return res.json(lyricsCache.get(cacheKey));
    }

    // Collect candidates from multiple websites and sources
    interface CandidateHit {
      title: string;
      artist: string;
      rawLyrics: string;
      sourceWebsite: string;
      score: number;
    }
    const candidates: CandidateHit[] = [];

    // 1. First Website Source: LRCLIB (Direct track & artist match, track only, and broad query)
    try {
      const urlsToTry = [
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`,
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}`,
        `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle + (cleanArtist ? ' ' + cleanArtist : ''))}`,
      ];

      for (const searchUrl of urlsToTry) {
        try {
          const lrcRes = await fetch(searchUrl, {
            headers: { 'User-Agent': 'YouTubeKaraokeStudio/1.0 (Contact: admin@karaoke.app)' },
          });
          if (lrcRes.ok) {
            const data: any = await lrcRes.json();
            if (Array.isArray(data)) {
              for (const item of data) {
                const raw = item.plainLyrics || item.syncedLyrics;
                if (raw && raw.trim().length > 30) {
                  const candTitle = item.trackName || cleanTitle;
                  const candArtist = item.artistName || '';
                  const score = calculateMatchScore(cleanTitle, cleanArtist, candTitle, candArtist);
                  if (score >= 35) {
                    candidates.push({
                      title: candTitle,
                      artist: candArtist,
                      rawLyrics: raw,
                      sourceWebsite: 'lrclib',
                      score,
                    });
                  }
                }
              }
            }
          }
        } catch {
          // continue
        }
        // If we found a high match (score >= 85), we can proceed
        if (candidates.some((c) => c.score >= 85)) {
          break;
        }
      }
    } catch {
      // LRCLIB fallback smoothly
    }

    // 2. Second Website Source: Lyrics.ovh API (Multi-source repository for international & popular songs)
    if (cleanArtist && !candidates.some((c) => c.score >= 85)) {
      try {
        const ovhRes = await fetch(
          `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`,
          { headers: { 'User-Agent': 'YouTubeKaraokeStudio/1.0' } }
        );
        if (ovhRes.ok) {
          const ovhData: any = await ovhRes.json();
          if (ovhData.lyrics && ovhData.lyrics.trim().length > 30) {
            candidates.push({
              title: cleanTitle,
              artist: cleanArtist,
              rawLyrics: ovhData.lyrics,
              sourceWebsite: 'lyrics.ovh',
              score: 90,
            });
          }
        }
      } catch {
        // continue
      }
    }

    // 3. Third Source: Official YouTube Video Closed Captions (if attached to video and not manual override)
    if (!isManual && videoId && !candidates.some((c) => c.score >= 85)) {
      try {
        const ytCaptionText = await fetchYouTubeCaptions(videoId);
        if (ytCaptionText && ytCaptionText.length > 50) {
          candidates.push({
            title: cleanTitle,
            artist: cleanArtist || 'ต้นฉบับ',
            rawLyrics: ytCaptionText,
            sourceWebsite: 'youtube_captions',
            score: 80,
          });
        }
      } catch {
        // Caption extraction fallback
      }
    }

    // 4. Fourth Source: Gemini AI Lyrics Archivist (Multi-model fallback comparing title & artist)
    if (!candidates.some((c) => c.score >= 80)) {
      try {
        const prompt = `คุณคือคลังเนื้อเพลงไทยและสากลที่แม่นยำที่สุด (Lyrics Archivist)
จงค้นหาและแสดงเนื้อเพลงของแท้ฉบับเต็มตรงตามเพลงต้นฉบับ 100% สำหรับเพลงนี้:
ชื่อเพลง: "${cleanTitle}"
${cleanArtist ? `ศิลปิน: "${cleanArtist}"` : 'ศิลปิน: ไม่ระบุ (กรุณาเทียบกับชื่อเพลง)'}

ข้อกำหนดสำคัญ:
1. ให้เทียบชื่อเพลง "${cleanTitle}" ${cleanArtist ? `กับศิลปิน "${cleanArtist}"` : ''} ให้ตรงกับเพลงต้นฉบับ
2. หากหาไม่พบเนื้อเพลงของเพลงนี้เลยจริงๆ หรือชื่อเพลงไม่มีอยู่ ให้ตอบสั้นๆ เพียง 4 พยางค์ว่า: ไม่พบเนื้อเพลง
3. หากพบเนื้อเพลง ให้แสดงเนื้อเพลงภาษาต้นฉบับแท้ครบทุกท่อนตั้งแต่ท่อนแรกจนจบเพลง แบ่งเป็นท่อนๆ คั่นด้วย 1 บรรทัดว่าง
4. ห้ามใส่เวลา [00:00], ห้ามใส่คอร์ดกีตาร์, ห้ามมีคำเกริ่นนำ แสดงเฉพาะเนื้อเพลงเท่านั้น`;

        let responseText = await generateContentResilient({
          primaryModel: 'gemini-3.1-flash-lite',
          fallbackModel: 'gemini-flash-latest',
          prompt,
          maxRetries: 1,
        });

        if (!responseText) {
          responseText = await generateContentResilient({
            primaryModel: 'gemini-3.8-flash',
            prompt,
            maxRetries: 1,
          });
        }

        if (responseText && !responseText.includes('ไม่พบเนื้อเพลง') && responseText.trim().length > 30) {
          candidates.push({
            title: cleanTitle,
            artist: cleanArtist || 'ต้นฉบับ',
            rawLyrics: responseText,
            sourceWebsite: 'ai_lyrics_archivist',
            score: 88,
          });
        }
      } catch (e) {
        console.warn('Gemini lyrics generation error:', e);
      }
    }

    // Sort candidates by match score (comparing song title with artist if provided)
    candidates.sort((a, b) => b.score - a.score);
    const bestCandidate = candidates[0];

    if (bestCandidate && bestCandidate.score >= 35) {
      const cleaned = cleanLyricsText(bestCandidate.rawLyrics);
      if (cleaned.length > 30) {
        const paragraphs = extractParagraphs(cleaned);
        const payload = {
          songId: videoId,
          title: bestCandidate.title || cleanTitle,
          artist: bestCandidate.artist || cleanArtist || 'ต้นฉบับ',
          plainText: cleaned,
          lyrics: cleaned,
          paragraphs,
          lines: cleaned
            .split('\n')
            .filter((l) => l.trim())
            .map((text, idx) => ({
              time: idx,
              text: text.trim(),
            })),
          source: 'verified_lyrics',
        };
        lyricsCache.set(cacheKey, payload);
        return res.json(payload);
      }
    }

    // If lyrics not found: Write explicitly "ไม่พบเนื้อเพลง"
    const notFoundText = 'ไม่พบเนื้อเพลง';
    const notFoundPayload = {
      songId: videoId,
      title: cleanTitle,
      artist: cleanArtist || 'ไม่ระบุศิลปิน',
      plainText: notFoundText,
      lyrics: notFoundText,
      paragraphs: [notFoundText],
      lines: [{ time: 0, text: notFoundText }],
      source: 'not_found',
    };

    return res.json(notFoundPayload);
  } catch (err: any) {
    const title = (req.query.title as string || 'Karaoke Song').trim();
    const fallbackText = 'ไม่พบเนื้อเพลง';
    return res.json({
      songId: req.query.videoId || '',
      title,
      plainText: fallbackText,
      lyrics: fallbackText,
      paragraphs: [fallbackText],
      lines: [{ time: 0, text: fallbackText }],
      source: 'not_found',
    });
  }
});

// 7. Find Official Karaoke / Backing Track Version
app.get('/api/karaoke-track', async (req, res) => {
  try {
    const title = (req.query.title as string || '').trim();
    const artist = (req.query.artist as string || '').trim();
    const currentId = (req.query.id as string || '').trim();

    if (!title) {
      return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อเพลง' });
    }

    const searchQuery = `${title} ${artist} คาราโอเกะ karaoke backing track instrumental`.trim();

    try {
      const { Innertube } = await import('youtubei.js');
      const yt = await Innertube.create({ retrieve_player: false });
      const searchResult = await yt.search(searchQuery);

      const candidates = searchResult.videos || [];
      const keywords = ['คาราโอเกะ', 'karaoke', 'backing track', 'instrumental', 'ดนตรี', 'no vocal', 'off vocal', 'บรรเลง'];

      let bestMatch: any = null;
      for (const v of candidates) {
        if (v.id === currentId) continue;
        const vTitle = (v.title?.text || '').toLowerCase();
        const vAuthor = (v.author?.name || '').toLowerCase();

        const hasKeyword = keywords.some((k) => vTitle.includes(k) || vAuthor.includes(k));
        if (hasKeyword) {
          bestMatch = v;
          break;
        }
      }

      if (!bestMatch && candidates.length > 0) {
        const alt = candidates.find((c) => c.id !== currentId);
        if (alt) bestMatch = alt;
      }

      if (bestMatch) {
        const parsed = parseYouTubeTitleAndArtist(bestMatch.title?.text || '', bestMatch.author?.name || '');
        return res.json({
          success: true,
          karaokeSong: {
            id: bestMatch.id,
            title: parsed.title || title,
            artist: parsed.artist || artist || 'Karaoke Version',
            rawTitle: bestMatch.title?.text || `${title} (Karaoke)`,
            channelTitle: bestMatch.author?.name || 'Karaoke Channel',
            thumbnail: `https://img.youtube.com/vi/${bestMatch.id}/hqdefault.jpg`,
            durationFormatted: bestMatch.duration?.text || '3:30',
            youtubeUrl: `https://www.youtube.com/watch?v=${bestMatch.id}`,
            isKaraokeVersion: true,
          },
        });
      }
    } catch (innerErr) {
      console.warn('Innertube search failed, falling back to YouTube scraper', innerErr);
    }

    // Fallback: YouTube Search Proxy scraper
    const scrapeUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
    const scrapeRes = await fetch(scrapeUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Language': 'th,en;q=0.9',
      },
    });

    if (scrapeRes.ok) {
      const html = await scrapeRes.text();
      const initialDataMatch = html.match(/var ytInitialData = ({.*?});<\/script>/s);
      if (initialDataMatch && initialDataMatch[1]) {
        const data = JSON.parse(initialDataMatch[1]);
        const contents =
          data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
            ?.itemSectionRenderer?.contents || [];

        for (const item of contents) {
          const video = item.videoRenderer;
          if (!video || !video.videoId || video.videoId === currentId) continue;

          const vTitle = video.title?.runs?.[0]?.text || '';
          const authorName = video.ownerText?.runs?.[0]?.text || 'YouTube';
          const parsed = parseYouTubeTitleAndArtist(vTitle, authorName);

          return res.json({
            success: true,
            karaokeSong: {
              id: video.videoId,
              title: parsed.title || title,
              artist: parsed.artist || artist || authorName,
              rawTitle: vTitle,
              channelTitle: authorName,
              thumbnail: `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`,
              durationFormatted: video.lengthText?.simpleText || '3:30',
              youtubeUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
              isKaraokeVersion: true,
            },
          });
        }
      }
    }

    return res.json({
      success: false,
      message: 'ไม่พบคลิปดนตรีคาราโอเกะสำหรับเพลงนี้',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Voice Search / Audio Transcription Endpoint (using gemini-3.5-transcribe with retry)
app.post('/api/transcribe', async (req, res) => {
  try {
    const { audioData, mimeType } = req.body;
    if (!audioData) {
      return res.status(400).json({ error: 'Audio data is required' });
    }

    if (isGeminiQuotaBlocked()) {
      return res.json({ text: '' });
    }

    const ai = getGemini();
    const audioPart = {
      inlineData: {
        mimeType: mimeType || 'audio/webm',
        data: audioData,
      },
    };

    let transcription = '';
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              audioPart,
              {
                text: 'Transcribe the spoken song title or singer name from this audio cleanly. Return only the song title and artist without punctuation or extra text.',
              },
            ],
          },
        });
        transcription = (response.text || '').trim();
        if (transcription) break;
      } catch (err: any) {
        if (attempt < 2 && isTransientGeminiError(err)) {
          await wait(500 * (attempt + 1));
          continue;
        }
        break;
      }
    }

    res.json({ text: transcription });
  } catch {
    res.json({ text: '' });
  }
});

// 8. AI Song Key & Vocal Advice Analysis with Caching and Fallback
app.post('/api/song/analyze', async (req, res) => {
  try {
    const { title, artist } = req.body || {};
    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const cacheKey = `${(title || '').toLowerCase()}-${(artist || '').toLowerCase()}`;
    if (songAnalysisCache.has(cacheKey)) {
      return res.json(songAnalysisCache.get(cacheKey));
    }

    const prompt = `Provide quick karaoke singing advice for the song:
Title: "${title}"
Artist: "${artist || 'Unknown'}"

Respond in Thai with a JSON object:
{
  "key": "คีย์เพลง (เช่น C Major, Am)",
  "difficulty": "ง่าย / ปานกลาง / ท้าทาย",
  "vocalTips": "คำแนะนำสั้นๆ 1-2 บรรทัดสำหรับการร้องเพลงนี้ เช่น เทคนิคการหายใจหรือเสียงหลบ",
  "mood": "อารมณ์เพลง (เช่น ซึ้ง, สนุกสนาน, ร็อคมันส์)",
  "recommendedPitch": "ระดับคีย์แนะนำ (เช่น หญิงร้องเพลงชายแนะนำ +3, หรือ คีย์ตรง)"
}`;

    const text = await generateContentResilient({
      primaryModel: 'gemini-3.8-flash',
      fallbackModel: 'gemini-3.1-flash-lite',
      prompt,
      config: {
        responseMimeType: 'application/json',
      },
      maxRetries: 2,
    });

    if (text) {
      try {
        const cleaned = text.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        songAnalysisCache.set(cacheKey, parsed);
        return res.json(parsed);
      } catch {
        // Fallback below
      }
    }

    const fallbackAdvice = {
      key: 'Original Key (มาตรฐาน)',
      difficulty: 'ปานกลาง',
      vocalTips: 'รักษาจังหวะลมหายใจให้สม่ำเสมอ ผ่อนคลายกล้ามเนื้อคอแล้วร้องตามท่วงทำนอง',
      mood: 'คาราโอเกะ ฟังสบาย',
      recommendedPitch: 'ร้องคีย์ปกติ หรือปรับตามช่วงเสียงที่ร้องได้สบายที่สุด',
    };
    songAnalysisCache.set(cacheKey, fallbackAdvice);
    return res.json(fallbackAdvice);
  } catch {
    res.json({
      key: 'Original Key',
      difficulty: 'ปานกลาง',
      vocalTips: 'ร้องอย่างผ่อนคลายและเข้ากับจังหวะเพลง',
      mood: 'บันเทิง / คาราโอเกะ',
      recommendedPitch: 'ระดับคีย์ปกติ',
    });
  }
});

// Vite Middleware for Dev and Static Production Serving
async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`YouTube Karaoke Studio server running on http://0.0.0.0:${PORT}`);
  });
}

start();
