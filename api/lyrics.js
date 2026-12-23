function parseYouTubeTitleAndArtist(rawTitle, author = '') {
  let title = String(rawTitle || '').trim();
  let artist = String(author || '')
    .replace(/ - Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/Official$/i, '')
    .trim();

  title = title
    .replace(/\s*[\[(](?:official|audio|video|mv|karaoke|คาราโอเกะ|lyrics|เนื้อเพลง|hd|4k)[^\])]*[\])]/gi, '')
    .trim();

  const parts = title.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (parts) {
    artist = parts[1].trim();
    title = parts[2].trim();
  }
  return { title: title || rawTitle || '', artist };
}

function cleanLyricsText(raw) {
  if (!raw) return '';
  let text = String(raw).replace(/```[a-z]*\n?/gi, '').replace(/```/g, '');
  text = text.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '');
  text = text.replace(/\[[A-G][b#]?(?:m|maj|min|dim|aug|sus)?[0-9]?(?:\/[A-G][b#]?)?\]/g, '');
  text = text.replace(/\[(ti|ar|al|by|offset|length|re|ve):[^\]]*\]/gi, '');

  const cleanedLines = [];
  let prevEmpty = false;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (!prevEmpty && cleanedLines.length > 0) {
        cleanedLines.push('');
        prevEmpty = true;
      }
    } else {
      if (/^(here are the lyrics|sure,|certainly,|เนื้อเพลง\s*:|lyrics\s*:|official lyrics)/i.test(trimmed)) {
        continue;
      }
      cleanedLines.push(trimmed);
      prevEmpty = false;
    }
  }
  return cleanedLines.join('\n').trim();
}

function extractParagraphs(cleanText) {
  if (!cleanText) return [];
  const parts = cleanText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 ? parts : [cleanText];
}

function normalizeCompareStr(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();
}

