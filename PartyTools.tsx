import React, { useEffect, useState } from 'react';

const THEMES: Record<string, { label: string; tint: string; deco: string }> = {
  none: { label: 'ปกติ', tint: 'transparent', deco: '' },
  xmas: { label: '🎄 คริสต์มาส', tint: 'rgba(220,38,38,.22), transparent 45%, rgba(22,163,74,.22)', deco: '🎄❄️🎁' },
  newyear: { label: '🎉 ปีใหม่', tint: 'rgba(234,179,8,.22), transparent 45%, rgba(147,51,234,.22)', deco: '🎆🥂🎉' },
  songkran: { label: '💦 สงกรานต์', tint: 'rgba(14,165,233,.25), transparent 45%, rgba(236,72,153,.18)', deco: '💦🌼🔫' },
};

export function PartyTools({ sung, waiting, showLibrary, onToggleLibrary, onOpenFile }: {
  sung: number; waiting: number; showLibrary: boolean; onToggleLibrary: () => void; onOpenFile: () => void;
}) {
  const [theme, setTheme] = useState(() => localStorage.getItem('karaoke_theme') || 'none');
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  const t = THEMES[theme] || THEMES.none;

  useEffect(() => localStorage.setItem('karaoke_theme', theme), [theme]);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  const open = (f?: File) => {
    if (!f || !/^(audio|video)\/|\.(mkv|mp4|mp3|wav)$/i.test(f.type || f.name)) return;
    onOpenFile(); // pause the YouTube song
    setFile({ name: f.name, url: URL.createObjectURL(f) });
  };

  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => { e.preventDefault(); open(e.dataTransfer?.files[0]); };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  });

  const btn = 'px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer';
  return (
    <>
      <div className="fixed inset-0 pointer-events-none z-30" style={{ background: `linear-gradient(135deg, ${t.tint})` }} />
      <div className="max-w-7xl mx-auto w-full px-3 sm:px-6 pt-3 flex flex-wrap items-center gap-2 text-xs text-slate-200">
        {Object.entries(THEMES).map(([id, x]) => (
          <button key={id} className={btn + (id === theme ? ' ring-2 ring-amber-400' : '')} onClick={() => setTheme(id)}>{x.label}</button>
        ))}
        <span className="text-lg">{t.deco}</span>
        <span className="ml-auto">ร้องไปแล้ว {sung} เพลง • รอในคิว {waiting} เพลง</span>
        <label className={btn}>
          📂 เปิดไฟล์
          <input type="file" accept="audio/*,video/*,.mkv" className="hidden"
            onChange={(e) => { open(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <button className={btn} onClick={onToggleLibrary}>{showLibrary ? 'ซ่อนคิว' : 'แสดงคิว'}</button>
        <a className={btn} href="/karaoke-key-extension.zip" download>🧩 ส่วนเสริมปรับคีย์ / ตัดร้อง (PC)</a>
      </div>
      {file && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center gap-3 p-4">
          <p className="text-white text-sm">{file.name}</p>
          <video src={file.url} controls autoPlay className="max-w-full max-h-[75vh] w-[900px]" />
          <button className={btn + ' text-white'} onClick={() => setFile(null)}>ปิด</button>
        </div>
      )}
    </>
  );
}
