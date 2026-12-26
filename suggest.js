// Search suggestions (uses YouTube's unofficial suggest endpoint)
export default async function handler(req, res) {
  const q = String(req.query?.q || '').trim().slice(0, 100);
  if (!q) return res.status(200).json({ suggestions: [] });
  try {
    const r = await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=th&ie=utf-8&oe=utf-8&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(5000) });
    const data = await r.json();
    res.setHeader('Cache-Control', 's-maxage=3600');
    return res.status(200).json({ suggestions: (data?.[1] || []).slice(0, 8) });
  } catch {
    return res.status(200).json({ suggestions: [] });
  }
}