function calculateMatchScore(searchTitle, searchArtist, candidateTitle, candidateArtist) {
  const normSTitle = normalizeCompareStr(searchTitle);
  const normCTitle = normalizeCompareStr(candidateTitle);
  const normSArtist = normalizeCompareStr(searchArtist || '');
  const normCArtist = normalizeCompareStr(candidateArtist || '');

  if (!normSTitle || !normCTitle) return 0;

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

  if (titleScore < 0.35) return 0;
  if (!normSArtist) return titleScore * 100;

  let artistScore = 0;
  if (normCArtist === normSArtist) {
    artistScore = 1.0;
  } else if (normCArtist.includes(normSArtist) || normSArtist.includes(normCArtist)) {
    artistScore = 0.88;
  } else {
    const aWords = String(searchArtist || '').toLowerCase().split(/\s+/).filter(Boolean);
    const caWords = candidateArtist.toLowerCase().split(/\s+/).filter(Boolean);
    const matched = aWords.filter((w) => caWords.includes(w)).length;
    if (aWords.length > 0 && matched > 0) {
      artistScore = (matched / aWords.length) * 0.75;
    } else {
      artistScore = 0.25;
    }
  }

  return titleScore * 60 + artistScore * 40;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    let title = String(req.query?.title || '').trim();
    let artist = String(req.query?.artist || '').trim();
    const videoId = String(req.query?.videoId || '').trim();
    const isManual = req.query?.isManual === 'true';

    // Use CDN edge cache to avoid repeated upstream lookups (zero Blob usage)
    if (req.query?.refresh !== 'true' && !isManual) {
      res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    }

    if (
      !isManual &&
      videoId &&
      (!title || title.startsWith('http') || title.includes('เพลงจากลิงก์') || title.includes('YouTube Video'))
    ) {
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (oembedRes.ok) {
          const odata = await oembedRes.json();
          const parsed = parseYouTubeTitleAndArtist(odata.title || '', odata.author_name || '');
          if (!title || title.startsWith('http') || title.includes('YouTube Video')) {
            title = parsed.title;
          }
          if (!artist || artist === 'YouTube') {
            artist = parsed.artist;
          }
        }
      } catch {}
    }

    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }

    const cleanTitle = isManual
      ? title
      : title
          .replace(/\(Official.*?\)/gi, '')
          .replace(/\[Official.*?\]/gi, '')
          .replace(/\(ดนตรีคาราโอเกะ\)/gi, '')
          .split('|')[0]
          .replace(/คีย์\s*(ผู้ชาย|ผู้หญิง|ชาย|หญิง|ต่ำ|สูง)|ตัดเสียงร้อง|ต้นฉบับ|เพลงเต็ม|\p{Extended_Pictographic}/gu, '')
          .replace(/MV|Karaoke|คาราโอเกะ|ดนตรีเปล่า|Backing Track|Instrumental|เนื้อเพลง|Lyrics|4K|HD/gi, '')
          .trim();

    const cleanArtist = artist
      .replace(/ - Topic$/i, '')
      .replace(/VEVO$/i, '')
      .replace(/Official$/i, '')
      .trim();

    const candidates = [];

    // 1. LRCLIB search
    const urlsToTry = [
      cleanArtist
        ? `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`
        : null,
      `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}`,
      `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle + (cleanArtist ? ' ' + cleanArtist : ''))}`,
    ].filter(Boolean);

    for (const searchUrl of urlsToTry) {
      try {
        const lrcRes = await fetch(searchUrl, {
          headers: { 'User-Agent': 'Q-Karaoke-V2/1.0 (https://github.com/cokesaa3/Q_Karaoke-V2)' },
          signal: AbortSignal.timeout(7000),
        });
        if (lrcRes.ok) {
          const data = await lrcRes.json();
          if (Array.isArray(data)) {
            for (const item of data) {
              const raw = item.syncedLyrics || item.plainLyrics;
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
                    synced: item.syncedLyrics || '',
                    score: score + (item.syncedLyrics ? 5 : 0),
                  });
                }
              }
            }
          }
        }
      } catch {}
      if (candidates.some((c) => c.score >= 85)) break;
    }

    // 2. lyrics.ovh fallback (when artist is known and no high match yet)
    if (cleanArtist && !candidates.some((c) => c.score >= 85)) {
      try {
        const ovhRes = await fetch(
          `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`,
          {
            headers: { 'User-Agent': 'Q-Karaoke-V2/1.0' },
            signal: AbortSignal.timeout(6000),
          }
        );
        if (ovhRes.ok) {
          const ovhData = await ovhRes.json();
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
      } catch {}
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    if (best && best.score >= 35) {
      const cleaned = cleanLyricsText(best.rawLyrics);
      if (cleaned.length > 30) {
        const paragraphs = extractParagraphs(cleaned);
        return res.status(200).json({
          songId: videoId,
          title: best.title || cleanTitle,
          artist: best.artist || cleanArtist || 'ต้นฉบับ',
          plainText: cleaned,
          lyrics: cleaned,
          paragraphs,
          lines: cleaned
            .split('\n')
            .filter((l) => l.trim())
            .map((text, idx) => ({ time: idx, text: text.trim() })),
          source: best.sourceWebsite,
          synced: best.synced || '',
        });
      }
    }

    const notFoundText = 'ไม่พบเนื้อเพลง';
    return res.status(200).json({
      songId: videoId,
      title: cleanTitle,
      artist: cleanArtist || 'ไม่ระบุศิลปิน',
      plainText: notFoundText,
      lyrics: notFoundText,
      paragraphs: [notFoundText],
      lines: [{ time: 0, text: notFoundText }],
      source: 'not_found',
    });
  } catch (err) {
    const title = String(req.query?.title || 'Karaoke Song').trim();
    const fallbackText = 'ไม่พบเนื้อเพลง';
    return res.status(200).json({
      songId: String(req.query?.videoId || ''),
      title,
      plainText: fallbackText,
      lyrics: fallbackText,
      paragraphs: [fallbackText],
      lines: [{ time: 0, text: fallbackText }],
      source: 'not_found',
    });
  }
}
