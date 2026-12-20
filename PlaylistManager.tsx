import React, { useState } from 'react';
import { Playlist, Song, UserProfile } from '../types';
import {
  FolderHeart,
  Plus,
  Play,
  Trash2,
  Music,
  Heart,
  ChevronRight,
  ListPlus,
  User,
  Check,
} from 'lucide-react';

interface PlaylistManagerProps {
  user: UserProfile;
  onUpdateUser: (updater: (prev: UserProfile) => UserProfile) => void;
  onCreatePlaylist: (name: string, description?: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRemoveSongFromPlaylist: (playlistId: string, songId: string) => void;
  onQueuePlaylist: (songs: Song[]) => void;
  onPlayNow: (song: Song) => void;
}

export const PlaylistManager: React.FC<PlaylistManagerProps> = ({
  user,
  onUpdateUser,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveSongFromPlaylist,
  onQueuePlaylist,
  onPlayNow,
}) => {
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    user.playlists[0]?.id || null
  );
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isEditingUser, setIsEditingUser] = useState(false);
  const [userNameInput, setUserNameInput] = useState(user.name);

  const selectedPlaylist = user.playlists.find((p) => p.id === selectedPlaylistId);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    onCreatePlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
    setIsCreating(false);
  };

  const handleSaveUserName = () => {
    if (userNameInput.trim()) {
      onUpdateUser((prev) => ({ ...prev, name: userNameInput.trim() }));
    }
    setIsEditingUser(false);
  };

  const AVATARS = ['🎤', '🎸', '🎹', '🔥', '✨', '👑', '🎉', '🎧'];

  return (
    <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 sm:p-5 shadow-xl space-y-4">
      {/* User Account Bar */}
      <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-rose-500 to-pink-500 flex items-center justify-center text-lg shadow shrink-0">
            {user.avatar}
          </div>
          <div className="min-w-0">
            {isEditingUser ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={userNameInput}
                  onChange={(e) => setUserNameInput(e.target.value)}
                  className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-xs text-white"
                  autoFocus
                />
                <button
                  onClick={handleSaveUserName}
                  className="p-1 rounded bg-rose-500 text-white"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <h4 className="text-xs sm:text-sm font-bold text-white truncate">
                  {user.name}
                </h4>
                <button
                  onClick={() => setIsEditingUser(true)}
                  className="text-[10px] text-rose-400 hover:underline"
                >
                  แก้ไข
                </button>
              </div>
            )}
            <p className="text-[11px] text-slate-400 truncate">
              {user.playlists.length} เพลย์ลิสต์ • ซิงค์อัตโนมัติ
            </p>
          </div>
        </div>

        {/* Avatar picker icons */}
        {isEditingUser && (
          <div className="flex items-center gap-1">
            {AVATARS.map((av) => (
              <button
                key={av}
                onClick={() => onUpdateUser((prev) => ({ ...prev, avatar: av }))}
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                  user.avatar === av ? 'bg-rose-500' : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                {av}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Playlist Section Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <FolderHeart className="w-4 h-4 text-pink-500" />
          <span>เพลย์ลิสต์ส่วนตัว (My Playlists)</span>
        </h3>
        <button
          onClick={() => setIsCreating(!isCreating)}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>สร้างเพลย์ลิสต์</span>
        </button>
      </div>

      {/* Create New Playlist Form */}
      {isCreating && (
        <form onSubmit={handleCreate} className="p-3 rounded-xl bg-slate-950 border border-slate-700 flex gap-2">
          <input
            type="text"
            placeholder="ตั้งชื่อเพลย์ลิสต์ เช่น เพลงร้องเปิดงาน..."
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-pink-500"
            autoFocus
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold"
          >
            บันทึก
          </button>
          <button
            type="button"
            onClick={() => setIsCreating(false)}
            className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white text-xs"
          >
            ยกเลิก
          </button>
        </form>
      )}

      {/* Playlist Horizontal Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
        {user.playlists.map((pl) => {
          const isSelected = pl.id === selectedPlaylistId;
          return (
            <button
              key={pl.id}
              onClick={() => setSelectedPlaylistId(pl.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-all shrink-0 ${
                isSelected
                  ? 'bg-pink-950/60 border-pink-500 text-white shadow-md shadow-pink-950/50'
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: pl.color || '#ec4899' }}
              />
              <span className="font-semibold truncate max-w-[120px]">{pl.name}</span>
              <span className="text-[10px] text-slate-500 font-mono">({pl.songs.length})</span>
            </button>
          );
        })}
      </div>

      {/* Selected Playlist Songs */}
      {selectedPlaylist ? (
        <div className="space-y-3">
          {/* Header Action inside Playlist */}
          <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
            <span>{selectedPlaylist.description || `${selectedPlaylist.songs.length} เพลง`}</span>
            <div className="flex items-center gap-2">
              {selectedPlaylist.songs.length > 0 && (
                <button
                  onClick={() => onQueuePlaylist(selectedPlaylist.songs)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 transition-colors font-semibold"
                  title="จองคิวเพลงทั้งหมดในเพลย์ลิสต์นี้ทันที"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  <span>จองคิวทั้งหมด ({selectedPlaylist.songs.length})</span>
                </button>
              )}
              {user.playlists.length > 1 && (
                <button
                  onClick={() => onDeletePlaylist(selectedPlaylist.id)}
                  className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                  title="ลบเพลย์ลิสต์นี้"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Songs in Playlist */}
          {selectedPlaylist.songs.length === 0 ? (
            <div className="py-6 text-center text-slate-500 text-xs">
              <Music className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
              <p>ยังไม่มีเพลงในเพลย์ลิสต์นี้</p>
              <p className="text-[10px] text-slate-600 mt-0.5">
                ค้นหาเพลงแล้วกดไอคอนบุ๊กมาร์ก (🔖) เพื่อเพิ่มลงในเพลย์ลิสต์นี้
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {selectedPlaylist.songs.map((song) => (
                <div
                  key={song.id}
                  className="p-2 rounded-xl bg-slate-950/60 hover:bg-slate-800/60 border border-slate-800/80 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <img
                      src={song.thumbnail}
                      alt={song.title}
                      className="w-9 h-9 rounded-lg object-cover border border-slate-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs font-semibold text-white truncate">
                        {song.title}
                      </h5>
                      <p className="text-[10px] text-slate-400 truncate">
                        {song.artist || song.channelTitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => onPlayNow(song)}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-700"
                      title="ร้องทันที"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>
                    <button
                      onClick={() =>
                        onRemoveSongFromPlaylist(selectedPlaylist.id, song.id)
                      }
                      className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-700"
                      title="ลบออกจากเพลย์ลิสต์"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};
