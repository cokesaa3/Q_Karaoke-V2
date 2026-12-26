function extractYouTubeId(input) {
  const text = String(input || '').trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  try {
    const url = new URL(text);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || null;
    if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      const id = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|v)\/([\w-]{11})/)?.[1];
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    }
  } catch {}
  return null;
}
function parseName(rawTitle, author = '') {
  let title = String(rawTitle || 'YouTube video').replace(/\s*[\[(](?:official|audio|video|mv|karaoke|คาราโอเกะ)[^\])]*[\])]/gi, '').trim();
  let artist = String(author || 'YouTube').replace(/ - Topic$/i, '').trim();
  const parts = title.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (parts) { artist = parts[1].trim(); title = parts[2].trim(); }
  return { title: title || rawTitle || 'YouTube video', artist };
}
function parseInitialData(html) {
  const marker = 'ytInitialData = ';
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = html.indexOf('{', at + marker.length);
  if (start < 0) return null;
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed', results: [] });
  const query = String(req.query?.q || '').trim();
  if (!query) return res.status(200).json({ results: [] });
  const directId = extractYouTubeId(query);
  if (directId) {
    try {
      const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${directId}`)}&format=json`);
      if (response.ok) {
        const data = await response.json();
        const parsed = parseName(data.title, data.author_name);
        return res.status(200).json({ results: [{ id: directId, ...parsed, rawTitle: data.title, channelTitle: data.author_name || 'YouTube', thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${directId}/hqdefault.jpg`, durationFormatted: '3:30', youtubeUrl: `https://www.youtube.com/watch?v=${directId}`, isFromLink: true }] });
      }
    } catch {}
    return res.status(200).json({ results: [{ id: directId, title: `YouTube Video (${directId})`, artist: 'YouTube', channelTitle: 'Direct Link', thumbnail: `https://img.youtube.com/vi/${directId}/hqdefault.jpg`, durationFormatted: '3:30', youtubeUrl: `https://www.youtube.com/watch?v=${directId}`, isFromLink: true }] });
  }
  try {
    const response = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(req.query?.normal ? query : `${query} คาราโอเกะ karaoke`)}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8' }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return res.status(502).json({ error: `YouTube search returned ${response.status}`, results: [] });
    const data = parseInitialData(await response.text());
    const contents = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.flatMap(x => x.itemSectionRenderer?.contents || []) || [];
    const seen = new Set();
    const results = [];
    for (const item of contents) {
      const video = item.videoRenderer;
      if (!video?.videoId || seen.has(video.videoId)) continue;
      seen.add(video.videoId);
      const rawTitle = video.title?.runs?.map(x => x.text).join('') || video.title?.simpleText || '';
      const channel = video.ownerText?.runs?.map(x => x.text).join('') || '';
      results.push({ id: video.videoId, ...parseName(rawTitle, channel), rawTitle, channelTitle: channel, thumbnail: video.thumbnail?.thumbnails?.at(-1)?.url || `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`, durationFormatted: video.lengthText?.simpleText || '3:30', youtubeUrl: `https://www.youtube.com/watch?v=${video.videoId}`, isKaraokeVersion: /karaoke|คาราโอเกะ|backing track/i.test(rawTitle) });
      if (results.length >= 15) break;
    }
    return res.status(200).json({ results });
  } catch {
    return res.status(502).json({ error: 'YouTube search is temporarily unavailable', results: [] });
  }
}