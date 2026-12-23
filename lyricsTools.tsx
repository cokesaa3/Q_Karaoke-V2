import React, { useEffect, useRef, useState } from 'react';

export type TimedLine = { time: number; text: string };

export function parseLrc(raw?: string): TimedLine[] {
  const out: TimedLine[] = [];
  for (const line of String(raw || '').split('\n')) {
    const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d+)?)\]/g)];
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    stamps.forEach((m) => out.push({ time: Number(m[1]) * 60 + Number(m[2]), text }));
  }
  return out.sort((a, b) => a.time - b.time);
}

const key = (id: string) => 'karaoke_lyrics_' + id;

export function loadOwnLyrics(id?: string): any {
  try { return id ? JSON.parse(localStorage.getItem(key(id)) || 'null') : null; } catch { return null; }
}

export function saveOwnLyrics(id: string, title: string, text: string) {
  const plain = text.replace(/\[[^\]]*\]/g, '').trim();
  const data = { songId: id, title, plainText: plain, lyrics: plain, paragraphs: plain.split(/\n\s*\n/), synced: text, source: 'embedded' };
  try { localStorage.setItem(key(id), JSON.stringify(data)); } catch {}
  return data;
}

export function SyncedLines({ lines, currentTime }: { lines: TimedLine[]; currentTime: number }) {
  const [offset, setOffset] = useState(0);
  const activeRef = useRef<HTMLParagraphElement>(null);
  let active = -1;
  lines.forEach((l, i) => { if (l.time + offset <= currentTime) active = i; });
  useEffect(() => {
    // Scroll only the lyrics box, not the whole page
    const el = activeRef.current;
    const box = el?.closest<HTMLElement>('.lyrics-custom-scrollbar');
    if (!el || !box) return;
    const delta = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTo({ top: box.scrollTop + delta - box.clientHeight / 2, behavior: 'smooth' });
  }, [active]);
  return (
    <div className="text-center space-y-3">
      <div className="sticky top-0 flex justify-center gap-2 text-xs">
        <button className="px-2 py-1 rounded bg-slate-800" onClick={() => setOffset((o) => o - 0.5)}>เนื้อเร็วขึ้น</button>
        <span className="px-1 py-1">{offset.toFixed(1)} วิ</span>
        <button className="px-2 py-1 rounded bg-slate-800" onClick={() => setOffset((o) => o + 0.5)}>เนื้อช้าลง</button>
      </div>
      {lines.map((l, i) => (
        <p key={i} ref={i === active ? activeRef : undefined}
          className={i === active ? 'text-2xl font-bold text-amber-300' : 'text-lg text-slate-400'}>
          {l.text || '♪'}
        </p>
      ))}
    </div>
  );
}
