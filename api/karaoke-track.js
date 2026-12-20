function parseName(rawTitle, author = '') {
  let title = String(rawTitle || 'YouTube video')
    .replace(/\s*[\[(](?:official|audio|video|mv|karaoke|คาราโอเกะ)[^\])]*[\])]/gi, '')
    .trim();
  let artist = String(author || 'YouTube').replace(/ - Topic$/i, '').trim();
  const parts = title.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (parts) {
    artist = parts[1].trim();
    title = parts[2].trim();
  }
  return { title: title || rawTitle || 'YouTube video', artist };
}

function parseInitialData(html) {
  const markers = ['var ytInitialData = ', 'ytInitialData = '];
  for (const marker of markers) {
    const startAt = html.indexOf(marker);
    if (startAt < 0) continue;
    const start = html.indexOf('{', startAt + marker.length);
    if (start < 0) continue;
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (quoted) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === '"') quoted = false;
        continue;
      }
      if (c === '"') quoted = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const title = String(req.query?.title || '').trim();
  const artist = String(req.query?.artist || '').trim();
  const currentId = String(req.query?.id || '').trim();

  if (!title) {
    return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อเพลง' });
  }

  res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');

  try {
    const searchQuery = `${title} ${artist} คาราโอเกะ karaoke backing track instrumental`.trim();
    const scrapeRes = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!scrapeRes.ok) {
      return res.status(502).json({ success: false, message: 'ค้นหาดนตรีคาราโอเกะไม่สำเร็จ' });
    }

    const html = await scrapeRes.text();
    const data = parseInitialData(html);
    const contents =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.flatMap(
        (x) => x.itemSectionRenderer?.contents || []
      ) || [];

    const keywords = [
      'คาราโอเกะ',
      'karaoke',
      'backing track',
      'instrumental',
      'ดนตรี',
      'no vocal',
      'off vocal',
      'บรรเลง',
      'minus one',
    ];

    let bestMatch = null;
    let fallbackMatch = null;

    for (const item of contents) {
      const video = item.videoRenderer;
      if (!video?.videoId || video.videoId === currentId) continue;
      const vTitle = video.title?.runs?.map((x) => x.text).join('') || video.title?.simpleText || '';
      const authorName = video.ownerText?.runs?.map((x) => x.text).join('') || 'YouTube';
      const lower = `${vTitle} ${authorName}`.toLowerCase();

      if (!fallbackMatch) {
        fallbackMatch = { video, vTitle, authorName };
      }
      if (keywords.some((k) => lower.includes(k))) {
        bestMatch = { video, vTitle, authorName };
        break;
      }
    }

    const chosen = bestMatch || fallbackMatch;
    if (!chosen) {
      return res.status(200).json({
        success: false,
        message: 'ไม่พบคลิปดนตรีคาราโอเกะสำหรับเพลงนี้',
      });
    }

    const parsed = parseName(chosen.vTitle, chosen.authorName);
    return res.status(200).json({
      success: true,
      karaokeSong: {
        id: chosen.video.videoId,
        title: parsed.title || title,
        artist: parsed.artist || artist || 'Karaoke Version',
        rawTitle: chosen.vTitle || `${title} (Karaoke)`,
        channelTitle: chosen.authorName || 'Karaoke Channel',
        thumbnail:
          chosen.video.thumbnail?.thumbnails?.at(-1)?.url ||
          `https://img.youtube.com/vi/${chosen.video.videoId}/hqdefault.jpg`,
        durationFormatted: chosen.video.lengthText?.simpleText || '3:30',
        youtubeUrl: `https://www.youtube.com/watch?v=${chosen.video.videoId}`,
        isKaraokeVersion: true,
      },
    });
  } catch (err) {
    return res.status(502).json({
      success: false,
      message: 'ค้นหาดนตรีคาราโอเกะไม่สำเร็จชั่วคราว',
    });
  }
}
