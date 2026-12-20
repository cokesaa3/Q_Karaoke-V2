import React, { useState } from 'react';
import { QueueItem, Song } from '../types';
import {
  ListMusic,
  Clock,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Zap,
  History,
  Users,
  Music,
} from 'lucide-react';

interface QueueManagerProps {
  currentSong: QueueItem | null;
  queue: QueueItem[];
  history: QueueItem[];
  onRemoveFromQueue: (queueId: string) => void;
  onReorderQueue: (sourceIndex: number, destinationIndex: number) => void;
  onPlayNow: (song: Song) => void;
  onNextSong: () => void;
}

export const QueueManager: React.FC<QueueManagerProps> = ({
  currentSong,
  queue,
  history,
  onRemoveFromQueue,
  onReorderQueue,
  onPlayNow,
  onNextSong,
}) => {
  const [activeTab, setActiveTab] = useState<'queue' | 'history'>('queue');

  return (
    <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 sm:p-5 shadow-xl space-y-4">
      {/* Header & Tabs */}
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('queue')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'queue'
                ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ListMusic className="w-4 h-4" />
            <span>คิวเพลงที่จองไว้ ({queue.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'history'
                ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>ประวัติที่ร้องแล้ว ({history.length})</span>
          </button>
        </div>

        {queue.length > 0 && activeTab === 'queue' && (
          <button
            onClick={onNextSong}
            className="text-xs text-rose-400 hover:text-rose-300 font-medium"
          >
            ข้ามไปเพลงถัดไป →
          </button>
        )}
      </div>

      {activeTab === 'queue' ? (
        <div className="space-y-3">
          {/* Currently Playing Card */}
          {currentSong && (
            <div className="p-3 rounded-xl bg-gradient-to-r from-rose-950/40 via-purple-950/30 to-slate-900 border border-rose-500/30 flex items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-rose-500/40 shadow">
                  <img
                    src={currentSong.song.thumbnail}
                    alt={currentSong.song.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded text-[9px] bg-rose-500 text-white font-bold uppercase tracking-wider">
                      กำลังเล่น
                    </span>
                    <span className="text-[10px] text-slate-400">
                      จองโดย: {currentSong.requestedBy.name}
                    </span>
                  </div>
                  <h4 className="text-xs sm:text-sm font-semibold text-white truncate mt-0.5">
                    {currentSong.song.title}
                  </h4>
                  <p className="text-[11px] text-slate-400 truncate">
                    {currentSong.song.artist}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Queued Songs List */}
          {queue.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">
              <Music className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p>ไม่มีเพลงคอยอยู่ในคิว</p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                ค้นหาเพลงโปรดแล้วกด "จองคิว" เพื่อเพิ่มเพลงลงในรายการ
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {queue.map((item, index) => (
                <div
                  key={item.queueId}
                  className="p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-800/60 border border-slate-800 flex items-center justify-between gap-3 transition-colors group"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {/* Order Index */}
                    <span className="w-5 text-center text-xs font-mono font-bold text-slate-500 shrink-0">
                      #{index + 1}
                    </span>

                    {/* Thumbnail */}
                    <img
                      src={item.song.thumbnail}
                      alt={item.song.title}
                      className="w-10 h-10 rounded-lg object-cover border border-slate-800 shrink-0"
                    />

                    {/* Info */}
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-medium text-white truncate">
                        {item.song.title}
                      </h4>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                        <span className="truncate">{item.song.artist}</span>
                        <span>•</span>
                        <span className="text-rose-400 truncate">
                          {item.requestedBy.avatar} {item.requestedBy.name}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Queue Control Buttons */}
                  <div className="flex items-center gap-1 shrink-0">
                    {/* Move Up */}
                    {index > 0 && (
                      <button
                        onClick={() => onReorderQueue(index, index - 1)}
                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700"
                        title="เลื่อนขึ้น"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Move Down */}
                    {index < queue.length - 1 && (
                      <button
                        onClick={() => onReorderQueue(index, index + 1)}
                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-700"
                        title="เลื่อนลง"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Jump to top (Priority) */}
                    {index > 0 && (
                      <button
                        onClick={() => onReorderQueue(index, 0)}
                        className="p-1 rounded text-amber-400 hover:bg-slate-700"
                        title="แทรกคิวแรกสุด"
                      >
                        <Zap className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Play Now */}
                    <button
                      onClick={() => {
                        onRemoveFromQueue(item.queueId);
                        onPlayNow(item.song);
                      }}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-700"
                      title="ร้องทันที"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>

                    {/* Remove */}
                    <button
                      onClick={() => onRemoveFromQueue(item.queueId)}
                      className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-700"
                      title="ลบออกจากคิว"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* History Tab */
        <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
          {history.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-xs">
              <p>ยังไม่มีประวัติเพลงที่ร้องจบ</p>
            </div>
          ) : (
            history.map((item, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-xl bg-slate-950/40 border border-slate-800/80 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <img
                    src={item.song.thumbnail}
                    alt={item.song.title}
                    className="w-9 h-9 rounded-lg object-cover border border-slate-800 shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-xs font-medium text-slate-200 truncate">
                      {item.song.title}
                    </h4>
                    <p className="text-[10px] text-slate-500 truncate">
                      ร้องโดย: {item.requestedBy.name}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => onPlayNow(item.song)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 shrink-0"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>ร้องซ้ำ</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
