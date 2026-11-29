import { Innertube } from 'youtubei.js';
import {
  applyApiSecurity,
  isValidChannelId,
  sanitizeQuery,
  sendSafeError,
} from '../_security.js';

let ytPromise = null;
async function getYT() {
  if (!ytPromise) {
    ytPromise = Innertube.create({
      gl: 'ID',
      hl: 'id',
      enable_session_cache: false,
    });
  }
  return ytPromise;
}

const toHighResUrl = (url) => {
  if (!url || typeof url !== 'string') return '';
  if (url.includes('googleusercontent.com')) {
    if (/=w\d+-h\d+/i.test(url)) return url.replace(/=w\d+-h\d+[^?#]*/i, '=w544-h544-l90-rj');
    if (/=s\d+/i.test(url)) return url.replace(/=s\d+[^?#]*/i, '=w544-h544-l90-rj');
    if (!url.includes('=')) return `${url}=w544-h544-l90-rj`;
  }
  if (url.includes('ytimg.com')) {
    const viMatch = url.match(/\/vi\/([a-zA-Z0-9_-]+)\//);
    if (viMatch) {
      return `https://i.ytimg.com/vi/${viMatch[1]}/hqdefault.jpg`;
    }
    return url.replace(/(hqdefault|mqdefault|sddefault|maxresdefault|default)\.jpg/i, 'hqdefault.jpg').split('?')[0];
  }
  if (url.includes('mzstatic.com')) {
    return url.replace(/\/\d+x\d+bb\./i, '/1000x1000bb.');
  }
  return url;
};

export default async function handler(req, res) {
  if (!applyApiSecurity(req, res)) return;

  try {
    const url = new URL(req.url, `http://${req.headers?.host || 'localhost'}`);
    const rawId = (url.searchParams.get('id') || req.query?.id || '').trim();
    const id = rawId && rawId.startsWith('UC') ? (isValidChannelId(rawId) ? rawId : '') : sanitizeQuery(rawId, 64);
    const name = sanitizeQuery(url.searchParams.get('name') || req.query?.name || '', 120);
    if (rawId && rawId.startsWith('UC') && !isValidChannelId(rawId)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Invalid channel ID' }));
    }
    if (!id && !name) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ error: 'Missing id or name' }));
    }

    const yt = await getYT();
    let topSongs = [];
    let headerBanner = '';
    let avatar = '';
    let artistName = name;

    if (id && id.startsWith('UC')) {
      try {
        const artistObj = await yt.music.getArtist(id);
        artistName = artistObj.header?.title?.text || artistObj.name || name;
        headerBanner = artistObj.header?.thumbnail?.contents?.[0]?.url || '';
        avatar = artistObj.header?.thumbnails?.[0]?.url || '';

        const shelf = artistObj.sections?.find(s => s.type === 'MusicShelf');
        if (shelf?.contents) {
          topSongs = shelf.contents.map(c => {
            let durationSec = 180;
            if (c.duration?.seconds) {
              durationSec = c.duration.seconds;
            } else if (c.duration?.text) {
              const parts = c.duration.text.split(':').map(Number);
              durationSec = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2];
            }
            return {
              id: c.id,
              videoId: c.id,
              title: c.title,
              artist: c.artists?.[0]?.name || artistName,
              artwork: c.thumbnails?.[c.thumbnails.length - 1]?.url || c.thumbnails?.[0]?.url || '',
              duration: durationSec,
            };
          });
        }
      } catch (err) {
        console.warn('Failed to get artist by ID, falling back to search:', err.message);
      }
    }

    // Fetch additional songs from artist search + Deezer live artist catalog (captures brand-new releases!)
    const [searchSongRes, dzRes] = await Promise.all([
      yt.music.search(artistName || name, { type: 'song' }).catch(() => ({})),
      fetch(`https://api.deezer.com/search?q=${encodeURIComponent(artistName || name)}&limit=20`)
        .then((r) => (r.ok ? r.json() : { data: [] }))
        .catch(() => ({ data: [] })),
    ]);
    const searchedSongsRaw = searchSongRes.songs?.contents || [];
    const searchedSongs = searchedSongsRaw.map(s => {
      let durationSec = 180;
      if (s.duration?.seconds) {
        durationSec = s.duration.seconds;
      } else if (s.duration?.text) {
        const parts = s.duration.text.split(':').map(Number);
        durationSec = parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      return {
        id: s.id,
        videoId: s.id,
        title: s.title,
        artist: s.artists?.[0]?.name || artistName,
        artwork: s.thumbnails?.[s.thumbnails.length - 1]?.url || s.thumbnails?.[0]?.url || '',
        duration: durationSec,
      };
    });

    const targetArtLower = (artistName || name || '').toLowerCase().trim();
    const dzSongs = (dzRes?.data || [])
      .filter((d) => d?.title && d?.artist?.name && d.artist.name.toLowerCase().includes(targetArtLower))
      .map((d) => ({
        id: `dz_${d.id}`,
        videoId: null,
        title: d.title,
        artist: d.artist.name,
        artwork: d.album?.cover_big || d.album?.cover_medium || '',
        duration: d.duration || 180,
      }));

    const seenIds = new Set();
    const seenTitles = new Set();
    const finalSongs = [];
    for (const s of [...topSongs, ...searchedSongs, ...dzSongs]) {
      const titleKey = (s.title || '').toLowerCase().replace(/\s*[\(\[](feat|ft)[^\)\]]*[\)\]]/gi, '').trim();
      if (!seenIds.has(s.id) && (!titleKey || !seenTitles.has(titleKey))) {
        seenIds.add(s.id);
        if (titleKey) seenTitles.add(titleKey);
        finalSongs.push(s);
      }
    }

    if (!avatar && finalSongs[0]?.artwork) {
      avatar = finalSongs[0].artwork;
    }
    if (!headerBanner) {
      headerBanner = avatar;
    }

    res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({
      artist: {
        id: id || 'art-' + encodeURIComponent(artistName),
        name: artistName,
        headerBanner,
        avatar,
        monthlyListeners: '4,9 jt pendengar bulanan',
        verified: true,
      },
      topSongs: finalSongs.slice(0, 5),
      allSongs: finalSongs,
    }));
  } catch (e) {
    return sendSafeError(res, 500, 'Gagal memuat profil artis', e);
  }
}
