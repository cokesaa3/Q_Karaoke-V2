import { readRoom } from './store.js';
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try { return res.status(200).json(await readRoom(req.query.roomId)); }
  catch (error) { console.error('Room read failed', error); return res.status(503).json({ error: 'Room storage unavailable' }); }
}

