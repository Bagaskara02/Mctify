import { computeSmartAutomixPreset } from './transitionEngine.js';
import { PUBLIC_FEATURED_PLAYLISTS, THROWBACK_2016_2018_PLAYLIST } from './curatedCatalog.js';

const STORAGE_KEYS = {
  PLAYLISTS: 'mcmusic_playlists_v2',
  LIKED_TRACKS: 'mcmusic_liked_tracks_v2',
  HISTORY: 'mcmusic_history_v2',
  SETTINGS: 'mcmusic_settings_v2',
  SKIPS: 'mcmusic_skips_v2',
  COMPLETES: 'mcmusic_completes_v2',
};

const MAX_DATA_IMAGE_URL_BYTES = 2.5 * 1024 * 1024;
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function sanitizeMediaUrl(url, fallback = '') {
  if (typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed.length <= MAX_DATA_IMAGE_URL_BYTES ? trimmed : fallback;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

const DEFAULT_PLAYLISTS = [
  {
    id: 'pl-favorites',
    name: 'Liked Songs',
    description: 'Your favorite tracks',
    cover: 'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&q=80&w=400',
    source: 'local',
    tracks: [],
    createdAt: Date.now(),
  },
  THROWBACK_2016_2018_PLAYLIST,
  {
    id: 'pl-chill-vibes',
    name: 'Late Night Chill',
    description: 'Mellow melodies, ambient beats, and soothing vocals',
    cover: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=400',
    source: 'curated',
    tracks: [],
    createdAt: Date.now() - 100000,
  },
];

const PUBLIC_FEATURED_IDS = new Set(PUBLIC_FEATURED_PLAYLISTS.map((p) => p.id));

function mergePublicFeaturedPlaylists(list) {
  const existing = Array.isArray(list) ? list : [];
  const nonPublic = existing.filter((p) => p && !PUBLIC_FEATURED_IDS.has(p.id));
  const featured = PUBLIC_FEATURED_PLAYLISTS.map((p) => ({
    ...p,
    tracks: Array.isArray(p.tracks) ? [...p.tracks] : [],
  }));
  const favIdx = nonPublic.findIndex((p) => p.id === 'pl-favorites');
  if (favIdx !== -1) {
    const fav = nonPublic.splice(favIdx, 1)[0];
    return [fav, ...featured, ...nonPublic];
  }
  return [...featured, ...nonPublic];
}

export const storageService = {
  getPlaylists() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.PLAYLISTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const normalized = parsed.map((pl) => {
            let cover = sanitizeMediaUrl(pl.cover || '', '');
            if (cover && (cover.includes('hqhq720.jpg') || cover.includes('hq720.jpg'))) {
              cover = cover.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg');
            }
            const tracks = Array.isArray(pl.tracks) ? pl.tracks.map((t) => {
              let art = sanitizeMediaUrl(t.artwork || '', '');
              if (art && (art.includes('hqhq720.jpg') || art.includes('hq720.jpg'))) {
                art = art.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg');
              } else if (!art && t.videoId) {
                art = `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`;
              }
              return { ...t, artwork: art };
            }) : [];
            if ((!cover || cover.includes('hq720.jpg')) && tracks.length > 0 && tracks[0].artwork) {
              cover = tracks[0].artwork;
            }
            return { ...pl, cover, tracks };
          });
          return mergePublicFeaturedPlaylists(normalized);
        }
        return mergePublicFeaturedPlaylists(parsed);
      }
      this.savePlaylists(DEFAULT_PLAYLISTS);
      return mergePublicFeaturedPlaylists(DEFAULT_PLAYLISTS);
    } catch {
      return mergePublicFeaturedPlaylists(DEFAULT_PLAYLISTS);
    }
  },

  savePlaylists(playlists) {
    try {
      localStorage.setItem(STORAGE_KEYS.PLAYLISTS, JSON.stringify(playlists));
    } catch (e) {
      console.error('Failed to save playlists to localStorage', e);
    }
  },

  addPlaylist(playlist) {
    const playlists = this.getPlaylists();
    const defaultCover = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&q=80&w=400';
    const plId = playlist.id || 'pl-' + Date.now();
    const newPlaylist = {
      id: plId,
      name: playlist.name || 'New Playlist',
      description: playlist.description || '',
      cover: sanitizeMediaUrl(playlist.cover || '', defaultCover) || defaultCover,
      source: playlist.source || 'custom',
      tracks: Array.isArray(playlist.tracks) ? playlist.tracks : [],
      createdAt: playlist.createdAt || Date.now(),
    };
    const existingIdx = playlists.findIndex(p => p.id === plId);
    if (existingIdx !== -1) {
      playlists[existingIdx] = { ...playlists[existingIdx], ...newPlaylist };
    } else {
      playlists.push(newPlaylist);
    }
    this.savePlaylists(playlists);
    return newPlaylist;
  },

  reorderPlaylistTracks(playlistId, newTracks) {
    const playlists = this.getPlaylists();
    const pl = playlists.find(p => p.id === playlistId);
    if (pl && Array.isArray(newTracks)) {
      pl.tracks = newTracks;
      this.savePlaylists(playlists);
    }
    return playlists;
  },

  deletePlaylist(playlistId) {
    if (PUBLIC_FEATURED_IDS.has(playlistId)) {
      return this.getPlaylists();
    }
    const playlists = this.getPlaylists().filter(p => p.id !== playlistId);
    this.savePlaylists(playlists);
    return this.getPlaylists();
  },

  updatePlaylist(playlistId, updates) {
    const safeUpdates = { ...updates };
    if (Object.prototype.hasOwnProperty.call(safeUpdates, 'cover')) {
      safeUpdates.cover = sanitizeMediaUrl(safeUpdates.cover, '');
    }
    const playlists = this.getPlaylists().map(p => {
      if (p.id === playlistId) {
        return { ...p, ...safeUpdates, cover: safeUpdates.cover || p.cover };
      }
      return p;
    });
    this.savePlaylists(playlists);
    return playlists;
  },

  addTrackToPlaylist(playlistId, track) {
    const playlists = this.getPlaylists();
    const pl = playlists.find(p => p.id === playlistId);
    if (pl) {
      if (!pl.tracks.some(t => t.id === track.id)) {
        pl.tracks.push(track);
        this.savePlaylists(playlists);
      }
    }
    return playlists;
  },

  removeTrackFromPlaylist(playlistId, trackId) {
    const playlists = this.getPlaylists();
    const pl = playlists.find(p => p.id === playlistId);
    if (pl) {
      pl.tracks = pl.tracks.filter(t => t.id !== trackId);
      this.savePlaylists(playlists);
    }
    return playlists;
  },

  getLikedTracks() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LIKED_TRACKS);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((t) => {
          let art = sanitizeMediaUrl(t.artwork || '', '');
          if (art && (art.includes('hqhq720.jpg') || art.includes('hq720.jpg'))) {
            art = art.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg');
          } else if (!art && t.videoId) {
            art = `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`;
          }
          return { ...t, artwork: art };
        });
      }
      return [];
    } catch {
      return [];
    }
  },

  toggleLikeTrack(track) {
    const liked = this.getLikedTracks();
    const exists = liked.some(t => t.id === track.id);
    let updated;
    if (exists) {
      updated = liked.filter(t => t.id !== track.id);
    } else {
      updated = [track, ...liked];
    }
    try {
      localStorage.setItem(STORAGE_KEYS.LIKED_TRACKS, JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }
    return updated;
  },

  saveLikedTracks(tracks) {
    try {
      localStorage.setItem(STORAGE_KEYS.LIKED_TRACKS, JSON.stringify(tracks));
    } catch (e) {
      console.error('Failed to save liked tracks', e);
    }
    return tracks;
  },

  getPlayCounts() {
    try {
      const saved = localStorage.getItem('mcmusic_play_counts_v2');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  },

  getHistory() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HISTORY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  },

  addToHistory(track) {
    if (!track || !track.id) return;
    const history = this.getHistory().filter(t => t.id !== track.id);
    const updated = [track, ...history].slice(0, 50);
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }

    // Increment play count
    try {
      const counts = this.getPlayCounts();
      const current = counts[track.id] || { count: 0, track, lastPlayed: 0 };
      counts[track.id] = {
        count: (current.count || 0) + 1,
        track,
        lastPlayed: Date.now(),
      };
      localStorage.setItem('mcmusic_play_counts_v2', JSON.stringify(counts));
    } catch (e) {
      console.error(e);
    }
  },

  recordListeningSeconds(track, deltaSeconds = 5) {
    if (!track || !track.id || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const year = String(new Date().getFullYear());
    try {
      const raw = localStorage.getItem('mcmusic_wrapped_stats_v1');
      const allYears = raw ? JSON.parse(raw) : {};
      const data = allYears[year] || { totalSeconds: 0, trackSeconds: {}, artistSeconds: {}, hourBuckets: {} };
      data.totalSeconds = (data.totalSeconds || 0) + deltaSeconds;
      data.trackSeconds[track.id] = (data.trackSeconds[track.id] || 0) + deltaSeconds;
      const artistName = (track.artist || 'Unknown Artist').split(',')[0].trim();
      if (artistName) {
        data.artistSeconds[artistName] = (data.artistSeconds[artistName] || 0) + deltaSeconds;
      }
      const hour = String(new Date().getHours());
      data.hourBuckets[hour] = (data.hourBuckets[hour] || 0) + deltaSeconds;
      allYears[year] = data;
      localStorage.setItem('mcmusic_wrapped_stats_v1', JSON.stringify(allYears));
    } catch (e) {
      console.error('Failed to record listening seconds', e);
    }
  },

  getWrappedStats(year = new Date().getFullYear()) {
    const yearKey = String(year);
    const counts = this.getPlayCounts();
    const history = this.getHistory();
    const liked = this.getLikedTracks();
    const playlists = this.getPlaylists();
    let yearData = { totalSeconds: 0, trackSeconds: {}, artistSeconds: {}, hourBuckets: {} };
    try {
      const raw = localStorage.getItem('mcmusic_wrapped_stats_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      if (parsed && parsed[yearKey]) yearData = parsed[yearKey];
    } catch { /* ignore */ }

    const songMap = new Map();
    for (const [id, entry] of Object.entries(counts)) {
      if (!entry?.track) continue;
      const secs = yearData.trackSeconds?.[id] || (entry.count || 1) * (entry.track.duration || 180);
      songMap.set(id, {
        ...entry.track,
        id,
        plays: entry.count || 1,
        seconds: secs,
      });
    }
    for (const t of [...history, ...liked]) {
      if (t?.id && !songMap.has(t.id)) {
        const secs = yearData.trackSeconds?.[t.id] || (t.duration || 180);
        songMap.set(t.id, { ...t, plays: 1, seconds: secs });
      }
    }
    if (songMap.size < 5) {
      for (const pl of playlists) {
        if (pl.isPublicFeatured || pl.source === 'public' || pl.source === 'curated') continue;
        for (const t of pl.tracks || []) {
          if (t?.id && !songMap.has(t.id)) {
            songMap.set(t.id, { ...t, plays: 1, seconds: t.duration || 180 });
          }
          if (songMap.size >= 15) break;
        }
        if (songMap.size >= 15) break;
      }
    }

    const topSongs = Array.from(songMap.values())
      .sort((a, b) => ((b.plays || 1) - (a.plays || 1)) || ((b.seconds || 0) - (a.seconds || 0)))
      .slice(0, 5);

    const artistMap = new Map();
    for (const s of songMap.values()) {
      const artistName = (s.artist || 'Unknown Artist').split(/,|feat\.|ft\.|&/i)[0].trim();
      if (!artistName) continue;
      const key = artistName.toLowerCase();
      const prev = artistMap.get(key) || { name: artistName, plays: 0, seconds: 0, artwork: s.artwork, topSong: s };
      const isBetterSong = (s.plays || 1) > (prev.topSong?.plays || 1) || ((s.plays || 1) === (prev.topSong?.plays || 1) && (s.seconds || 0) > (prev.topSong?.seconds || 0));
      artistMap.set(key, {
        name: prev.name,
        plays: prev.plays + (s.plays || 1),
        seconds: prev.seconds + (yearData.artistSeconds?.[artistName] || s.seconds || 180),
        artwork: prev.artwork || s.artwork,
        topSong: isBetterSong ? s : prev.topSong,
      });
    }

    const topArtists = Array.from(artistMap.values())
      .sort((a, b) => ((b.plays || 1) - (a.plays || 1)) || ((b.seconds || 0) - (a.seconds || 0)))
      .slice(0, 5);

    const estimatedFromSongs = Array.from(songMap.values()).reduce((sum, s) => sum + (s.seconds || 0), 0);
    const totalSeconds = Math.max(yearData.totalSeconds || 0, estimatedFromSongs);
    const totalMinutes = Math.max(0, Math.round(totalSeconds / 60));
    const totalSongsPlayed = Array.from(songMap.values()).reduce((sum, s) => sum + (s.plays || 1), 0);

    // Determine listening personality, peak hours, time-of-day breakdown, genres, evolution, listening age & sound town
    let peakHour = 21;
    let peakVal = -1;
    const quadrantTotals = { Pagi: 0, Siang: 0, Sore: 0, Malam: 0 };
    for (const [h, v] of Object.entries(yearData.hourBuckets || {})) {
      const hr = Number(h);
      const val = Number(v) || 0;
      if (val > peakVal) { peakVal = val; peakHour = hr; }
      if (hr >= 5 && hr < 11) quadrantTotals.Pagi += val;
      else if (hr >= 11 && hr < 15) quadrantTotals.Siang += val;
      else if (hr >= 15 && hr < 19) quadrantTotals.Sore += val;
      else quadrantTotals.Malam += val;
    }

    const allTracksList = Array.from(songMap.values());
    const genreCounts = new Map();
    const classifyGenre = (t) => {
      const text = `${t.title || ''} ${t.artist || ''} ${t.album || ''}`.toLowerCase();
      if (/edm|remix|chainsmokers|marshmello|calvin|zedd|avicii|alan walker|martin garrix|cheat codes|major lazer|dj/.test(text)) return 'Electronic & EDM';
      if (/tenxi|naykilla|jemsii|tulus|hivi|sheila|mahalini|tiara|lyodra|denny|ndarboy|bernadya|hindia|feast|juicy luicy/.test(text)) return 'Indo Pop & Hip-Hop';
      if (/weeknd|frank ocean|sza|brent|daniel caesar|bruno mars|r&b|khalid|givēon/.test(text)) return 'R&B & Soul';
      if (/bts|blackpink|newjeans|aespa|ive|stray kids|twice|jin|jennie|jungkook|seventeen/.test(text)) return 'K-Pop';
      if (/kendrick|drake|travis|kanye|mac miller|playboi|hip hop|rap|future/.test(text)) return 'Hip-Hop & Rap';
      if (/coldplay|radiohead|arctic|tame impala|keshi|joji|niki|clairo|indie/.test(text)) return 'Indie & Alternative';
      return 'Pop Hits';
    };

    for (const s of allTracksList) {
      const g = classifyGenre(s);
      genreCounts.set(g, (genreCounts.get(g) || 0) + (s.plays || 1));
    }
    const topGenres = Array.from(genreCounts.entries())
      .map(([name, score]) => ({ name, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    if (topGenres.length === 0) {
      topGenres.push({ name: 'Pop Hits', score: 1 });
    }

    const primaryGenre = topGenres[0].name;
    const secondaryGenre = topGenres[1]?.name || primaryGenre;

    // 3-phase Music Evolution across the year
    const musicEvolution = [
      {
        season: 'Awal Tahun',
        phase: `${primaryGenre} Energy`,
        artist: topArtists[0]?.name || 'Artis Favoritmu',
        song: topSongs[0] || null,
        color: '#CDF564',
      },
      {
        season: 'Pertengahan Tahun',
        phase: `${secondaryGenre} Vibes`,
        artist: topArtists[1]?.name || topArtists[0]?.name || 'Artis Pilihan',
        song: topSongs[1] || topSongs[0] || null,
        color: '#FF7AD9',
      },
      {
        season: 'Akhir Tahun',
        phase: peakHour >= 19 || peakHour < 5 ? 'Late Night Replay' : 'Daily Anthem Mode',
        artist: topArtists[2]?.name || topArtists[0]?.name || 'Top Rotation',
        song: topSongs[2] || topSongs[0] || null,
        color: '#A1A2F7',
      },
    ];

    // Listening Age estimate based on primary genre & artist mix
    let listeningAge = 23;
    if (primaryGenre === 'Electronic & EDM') listeningAge = 22;
    else if (primaryGenre === 'Indo Pop & Hip-Hop') listeningAge = 20;
    else if (primaryGenre === 'K-Pop') listeningAge = 19;
    else if (primaryGenre === 'R&B & Soul') listeningAge = 25;
    else if (primaryGenre === 'Indie & Alternative') listeningAge = 24;

    // Sound Town match based on genre & artist profile
    const soundTownMap = {
      'Indo Pop & Hip-Hop': { city: 'Jakarta Selatan', country: 'Indonesia', reason: 'Banyak pendengar di sini juga memutar lagu-lagu lokal & hip-hop favoritmu.' },
      'Electronic & EDM': { city: 'Amsterdam', country: 'Belanda', reason: 'Pusat festival elektronik & anthem EDM yang mendominasi playlist-mu.' },
      'R&B & Soul': { city: 'Los Angeles', country: 'Amerika Serikat', reason: 'Vibe R&B malam dan pop modern kamu sangat cocok dengan kota ini.' },
      'K-Pop': { city: 'Seoul', country: 'Korea Selatan', reason: 'Selera musikmu sejalan dengan jutaan pendengar chart K-Pop di Seoul.' },
      'Hip-Hop & Rap': { city: 'Atlanta', country: 'Amerika Serikat', reason: 'Beat hip-hop & rap di rotasi kamu paling kuat bergema di sini.' },
      'Indie & Alternative': { city: 'London', country: 'Inggris', reason: 'Kombinasi indie, alt-pop, dan dream-pop kamu identik dengan skena London.' },
      'Pop Hits': { city: 'Tokyo', country: 'Jepang', reason: 'Selera pop global & rilisan terbaru kamu paling banyak diputar di kota ini.' },
    };
    const soundTown = soundTownMap[primaryGenre] || soundTownMap['Pop Hits'];

    const topArtistSharePercent = totalSongsPlayed > 0 && topArtists[0]
      ? Math.min(99, Math.max(5, Math.round((topArtists[0].plays / totalSongsPlayed) * 100)))
      : 28;

    // Top Albums aggregation
    const albumMap = new Map();
    for (const s of allTracksList) {
      const albName = (s.album && s.album !== 'Single') ? s.album : `${s.title || 'Single'} - Single`;
      const key = albName.toLowerCase();
      const prev = albumMap.get(key) || { name: albName, artist: s.artist || 'Unknown', plays: 0, artwork: s.artwork };
      albumMap.set(key, {
        name: prev.name,
        artist: prev.artist,
        plays: prev.plays + (s.plays || 1),
        artwork: prev.artwork || s.artwork,
      });
    }
    const topAlbums = Array.from(albumMap.values())
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5);

    // Sound Status & Audio Twin (2026 Kapwing templates)
    const soundStatus = topArtists[0] && topArtists[0].plays >= 10
      ? { status: 'In A Committed Replay', detail: `Setia memutar ${topArtists[0].name} (${topArtistSharePercent}% dari total putaranmu).` }
      : { status: 'Exploring All Vibes', detail: `Menjelajahi ${artistMap.size} artis berbeda sepanjang ${yearKey}.` };

    const audioTwin = {
      name: topArtists[1]?.name || topArtists[0]?.name || 'The Weeknd',
      matchPercent: Math.min(98, 76 + (topGenres.length * 4)),
      sharedGenre: primaryGenre,
      artwork: topArtists[1]?.artwork || topArtists[0]?.artwork || '',
    };

    let personality = {
      title: 'The Midnight Curator',
      subtitle: 'Kamu paling hidup saat lampu meredup, memutar lagu favorit hingga larut.',
      aura: 'Indigo & Periwinkle Aura',
    };
    if (artistMap.size >= 8) {
      personality = {
        title: 'The Sonic Explorer',
        subtitle: 'Selalu berburu rilisan baru dan melintasi berbagai genre tanpa batas.',
        aura: 'Iridescent Lime & Violet Aura',
      };
    } else if (peakHour >= 5 && peakHour < 12) {
      personality = {
        title: 'The Morning Ritualist',
        subtitle: 'Hari-harimu selalu dimulai dengan playlist pilihan sejak pagi.',
        aura: 'Warm Amber & Mint Aura',
      };
    } else if (topArtists[0] && topArtists[0].plays >= 5) {
      personality = {
        title: 'The Loyal Devotee',
        subtitle: `Setia memutar ${topArtists[0].name} berulang kali tanpa bosan.`,
        aura: 'Electric Lavender Aura',
      };
    }

    return {
      year: Number(yearKey),
      hasRealData: topSongs.length > 0,
      totalMinutes,
      totalSongsPlayed,
      uniqueArtistsCount: artistMap.size,
      peakHour,
      quadrantTotals,
      topGenres,
      musicEvolution,
      listeningAge,
      soundTown,
      topArtistSharePercent,
      topAlbums,
      soundStatus,
      audioTwin,
      topSongs,
      topArtists,
      personality,
    };
  },

  getSkips() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SKIPS);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  },

  getCompletes() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.COMPLETES);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  },

  /**
   * Negative Feedback: Records user skip or queue jump
   * Early skips down-weight the track and artist so they are not recommended again.
   */
  recordTrackSkip(track, listenedSec = 0, duration = 0) {
    if (!track || !track.title) return;
    const cleanT = (track.title || '').toLowerCase().trim();
    const cleanA = (track.artist || '').toLowerCase().trim();
    const trackKey = `${cleanT}:::${cleanA}`;
    const idKey = track.id ? String(track.id) : trackKey;

    try {
      const skips = this.getSkips();
      const current = skips[trackKey] || skips[idKey] || {
        trackKey,
        id: track.id,
        title: track.title,
        artist: track.artist,
        genre: track.genre || '',
        count: 0,
        lastSkippedAt: 0,
      };

      current.count = (current.count || 0) + 1;
      current.lastSkippedAt = Date.now();
      current.title = track.title;
      current.artist = track.artist;
      current.genre = track.genre || current.genre || '';
      current.lastDuration = duration;
      current.lastListenedSec = listenedSec;

      skips[trackKey] = current;
      if (track.id) skips[track.id] = current;
      localStorage.setItem(STORAGE_KEYS.SKIPS, JSON.stringify(skips));
    } catch (e) {
      console.warn('recordTrackSkip error:', e);
    }
  },

  /**
   * Positive Feedback: Records full or engaged listen
   * Rewards track affinity and cancels negative skip penalties on artist.
   */
  recordTrackComplete(track) {
    if (!track || !track.title) return;
    const cleanT = (track.title || '').toLowerCase().trim();
    const cleanA = (track.artist || '').toLowerCase().trim();
    const trackKey = `${cleanT}:::${cleanA}`;
    const idKey = track.id ? String(track.id) : trackKey;

    try {
      const completes = this.getCompletes();
      const current = completes[trackKey] || completes[idKey] || {
        trackKey,
        id: track.id,
        title: track.title,
        artist: track.artist,
        count: 0,
        lastCompletedAt: 0,
      };

      current.count = (current.count || 0) + 1;
      current.lastCompletedAt = Date.now();
      completes[trackKey] = current;
      if (track.id) completes[track.id] = current;
      localStorage.setItem(STORAGE_KEYS.COMPLETES, JSON.stringify(completes));
    } catch (e) {
      console.warn('recordTrackComplete error:', e);
    }
  },

  /**
   * Returns a unified set of excluded track keys (recently played + skipped)
   * to guarantee zero immediate repetition across consecutive randomize cycles.
   */
  getRecentExclusionKeys(historyLimit = 6) {
    const exclusions = new Set();
    try {
      const history = this.getHistory() || [];
      // Only exclude immediate recent history (last 5-6 tracks) so queue doesn't repeat back-to-back
      for (const t of history.slice(0, historyLimit)) {
        if (t?.id) exclusions.add(String(t.id));
        if (t?.title && t?.artist) {
          const tClean = (t.title || '').toLowerCase().trim();
          const aClean = (t.artist || '').toLowerCase().trim();
          exclusions.add(`${tClean}:::${aClean}`);
        }
      }

      const skips = this.getSkips();
      const cutoff = Date.now() - (6 * 60 * 60 * 1000); // 6 hours
      for (const item of Object.values(skips)) {
        if (!item || typeof item !== 'object') continue;
        if (item.lastSkippedAt && item.lastSkippedAt < cutoff) continue;
        if (item.id) exclusions.add(String(item.id));
        if (item.title && item.artist) {
          const tClean = (item.title || '').toLowerCase().trim();
          const aClean = (item.artist || '').toLowerCase().trim();
          exclusions.add(`${tClean}:::${aClean}`);
        }
      }
    } catch {}
    return exclusions;
  },

  /**
   * Get dynamic taste profile based on history, play counts, liked songs, and skip learning
   * Analyzes most played artists, genres, skipped tracks, and penalized artists.
   */
  getTasteProfile() {
    try {
      const history = this.getHistory() || [];
      const liked = this.getLikedTracks() || [];
      const playCounts = this.getPlayCounts() || {};
      const skips = this.getSkips() || {};
      const completes = this.getCompletes() || {};
      const combined = [...liked, ...history];

      // Calculate skipped track keys & artist penalties
      const skippedTrackKeys = new Set();
      const penalizedArtists = {}; // artist -> penalty score
      const skipCutoff = Date.now() - (72 * 60 * 60 * 1000); // 3 days

      for (const item of Object.values(skips)) {
        if (!item || typeof item !== 'object') continue;
        if (item.count >= 1 && (!item.lastSkippedAt || item.lastSkippedAt > skipCutoff)) {
          if (item.id) skippedTrackKeys.add(String(item.id));
          if (item.title) {
            const cleanT = (item.title || '').toLowerCase().trim();
            skippedTrackKeys.add(cleanT);
            if (item.artist) {
              const artKey = (item.artist || '').toLowerCase().trim();
              skippedTrackKeys.add(`${cleanT}:::${artKey}`);
              penalizedArtists[artKey] = (penalizedArtists[artKey] || 0) + (Number(item.count) || 1);
            }
          }
        }
      }

      // Offset penalties for artists where user also completed tracks
      for (const item of Object.values(completes)) {
        if (!item || typeof item !== 'object') continue;
        if (item.artist) {
          const artKey = (item.artist || '').toLowerCase().trim();
          if (penalizedArtists[artKey]) {
            penalizedArtists[artKey] = Math.max(0, penalizedArtists[artKey] - (Number(item.count) || 1));
          }
        }
      }

      if (combined.length === 0 && Object.keys(playCounts).length === 0) {
        return {
          topArtists: [],
          topGenres: [],
          mostPlayedTracks: [],
          lastPlayedTrack: null,
          recentTracks: [],
          likedTracks: [],
          skippedTrackKeys,
          penalizedArtists,
          hasHistory: false,
        };
      }

      const artistCounts = {};
      const genreCounts = {};

      // Calculate artist counts from playCounts with weighted counts
      for (const item of Object.values(playCounts)) {
        if (!item || typeof item !== 'object') continue;
        const count = Number(item.count) || 1;
        if (item.track?.artist) {
          artistCounts[item.track.artist] = (artistCounts[item.track.artist] || 0) + count;
        }
        if (item.track?.genre) {
          genreCounts[item.track.genre] = (genreCounts[item.track.genre] || 0) + count;
        }
      }

      // Factor in liked tracks (bonus 3 points for favorite artists)
      for (const t of liked) {
        if (t?.artist) {
          artistCounts[t.artist] = (artistCounts[t.artist] || 0) + 3;
        }
        if (t?.genre) {
          genreCounts[t.genre] = (genreCounts[t.genre] || 0) + 3;
        }
      }

      // Factor in recent history
      for (const t of history) {
        if (t?.artist && !artistCounts[t.artist]) {
          artistCounts[t.artist] = 1;
        }
      }

      // Subtract negative skip penalties from artist affinity
      for (const [art, count] of Object.entries(artistCounts)) {
        const pen = penalizedArtists[art.toLowerCase()] || 0;
        artistCounts[art] = Math.max(0, count - pen * 2);
      }

      const topArtists = Object.entries(artistCounts)
        .filter(([, score]) => score > 0)
        .sort((a, b) => b[1] - a[1])
        .map(entry => entry[0]);

      const topGenres = Object.entries(genreCounts)
        .sort((a, b) => b[1] - a[1])
        .map(entry => entry[0]);

      // Top played tracks sorted by play count, excluding explicitly skipped tracks
      const topPlayedTracks = Object.values(playCounts)
        .filter(item => item && typeof item === 'object' && item.track)
        .filter(item => {
          const t = item.track;
          const idStr = String(t.id || '');
          const cleanT = (t.title || '').toLowerCase().trim();
          const key = `${cleanT}:::${(t.artist || '').toLowerCase().trim()}`;
          return !skippedTrackKeys.has(idStr) && !skippedTrackKeys.has(cleanT) && !skippedTrackKeys.has(key);
        })
        .sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0))
        .map(item => item.track)
        .filter(Boolean);

      return {
        topArtists,
        topGenres,
        mostPlayedTracks: topPlayedTracks.slice(0, 10),
        lastPlayedTrack: history[0] || null,
        recentTracks: history.slice(0, 8),
        likedTracks: liked.slice(0, 8),
        skippedTrackKeys,
        penalizedArtists,
        hasHistory: history.length > 0 || liked.length > 0 || topPlayedTracks.length > 0,
      };
    } catch (e) {
      console.warn('getTasteProfile fallback:', e);
      return null;
    }
  },

  getSettings() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      return saved ? JSON.parse(saved) : { fontSize: 'large', syncOffset: 0, autoScroll: true };
    } catch {
      return { fontSize: 'large', syncOffset: 0, autoScroll: true };
    }
  },

  saveSettings(settings) {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error(e);
    }
  },

  getRecentSearches() {
    try {
      const saved = localStorage.getItem('mctify_recent_searches_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  },

  addRecentSearch(item) {
    if (!item || !item.query || !item.query.trim()) return [];
    const trimmed = item.query.trim();
    const type = item.type || 'query';
    try {
      const current = this.getRecentSearches().filter(
        (x) => !((x.query || '').toLowerCase() === trimmed.toLowerCase() && (x.type || 'query') === type)
      );
      const updated = [
        {
          query: trimmed,
          title: item.title || trimmed,
          subtitle: item.subtitle || 'Pencarian',
          artwork: item.artwork || '',
          type,
        },
        ...current,
      ].slice(0, 14);
      localStorage.setItem('mctify_recent_searches_v1', JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  removeRecentSearch(query, type) {
    try {
      const updated = this.getRecentSearches().filter(
        (x) => !((x.query || '').toLowerCase() === (query || '').toLowerCase() && (!type || x.type === type))
      );
      localStorage.setItem('mctify_recent_searches_v1', JSON.stringify(updated));
      return updated;
    } catch {
      return [];
    }
  },

  clearRecentSearches() {
    try {
      localStorage.removeItem('mctify_recent_searches_v1');
      return [];
    } catch {
      return [];
    }
  },

  getTransitionSettings() {
    const defaults = {
      bars: '2 bars',
      durationSec: 5.5,
      volume: 'crossfade',
      eq: 'none',
      effect: 'none',
      tempoSync: false,
      outroOffsetSec: 0,
      introOffsetSec: 0,
      enabled: true,
    };
    try {
      const saved = localStorage.getItem('mcmusic_transition_settings_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.volume === 'mashup') {
          parsed.volume = 'crossfade';
        }
        // GLOBAL settings must NEVER contain song-specific timestamps (e.g. 154, 152.5, 34.0)
        delete parsed.activeOutroSec;
        delete parsed.targetOutroSec;
        delete parsed.introOffsetSec;
        try {
          localStorage.setItem('mcmusic_transition_settings_v1', JSON.stringify(parsed));
        } catch (_) {}
        return {
          ...defaults,
          ...parsed,
          activeOutroSec: null,
          targetOutroSec: null,
          introOffsetSec: 0,
        };
      }
      return defaults;
    } catch {
      return defaults;
    }
  },

  saveTransitionSettings(settings) {
    try {
      const current = this.getTransitionSettings();
      const merged = { ...current, ...settings };
      delete merged.activeOutroSec;
      delete merged.targetOutroSec;
      delete merged.introOffsetSec;
      localStorage.setItem('mcmusic_transition_settings_v1', JSON.stringify(merged));
      return merged;
    } catch (e) {
      console.error('Failed to save transition settings', e);
      return settings;
    }
  },

  _makeTransitionPairKey(outgoingTrack, incomingTrack) {
    const keyOf = (t) => {
      if (!t) return '';
      if (t.videoId) return `vid:${t.videoId}`;
      if (t.id) return `id:${t.id}`;
      return `ta:${String(t.title || '').toLowerCase().trim()}__${String(t.artist || '').toLowerCase().trim()}`;
    };
    const k1 = keyOf(outgoingTrack);
    const k2 = keyOf(incomingTrack);
    return k1 && k2 ? `${k1}>>>${k2}` : '';
  },

  getTransitionForPair(outgoingTrack, incomingTrack) {
    const base = this.getTransitionSettings();
    const pairKey = this._makeTransitionPairKey(outgoingTrack, incomingTrack);

    const isAintInLaToCloseToMe =
      Boolean(outgoingTrack && incomingTrack) &&
      /ain'?t in la/i.test(outgoingTrack?.title || '') &&
      /close to me/i.test(incomingTrack?.title || '');

    if (pairKey) {
      try {
        const raw = localStorage.getItem('mcmusic_transition_pairs_v1');
        if (raw) {
          const map = JSON.parse(raw);
          if (map && typeof map === 'object' && map[pairKey]) {
            const saved = map[pairKey];
            // Auto-upgrade if cached setting is an outdated blueprint (e.g. 8 bars or missing 2:32.5/0:34 cues)
            if (
              isAintInLaToCloseToMe &&
              (saved.bars !== '16 bars' ||
                Number(saved.introOffsetSec) !== 34.0 ||
                Number(saved.activeOutroSec) !== 152.5)
            ) {
              const smart = computeSmartAutomixPreset(outgoingTrack, incomingTrack);
              if (smart) {
                map[pairKey] = { ...saved, ...smart, isCustomPair: false };
                try {
                  localStorage.setItem('mcmusic_transition_pairs_v1', JSON.stringify(map));
                } catch (_) {}
                return { ...base, ...smart, isCustomPair: false, isSmartPreset: true };
              }
            }
            if (!isAintInLaToCloseToMe) {
              return {
                ...base,
                ...saved,
                activeOutroSec: null,
                targetOutroSec: null,
                introOffsetSec: 0,
                volume: saved?.volume === 'mashup' ? 'crossfade' : (saved?.volume || 'crossfade'),
                eq: saved?.eq === 'bass_swap' ? 'none' : (saved?.eq || 'none'),
                effect: saved?.effect === 'high_pass' ? 'none' : (saved?.effect || 'none'),
                isCustomPair: true,
              };
            }
            return { ...base, ...saved, isCustomPair: true };
          }
        }
      } catch (_) {}
    }

    // Curated blueprint strictly for Ain't In LA -> Close To Me; all other tracks use classic fade
    if (isAintInLaToCloseToMe) {
      try {
        const smart = computeSmartAutomixPreset(outgoingTrack, incomingTrack);
        if (smart) {
          return {
            ...base,
            ...smart,
            isCustomPair: false,
            isSmartPreset: true,
          };
        }
      } catch (_) {}
    }

    return base;
  },

  saveTransitionForPair(outgoingTrack, incomingTrack, settings) {
    const isAintInLaToCloseToMe =
      Boolean(outgoingTrack && incomingTrack) &&
      /ain'?t in la/i.test(outgoingTrack?.title || '') &&
      /close to me/i.test(incomingTrack?.title || '');

    const cleanSettings = {
      bars: isAintInLaToCloseToMe ? (settings.bars || '16 bars') : (settings.bars || '2 bars'),
      durationSec: Number(settings.durationSec) || 5.5,
      volume: isAintInLaToCloseToMe
        ? (settings.volume || 'mashup')
        : (settings.volume === 'mashup' ? 'crossfade' : (settings.volume || 'crossfade')),
      eq: isAintInLaToCloseToMe
        ? (settings.eq || 'bass_swap')
        : (settings.eq === 'bass_swap' ? 'none' : (settings.eq || 'none')),
      effect: isAintInLaToCloseToMe
        ? (settings.effect || 'high_pass')
        : (settings.effect === 'high_pass' ? 'none' : (settings.effect || 'none')),
      tempoSync: isAintInLaToCloseToMe ? true : (settings.tempoSync !== false),
      outroOffsetSec: Number(settings.outroOffsetSec) || 0,
      introOffsetSec: isAintInLaToCloseToMe ? 34.0 : 0,
      activeOutroSec: isAintInLaToCloseToMe ? 152.5 : null,
      targetOutroSec: isAintInLaToCloseToMe ? 152.5 : null,
      enabled: settings.enabled !== false,
      updatedAt: Date.now(),
    };
    if (!isAintInLaToCloseToMe) {
      this.saveTransitionSettings({
        bars: cleanSettings.bars,
        durationSec: cleanSettings.durationSec,
        volume: cleanSettings.volume,
        eq: cleanSettings.eq,
        effect: cleanSettings.effect,
        tempoSync: cleanSettings.tempoSync,
        enabled: cleanSettings.enabled,
      });
    }
    const pairKey = this._makeTransitionPairKey(outgoingTrack, incomingTrack);
    if (!pairKey) return cleanSettings;
    try {
      const raw = localStorage.getItem('mcmusic_transition_pairs_v1');
      const map = raw ? JSON.parse(raw) : {};
      map[pairKey] = cleanSettings;
      // Keep most recent 100 custom track-pair transitions
      const keys = Object.keys(map);
      if (keys.length > 100) {
        keys
          .sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0))
          .slice(0, keys.length - 100)
          .forEach((k) => delete map[k]);
      }
      localStorage.setItem('mcmusic_transition_pairs_v1', JSON.stringify(map));
    } catch (_) {}
    return cleanSettings;
  },
};
