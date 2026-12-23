export interface Song {
  id: string; // YouTube Video ID
  title: string;
  artist: string;
  channelTitle?: string;
  thumbnail: string;
  duration?: number;
  durationFormatted?: string;
  youtubeUrl: string;
  isKaraokeVersion?: boolean;
  karaokeAlternativeId?: string;
}

export interface QueueItem {
  queueId: string;
  song: Song;
  requestedBy: {
    id: string;
    name: string;
    avatar: string;
  };
  addedAt: number;
  status: 'playing' | 'waiting' | 'completed';
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  songs: Song[];
  createdAt: number;
  color?: string;
}

export interface LyricLine {
  time: number; // in seconds
  text: string;
}

export interface LyricsData {
  songId: string;
  title: string;
  artist?: string;
  lines?: LyricLine[];
  plainText: string;
  lyrics?: string;
  paragraphs?: string[];
  offset?: number;
  source: 'lrclib' | 'gemini' | 'embedded' | 'web_search' | 'verified_lyrics';
}

export interface UserProfile {
  id: string;
  name: string;
  avatar: string;
  favorites: Song[];
  playlists: Playlist[];
}

export interface RoomMember {
  id: string;
  name: string;
  avatar: string;
  isHost: boolean;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  joinedAt: number;
}

export interface RoomState {
  keyShift?: number;
  vocalCut?: boolean;
  roomId: string;
  currentSong: QueueItem | null;
  queue: QueueItem[];
  history: QueueItem[];
  isPlaying: boolean;
  currentTime: number;
  volume?: number;
  isMuted?: boolean;
  members: RoomMember[];
  currentLyrics?: LyricsData | null;
  reaction?: {
    id: string;
    type: 'applause' | 'cheer' | 'horn' | 'heart';
    sender: string;
    timestamp: number;
  };
}

export interface AudioDspSettings {
  vocalCutMode: boolean; // DSP vocal attenuation
  autoKaraokeSwap: boolean; // Auto switch to official instrumental
  pitchShift: number; // -4 to +4 semitones
  tempo: number; // 0.75x to 1.25x
  micEnabled?: boolean;
  micVolume?: number; // 0 to 1
  micEcho?: number; // 0 to 1
}
