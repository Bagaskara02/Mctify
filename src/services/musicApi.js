import { storageService } from './storageService.js';
import {
  THROWBACK_2016_2018_INTL_TRACKS,
  THROWBACK_2016_2018_INDO_TRACKS,
  GENZ_INDO_POPULAR_TRACKS,
} from './curatedCatalog.js';

export const DEFAULT_ARTWORK = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&q=80&w=600';

/**
 * Universal High-Resolution Artwork Transformer
 * Converts 60x60, 100x100, or low-res thumbnails from Google User Content, YouTube, iTunes, and Spotify into 800x800+ Ultra-HD
 */
export function getHighResArtworkUrl(url) {
  if (!url || typeof url !== 'string') return url || DEFAULT_ARTWORK;
  let clean = url.trim();

  // 1. Google User Content (YouTube Music album art: yt3.googleusercontent.com, lh3.googleusercontent.com)
  if (clean.includes('googleusercontent.com')) {
    if (/=w\d+-h\d+/i.test(clean)) {
      return clean.replace(/=w\d+-h\d+[^?#]*/i, '=w800-h800-l90-rj');
    }
    if (/=s\d+/i.test(clean)) {
      return clean.replace(/=s\d+[^?#]*/i, '=w800-h800-l90-rj');
    }
    if (!clean.includes('=')) {
      return `${clean}=w800-h800-l90-rj`;
    }
  }

  // 2. YouTube Video Thumbnails (i.ytimg.com)
  if (clean.includes('ytimg.com')) {
    const viMatch = clean.match(/\/vi\/([a-zA-Z0-9_-]+)\//);
    if (viMatch) {
      return `https://i.ytimg.com/vi/${viMatch[1]}/hqdefault.jpg`;
    }
    return clean.replace(/(hqdefault|mqdefault|sddefault|maxresdefault|default)\.jpg/i, 'hqdefault.jpg').split('?')[0];
  }

  // 3. Apple Music / iTunes (mzstatic.com)
  if (clean.includes('mzstatic.com')) {
    return clean.replace(/\/\d+x\d+bb\./i, '/1000x1000bb.');
  }

  // 4. Spotify CDN
  if (clean.includes('i.scdn.co/image/ab67616d00004851')) {
    return clean.replace('ab67616d00004851', 'ab67616d0000b273');
  }

  return clean;
}

/**
 * Quality & Popularity Filter:
 * Rejects obscure amateur covers, karaoke versions, instrumentals, parodies,
 * tutorials, and junk uploads to ensure ONLY verified, well-known popular hits.
 */
/**
 * Yugen-Inspired Comprehensive Track Title Sanitizer
 * Strips YouTube video IDs, noise brackets, uploader suffixes, and outer quotes
 * while preserving legitimate track features like "(feat. ...)".
 */
export function cleanTrackTitle(title) {
  if (!title || typeof title !== 'string') return '';
  let clean = title.trim();
  // 1. Strip YouTube 11-char videoId bracket: e.g. [dQw4w9WgXcQ]
  clean = clean.replace(/\s*\[[\w-]{11}\]\s*$/i, '');
  // 2. Strip bracket noise containing video keywords
  clean = clean.replace(/\s*[([][^()[\]]*\b(?:official|music\s*video|lyrics?|audio|video|visuali[sz]er|remaster(?:ed)?|hd|hq|4k|m\/?v|session|live|deluxe|10\s*years)\b[^()[\]]*[)\]]/gi, '');
  // 3. Strip outer quotes
  clean = clean.replace(/^["'“”‘’](.+)["'“”‘’]$/, '$1');
  // 4. Strip "- Official Video" / "- Official Audio" suffixes
  clean = clean.replace(/\s*-\s*Official.*$/i, '');
  return clean.trim() || title;
}

/**
 * Yugen-Inspired Round-Robin Artist Spreading:
 * Distributes tracks in rounds across unique artists so that no single
 * artist monopolizes the queue (preventing the "all songs by one artist" issue),
 * creating a diverse and balanced radio broadcast experience.
 */
export function spreadArtists(tracks, maxPerArtist = 2) {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const byArtist = new Map();
  for (const t of tracks) {
    if (!t) continue;
    const name = (t.artist || 'Unknown').toLowerCase().trim();
    if (!byArtist.has(name)) byArtist.set(name, []);
    byArtist.get(name).push(t);
  }

  // Shuffle within each artist's track list for fresh variety
  for (const list of byArtist.values()) {
    list.sort(() => Math.random() - 0.5);
  }

  // Deal tracks in rounds (Round 0: 1st track of each artist, Round 1: 2nd track...)
  const result = [];
  const artistKeys = Array.from(byArtist.keys()).sort(() => Math.random() - 0.5);

  for (let round = 0; round < maxPerArtist; round++) {
    for (const key of artistKeys) {
      const list = byArtist.get(key);
      if (list && list[round]) {
        result.push(list[round]);
      }
    }
  }
  return result;
}

// Session memory to prevent repeating the same songs in consecutive randomize queues
const recentRadioHistory = new Set();
const MAX_RECENT_HISTORY = 40;

export function recordRecentRadioTrack(key) {
  if (!key) return;
  recentRadioHistory.add(key.toLowerCase().trim());
  if (recentRadioHistory.size > MAX_RECENT_HISTORY) {
    const first = recentRadioHistory.values().next().value;
    recentRadioHistory.delete(first);
  }
}

export function clearRecentRadioHistory() {
  recentRadioHistory.clear();
}

export function isCleanPopularTrack(t, { maxDuration = 450 } = {}) {
  if (!t || !t.title || !t.artist) return false;
  if (isImpostorOrSelfTitledTrack(t)) return false;

  const title = t.title.toLowerCase();
  const artist = t.artist.toLowerCase();
  const album = (t.album || '').toLowerCase();
  const genre = (t.genre || '').toLowerCase();
  const combined = `${title} ${artist} ${album} ${genre}`;

  const bannedKeywords = [
    'karaoke', 'instrumental', 'instrument', 'instr.', 'backing track', 'cover by', 'tribute to',
    'parodi', 'parody', 'ringtone', 'sped up', 'speed up', 'slowed', 'reverb',
    '8d audio', 'tutorial', 'chord', 'guitar lesson', 'bass tab',
    'drum cover', 'guitar cover', 'piano cover', 'piano version', 'acoustic cover', 'reaction',
    'teaser', 'trailer', 'podcast', 'audio visualizer', 'cara main', 'cara memainkan', 'cara nyanyi', 'belajar ', 'remake', 'audio only',
    'lirik video', 'lyrics video', 'acapella', 'minus one', 'no vocals', 'vocal guide',
    'sing-along', 'sing along', 'type beat', 'rap beat', 'free beat', 'sound effect', 'bgm',
    'noraebang', 'dialogue track', 'dialogue', 'dialog', 'spoken word', 'ombre2choc',
    'kidz bop', 'lullaby', 'rockabye baby', 'twinkle twinkle', '8-bit', 'vitamin string',
    'hit crew', 'party tyme', 'countdown singers', 'ameritz', 'prosource', 'starlite',
    'the hit nation', 'tribute band', 'originally performed', 'made famous by',
    'in the style of', 'ai cover', 'nightcore', 'bootleg', 'diss track', 'freestyle beat'
  ];

  if (bannedKeywords.some(w => combined.includes(w))) {
    return false;
  }

  // Reject instrumental genre and piano/guitar solo covers
  if (genre.includes('instrumental')) return false;
  if (/\b(inst|inst\.|instrumental)\b/i.test(title)) return false;
  if (/\((inst|inst\.|instrumental|dialogue)\)/i.test(title)) return false;
  if (/\[(inst|inst\.|instrumental|piano|guitar|dialogue)\]/i.test(title)) return false;
  if (/\b(piano|guitar|orchestra)\s*(cover|version|solo)\b/i.test(title)) return false;

  // Reasonably standard track duration (radio default 7:30, search allows up to 15:00 for long studio tracks like Cinderella 8:01)
  const dur = t.duration || 180;
  if (dur < 75 || dur > maxDuration) return false;

  return true;
}

/**
 * Curated Top Hitmaker Clusters:
 * Groups the biggest, most beloved, and recognizable artists so that
 * recommendations always feature household-name hits.
 */
export const ARTIST_GENRE_CLUSTERS = [
  {
    name: 'Korean Drama OST & Emotional Ballads',
    region: 'k-ost',
    genreKeywords: ['soundtrack', 'tv soundtrack', 'original score', 'ost', 'kdrama', 'k-drama', 'ballad'],
    keywords: [
      'kim tae-ri', 'kim taeri', 'nam joo-hyuk', 'chanyeol', 'punch', 'gaho', 'crush',
      'davichi', 'heize', 'paul kim', 'melomance', '10cm', 'gummy', 'sam kim', 'roy kim',
      'taeyeon', 'ailee', 'yerin baek', 'sondia', 'car, the garden', 'urban zakapa',
      'standing egg', 'k.will', 'ben', 'lyn', 'yoon mi-rae', 'eclipse', 'byeon woo-seok',
      'lee mu-jin', 'ha hyunsang', 'd.o.', 'baekhyun', 'chen', 'suho', 'ost', 'twenty five twenty one',
      'goblin', 'crash landing on you', 'itaewon class', 'hotel del luna', 'descendants of the sun',
      'our beloved summer', 'hospital playlist', 'reply 1988', 'queen of tears', 'lovely runner',
      'king the land', 'hometown cha-cha-cha', 'business proposal', 'weightlifting fairy', 'moon lovers'
    ],
    peers: [
      'Punch', 'Crush', 'Gaho', 'Davichi', 'Heize', 'Paul Kim', 'MeloMance',
      '10cm', 'Gummy', 'Sam Kim', 'Roy Kim', 'Taeyeon', 'Ailee', 'Yerin Baek',
      'Sondia', 'Car, the garden', 'ECLIPSE', 'Lee Mu-jin', 'IU'
    ]
  },
  {
    name: 'K-Indie, K-R&B & K-Rock Hits',
    region: 'k-indie',
    genreKeywords: ['k-indie', 'indie', 'k-r&b', 'r&b', 'k-rock', 'rock'],
    keywords: [
      'day6', 'jannabi', 'wave to earth', 'lucy', 'the rose', 'hyukoh', 'se so neon',
      'silica gel', 'dean', 'zion.t', 'rad museum', 'colde', 'dpr ian', 'dpr live',
      'woodz', 'akmu', 'bol4', 'lee hi', 'bibi', 'offonoff', 'dept', 'nell'
    ],
    peers: [
      'DAY6', 'Jannabi', 'wave to earth', 'LUCY', 'The Rose', 'Hyukoh',
      'Dean', 'Zion.T', 'Colde', 'DPR IAN', 'AKMU', 'BOL4', 'Lee Hi', 'BIBI'
    ]
  },
  {
    name: 'K-Pop Idol & Global Hits',
    region: 'kpop',
    genreKeywords: ['k-pop', 'kpop', 'korean pop', 'dance pop', 'teen pop'],
    keywords: [
      'newjeans', 'bts', 'blackpink', 'aespa', 'le sserafim', 'twice', 'iu',
      'seventeen', 'stray kids', 'rosé', 'jennie', 'jungkook', 'ive', 'txt',
      'enhypen', '(g)i-dle', 'itzy', 'exo', 'red velvet', 'nct', 'babymonster',
      'illit', 'riize', 'ateez', 'lisa', 'v', 'jimin', 'suga', 'treasure',
      'the boyz', 'monsta x', 'zerobaseone', 'tws', 'boynextdoor', 'kiss of life',
      'nmixx', 'kep1er', 'stayc', 'mamamoo', 'chungha', 'sunmi'
    ],
    peers: [
      'NewJeans', 'BTS', 'BLACKPINK', 'aespa', 'LE SSERAFIM',
      'TWICE', 'IU', 'SEVENTEEN', 'ROSÉ', 'IVE', '(G)I-DLE', 'ITZY',
      'EXO', 'Stray Kids', 'TXT', 'ENHYPEN', 'Red Velvet'
    ]
  },
  {
    name: 'J-Pop, J-Rock & Anime Hits',
    region: 'jpop',
    genreKeywords: ['j-pop', 'jpop', 'j-rock', 'anime', 'japanese'],
    keywords: [
      'yoasobi', 'lisa', 'eve', 'radwimps', 'kenshi yonezu', 'ado', 'aimer',
      'official hige dandism', 'fujii kaze', 'king gnu', 'vaundy', 'one ok rock',
      'mrs. green apple', 'yuuri', 'back number', 'kana-boon', 'spyair', 'flow',
      'creepy nuts', 'tatsuya kitani', 'yama', 'zutomayo', 'yorushika', 'milet', 'aimyon'
    ],
    peers: [
      'YOASOBI', 'Kenshi Yonezu', 'Ado', 'Aimer', 'Official HIGE DANdism',
      'Fujii Kaze', 'RADWIMPS', 'ONE OK ROCK', 'Eve', 'King Gnu', 'Vaundy', 'Mrs. GREEN APPLE'
    ]
  },
  {
    name: 'Indonesian Pop & Ballad Hits',
    region: 'indo-pop',
    genreKeywords: ['pop', 'indo pop', 'indonesian pop', 'ballad'],
    keywords: [
      'mahalini', 'tulus', 'juicy luicy', 'tiara andini', 'lyodra', 'ziva magnolya',
      'yura yunita', 'rizky febian', 'raisa', 'afgan', 'judika', 'fabio asher',
      'budi doremi', 'keisya levronka', 'jaz', 'andmesh', 'cakra khan', 'arash buana',
      'idgitaf', 'glenn fredly', 'marcell', 'rio febrian', 'sammy simorangkir', 'feby putri', 'anggi marito'
    ],
    peers: [
      'Mahalini', 'Tulus', 'Juicy Luicy', 'Tiara Andini', 'Lyodra',
      'Yura Yunita', 'Rizky Febian', 'Raisa', 'Afgan', 'Judika',
      'Fabio Asher', 'Budi Doremi', 'Andmesh', 'Cakra Khan'
    ]
  },
  {
    name: 'Indonesian Indie, Folk & Alternative Hits',
    region: 'indo-indie',
    genreKeywords: ['indie', 'alternative', 'folk', 'indie pop', 'acoustic'],
    keywords: [
      'hindia', 'feast', '.feast', 'nadin amizah', 'sal priadi', 'kunto aji',
      'pamungkas', 'danilla', 'fourtwnty', 'barasuara', 'reality club',
      'efek rumah kaca', 'sore', 'the adams', 'morad', 'fiersa besari',
      'bilal indrajaya', 'bernadya', 'perunggu', 'jason ranti', 'soegi bornean', 'lomba sihir'
    ],
    peers: [
      'Bernadya', 'Hindia', '.Feast', 'Nadin Amizah', 'Sal Priadi', 'Kunto Aji',
      'Pamungkas', 'Fourtwnty', 'Reality Club', 'Barasuara', 'The Adams',
      'Fiersa Besari', 'Danilla', 'Bilal Indrajaya', 'Perunggu'
    ]
  },
  {
    name: 'Indonesian Pop Rock & Legend Band Hits',
    region: 'indo-band',
    genreKeywords: ['rock', 'pop rock', 'legend', 'band indonesia', 'classic rock'],
    keywords: [
      'sheila on 7', 'dewa 19', 'peterpan', 'noah', 'padi', 'ungu', "d'masiv",
      'ada band', 'kotak', 'gigi', 'slank', 'chrisye', 'ari lasso', 'kerispatih',
      'samsons', 'letto', 'naif', 'j-rocks', 'radja', 'wali', 'armada', 'repvblik',
      'seventeen', 'kangen band', 'jamrud', 'boomerang'
    ],
    peers: [
      'Sheila On 7', 'Dewa 19', 'NOAH', 'Peterpan', 'Padi', 'Ungu',
      "D'Masiv", 'Ada Band', 'Ari Lasso', 'Glenn Fredly', 'Kerispatih', 'Samsons', 'Naif'
    ]
  },
  {
    name: 'Indonesian Dangdut, Koplo & Jawa Pop Hits',
    region: 'indo-koplo',
    genreKeywords: ['dangdut', 'koplo', 'jawa', 'campursari'],
    keywords: [
      'denny caknan', 'guyon waton', 'ndarboy genk', 'happy asmara', 'gilga sahid',
      'didi kempot', 'nella kharisma', 'via vallen', 'gildcoustic', 'aftershine',
      'hendra kumbara', 'woro widowati', 'difarina indra', 'tasya rosmala',
      'shinta arsinta', 'masdddho', 'niken salindry'
    ],
    peers: [
      'Denny Caknan', 'Guyon Waton', 'Happy Asmara', 'Gilga Sahid',
      'Ndarboy Genk', 'Didi Kempot', 'Aftershine', 'Gildcoustic', 'Nella Kharisma'
    ]
  },
  {
    name: 'Western R&B, Chill Hop & Urban',
    region: 'western-rnb',
    genreKeywords: ['r&b', 'r&b/soul', 'soul', 'neo-soul', 'contemporary r&b', 'chill', 'lo-fi'],
    keywords: [
      '88rising', 'joji', 'rich brian', 'niki', 'warren hue', 'stephanie poetri',
      'daniel caesar', 'frank ocean', 'sza', 'steve lacy', 'giveon',
      'brent faiyaz', 'keshi', 'umi', 'mac ayres', 'jeremy zucker',
      'lauv', 'lany', 'honne', 'alec benjamin', 'rex orange county',
      'boy pablo', 'clairo', 'cuco', 'faye webster', 'bruno major',
      'dominic fike', 'childish gambino', 'khalid', 'post malone', 'bazzi', 'pink sweat$'
    ],
    peers: [
      'Joji', 'Keshi', 'NIKI', 'Rich Brian', 'Daniel Caesar', 'Frank Ocean',
      'SZA', 'Steve Lacy', 'Dominic Fike', 'Khalid', 'Lauv', 'LANY',
      'Jeremy Zucker', 'Brent Faiyaz', 'Giveon', 'Bazzi', 'Pink Sweat$',
      'Boy Pablo', 'Rex Orange County', 'Childish Gambino'
    ]
  },
  {
    name: 'Global & Western Pop Hits',
    region: 'western-pop',
    genreKeywords: ['pop', 'dance pop', 'electropop', 'teen pop'],
    keywords: [
      'the weeknd', 'bruno mars', 'taylor swift', 'billie eilish', 'olivia rodrigo',
      'ed sheeran', 'coldplay', 'dua lipa', 'maroon 5', 'sabrina carpenter',
      'ariana grande', 'justin bieber', 'harry styles', 'lady gaga', 'shawn mendes',
      'adele', 'sam smith', 'charlie puth', 'katy perry', 'rihanna', 'beyonce',
      'selena gomez', 'miley cyrus', 'sia', 'camila cabello', 'chappell roan',
      'tate mcrae', 'one direction', 'halsey', 'benson boone', 'teddy swims'
    ],
    peers: [
      'The Weeknd', 'Bruno Mars', 'Taylor Swift', 'Billie Eilish',
      'Olivia Rodrigo', 'Coldplay', 'Sabrina Carpenter', 'Ed Sheeran',
      'Dua Lipa', 'Ariana Grande', 'Maroon 5', 'Justin Bieber', 'Harry Styles',
      'Lady Gaga', 'Shawn Mendes', 'Adele', 'Charlie Puth'
    ]
  },
  {
    name: 'Western Rock, Alternative, Metal & Punk Hits',
    region: 'western-rock',
    genreKeywords: ['rock', 'hard rock', 'metal', 'heavy metal', 'punk', 'alternative rock', 'grunge', 'emo'],
    keywords: [
      'linkin park', 'avenged sevenfold', 'bring me the horizon', 'green day',
      'slipknot', 'queen', 'bon jovi', "guns n' roses", 'nirvana', 'foo fighters',
      'my chemical romance', 'arctic monkeys', 'red hot chili peppers', 'radiohead',
      'muse', 'fall out boy', 'paramore', 'evanescence', 'metallica', 'system of a down',
      'oasis', 'the beatles', 'ac/dc', 'aerosmith', 'led zeppelin', 'blink-182',
      'sum 41', 'simple plan', 'the killers', 'imagine dragons', 'twenty one pilots',
      'three days grace', 'papa roach', 'disturbed', 'korn', 'deftones'
    ],
    peers: [
      'Linkin Park', 'Avenged Sevenfold', 'Bring Me The Horizon', 'Green Day',
      'Arctic Monkeys', 'My Chemical Romance', 'Queen', 'Red Hot Chili Peppers',
      'Imagine Dragons', 'Radiohead', 'Nirvana', 'Foo Fighters', 'Blink-182',
      'Fall Out Boy', 'Paramore', 'Metallica', 'System Of A Down'
    ]
  },
  {
    name: 'Western Hip-Hop, Rap & Trap Hits',
    region: 'western-hiphop',
    genreKeywords: ['hip-hop', 'hip hop', 'rap', 'trap', 'urban'],
    keywords: [
      'eminem', 'drake', 'kendrick lamar', 'travis scott', 'kanye west',
      'juice wrld', 'j. cole', '21 savage', 'metro boomin', 'future',
      'lil nas x', 'jack harlow', 'xxxtentacion', 'cardi b', 'nicki minaj',
      'snoop dogg', '50 cent', 'dr. dre', 'jay-z', 'tyler, the creator',
      'asap rocky', 'playboi carti', 'central cee', 'gunna', 'lil baby', 'lil uzi vert'
    ],
    peers: [
      'Eminem', 'Drake', 'Kendrick Lamar', 'Travis Scott', 'Kanye West',
      'Juice WRLD', 'Metro Boomin', 'J. Cole', 'Central Cee', 'XXXTENTACION',
      'Tyler, The Creator', 'Future', '21 Savage', '50 Cent'
    ]
  },
  {
    name: 'EDM, Dance & Electronic Hits',
    region: 'western-edm',
    genreKeywords: ['electronic', 'dance', 'edm', 'house', 'techno', 'dubstep'],
    keywords: [
      'alan walker', 'marshmello', 'avicii', 'the chainsmokers', 'calvin harris',
      'martin garrix', 'dj snake', 'david guetta', 'zedd', 'kygo', 'skrillex',
      'tiesto', 'alesso', 'major lazer', 'illenium', 'clean bandit', 'galantis'
    ],
    peers: [
      'Alan Walker', 'Marshmello', 'Avicii', 'The Chainsmokers',
      'Calvin Harris', 'Martin Garrix', 'Zedd', 'Kygo', 'DJ Snake', 'David Guetta'
    ]
  }
];

export const POPULAR_ARTIST_CLUSTERS = ARTIST_GENRE_CLUSTERS;

function matchesKeyword(text, keyword) {
  if (!text || !keyword) return false;
  const kw = keyword.toLowerCase().trim();
  const t = text.toLowerCase().trim();
  if (kw.length <= 3) {
    const rx = new RegExp(`(^|[^a-zA-Z0-9])${kw}([^a-zA-Z0-9]|$)`, 'i');
    return rx.test(t);
  }
  return t.includes(kw);
}

export const INDONESIAN_ARTIST_KEYWORDS = [
  'tenxi', 'naykilla', 'jemsii', 'muria', 'bernadya', 'hindia', '.feast', 'feast',
  'nadin amizah', 'sal priadi', 'kunto aji', 'pamungkas', 'for revenge', 'juicy luicy',
  'adrian khalif', 'nadhif basalamah', 'salma salsabil', 'rony parulian', 'nyoman paul',
  'anggis devaki', 'ghea indrawari', 'fabio asher', 'idgitaf', 'lomba sihir',
  'reality club', 'fourtwnty', 'fiersa besari', 'tulus', 'raisa', 'yura yunita',
  'mahalini', 'tiara andini', 'lyodra', 'ziva magnolya', 'keisya levronka',
  'rizky febian', 'afgan', 'rossa', 'judika', 'budi doremi', 'virgoun', 'andmesh',
  'ardhito pramono', 'maliq', 'ran', 'hivi', 'vierratale', 'jkt48', 'nidji',
  'sheila on 7', 'dewa 19', 'noah', 'peterpan', 'padi', 'ungu', "d'masiv", 'dmasiv',
  'ada band', 'wali', 'armada', 'denny caknan', 'guyon waton', 'ndarboy genk',
  'happy asmara', 'gilga sahid', 'ndx a.k.a', 'didi kempot', 'kangen band', 'seventeen',
  'samsons', 'kerispatih', 'ari lasso', 'glenn fredly', 'chrisye', 'slank', 'gigi',
  'kotak', 'naif', 'letto', 'danilla', 'bilal indrajaya', 'perunggu', 'barasuara',
  'the adams', 'tipe-x', 'payung teduh', 'banda neira', 'efek rumah kaca',
  'bunga citra lestari', 'isyana sarasvati', 'marion jola', 'aziz hedra', 'jaz',
  'meiska', 'raissa anggiani', 'angga candra', 'tri suaka', 'nabila taqiyyah',
  'batasenja', 'soegi bornean', 'aftershine', 'gildcoustic', 'nella kharisma',
  'via vallen', 'woro widowati', 'difarina indra', 'shinta arsinta', 'masdddho',
  'niken salindry', 'repvblik', 'radja', 'jamrud', 'boomerang', 'st12', 'setia band',
  'geisha', 'vierra', 'last child', 'yovie', 'kahitna', 'brisa jodie', 'aan story',
  'raim laode', 'feby putri', 'kaleb j', 'cakra khan', 'mahen', 'stevan pasaribu',
  'awdella', 'gangga', 'dere', 'oslo ibrahim', 'vidi aldiano', 'iwan fals', 'ebiet',
  'nike ardilla', 'naff', 'cokelat', 'bondan', 'saykoji', 'young lex', 'suara kayu',
  'silet open up', 'juan reza', 'jacson zeran', 'faris adam',
];

const INDONESIAN_TITLE_WORDS = [
  'yang', 'dari', 'untuk', 'dengan', 'tidak', 'bukan', 'jangan', 'selalu',
  'karena', 'tentang', 'sampai', 'kembali', 'sendiri', 'bersama', 'seperti',
  'aku', 'kamu', 'kita', 'cinta', 'hati', 'rindu', 'pulang', 'pergi', 'malam',
  'hujan', 'bintang', 'langit', 'kenangan', 'bahagia', 'luka', 'janji', 'setia',
  'hilang', 'indah', 'sempurna', 'berharap', 'bertahan', 'terlalu', 'sebuah',
  'masih', 'sudah', 'belum', 'ingin', 'hanya', 'saja', 'dirimu', 'diriku',
  'untukmu', 'denganmu', 'terindah', 'seharusnya', 'menunggu', 'jatuh', 'sakit',
  'senja', 'mantan', 'galau', 'sepi', 'sesal', 'menyesal', 'akhirnya', 'takut',
  'patah', 'sayang', 'kasih', 'bisa', 'tapi', 'takkan', 'berdua', 'sial',
  'komang', 'penjaga', 'bulan', 'takdir', 'doa', 'peluk', 'lepaskan', 'terima',
  'garam', 'madu', 'stecu', 'tabola', 'mangu', 'bale', 'nona', 'sayangku',
  'kekasih', 'semesta', 'laksana',
];

/**
 * Detects whether the currently playing track belongs to Indonesia ('ID') or International ('INTL').
 * Defaults to 'ID' when no track is currently playing.
 */
export function detectRandomCategory(track) {
  if (!track) return 'ID';
  const artist = (track.artist || '').toLowerCase().trim();
  const title = (track.title || '').toLowerCase().trim();
  const genre = (track.genre || '').toLowerCase().trim();
  const album = (track.album || '').toLowerCase().trim();
  const combined = `${artist} ${title} ${album} ${genre}`;

  if (/(indonesian|indo pop|indo rock|indo r&b|dangdut|koplo|musik indonesia|campursari|pop indonesia|lagu indonesia)/i.test(genre)) {
    return 'ID';
  }

  if (INDONESIAN_ARTIST_KEYWORDS.some((kw) => matchesKeyword(artist, kw) || matchesKeyword(album, kw))) {
    return 'ID';
  }

  const region = detectTrackRegion(track.artist, track.title, track.genre, track.album);
  if (region.startsWith('indo-')) return 'ID';

  const titleTokens = title.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const indoHits = titleTokens.filter((tok) => INDONESIAN_TITLE_WORDS.includes(tok)).length;
  if (indoHits >= 2 || (indoHits === 1 && titleTokens.length <= 3 && !/(the|you|love|my|in|on|of|to|for)/i.test(combined))) {
    return 'ID';
  }

  return 'INTL';
}

/**
 * Global Hitmaker & Gen Z Superstar Artist Registry
 */
const SUPERSTAR_ARTISTS = [
  'justin bieber', 'dj khaled', 'the weeknd', 'taylor swift', 'bruno mars',
  'billie eilish', 'coldplay', 'ed sheeran', 'ariana grande', 'drake',
  'post malone', 'dua lipa', 'eminem', 'rihanna', 'maroon 5', 'shawn mendes',
  'charlie puth', 'sam smith', 'adele', 'katy perry', 'harry styles',
  'olivia rodrigo', 'kendrick lamar', 'travis scott', 'sza', 'bts', 'blackpink',
  'niki', 'rich brian', 'bernadya', 'sal priadi', 'hindia', 'mahalini',
  'tulus', 'juicy luicy', 'sheila on 7', 'dewa 19', 'noah', 'tiara andini',
  'lyodra', 'yura yunita', 'pamungkas', 'feby putri', 'fiersa besari', 'glenn fredly',
  'cheat codes', 'demi lovato', 'martin garrix', 'zedd', 'jonas blue', 'clean bandit',
  'the chainsmokers', 'david guetta', 'calvin harris', 'alan walker', 'avicii',
  'marshmello', 'bebe rexha', 'selena gomez', 'troye sivan', 'major lazer', 'dj snake',
  'tiesto', 'kygo', 'alesso', 'galantis', 'robin schulz', 'lost frequencies',
  'james arthur', 'anne-marie', 'camila cabello', 'halsey', 'benson boone', 'teddy swims',
  'imagine dragons', 'khalid', 'daniel caesar', 'neck deep', 'zayn', 'sia', 'lukas graham',
  'hailee steinfeld', 'juice wrld', 'benny blanco', 'rizky febian', 'virgoun', 'payung teduh',
  'fourtwnty', 'jaz', 'hivi', 'armada', 'anji', 'nadin amizah', 'isyana sarasvati',
  'raisa', '21 savage', 'swae lee', 'bastille', 'alessia cara', 'zara larsson', 'ikon',
  'lauv', 'lany', 'honne', 'joji', 'keshi', 'rex orange county', 'boy pablo'
];

/**
 * Normalizes track popularity across Spotify (0-100), Deezer (rank up to 1,000,000),
 * iTunes/Chart hits, Curated Gen Z hits, and known hitmakers into a 0-100 score.
 */

const COMMON_TITLE_SAFE_WORDS = new Set([
  'queen', 'oasis', 'future', 'crush', 'twice', 'paris', 'havana', 'friends', 'wolves',
  'alone', 'smile', 'punch', 'gummy', 'lucy', 'dean', 'colde', 'nell', 'kotak', 'ungu',
  'padi', 'wali', 'gigi', 'sore', 'armada', 'seventeen', 'cokelat', 'muria', 'feast',
  'eclipse', 'treasure', 'kiss', 'star', 'angel', 'monokrom', 'sial', 'ben', 'ran', 'iu',
  'sia', 'eve', 'ado', 'v', 'sza', 'b.i', 'ost'
]);

const normalizeImpostorToken = (s) =>
  (s || '')
    .toLowerCase()
    .replace(/['’´`]/g, '')
    .replace(/[^a-z0-9\s.&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const FAMOUS_ARTIST_TITLE_BLOCKLIST = Array.from(
  new Set([
    ...SUPERSTAR_ARTISTS,
    ...INDONESIAN_ARTIST_KEYWORDS,
    ...ARTIST_GENRE_CLUSTERS.flatMap((c) => [...(c.keywords || []), ...(c.peers || [])]),
  ]
    .map((name) => normalizeImpostorToken(name))
    .filter((name) => name.length >= 4 && !COMMON_TITLE_SAFE_WORDS.has(name)))
);

export function isImpostorOrSelfTitledTrack(track) {
  if (!track || !track.title || !track.artist) return false;
  const rawTitle = String(track.title)
    .replace(/\s*[\(\[](?:feat|ft|with|prod\.?)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*(?:feat|ft)\.?\s+.*$/i, '')
    .replace(/\s*-\s*(?:single|radio edit|remastered.*|acoustic|live|explicit)\s*$/i, '')
    .trim();

  const coreTitle = normalizeImpostorToken(rawTitle);
  const normArtist = normalizeImpostorToken(track.artist);
  const normPrimaryArtist = normalizeImpostorToken(
    String(track.artist).split(/[,&x/]|feat\.|ft\./i)[0]
  );

  if (!coreTitle || !normArtist) return false;

  // 1. Reject self-titled tracks (lagu yang berjudul sama persis dengan nama artisnya)
  if (coreTitle.length >= 2 && (coreTitle === normArtist || coreTitle === normPrimaryArtist)) {
    return true;
  }

  // 2. Reject clout-chasing songs titled after a famous artist but sung by someone else
  for (const famousName of FAMOUS_ARTIST_TITLE_BLOCKLIST) {
    const artistIsFamous = normArtist.includes(famousName);
    if (artistIsFamous) continue;

    if (coreTitle === famousName) {
      return true;
    }

    if (
      coreTitle.startsWith(`${famousName} `) &&
      /\b(type beat|freestyle|flow|song|vibe|anthem|style|tribute)\b/.test(coreTitle)
    ) {
      return true;
    }

    if (
      coreTitle.endsWith(` ${famousName}`) &&
      /\b(like|feat|ft|style|vibe)\b/.test(coreTitle)
    ) {
      return true;
    }
  }

  return false;
}

export function getNormalizedPopularityScore(track) {
  if (!track) return 0;
  if (isImpostorOrSelfTitledTrack(track)) return 0;
  if (track.isCuratedHit) return 94;
  const rawPop = Number(track.popularity ?? track.rank ?? 0);
  if (rawPop > 0 && rawPop <= 100) return rawPop;
  if (track.isChartHit) return 82;
  if (rawPop > 100) {
    if (rawPop >= 700000) return 90;
    if (rawPop >= 500000) return 78;
    if (rawPop >= 300000) return 65;
    if (rawPop >= 150000) return 54;
    if (rawPop >= 70000) return 44;
    return 32;
  }
  const artLower = (track.artist || '').toLowerCase();
  if (SUPERSTAR_ARTISTS.some((art) => matchesKeyword(artLower, art))) return 78;
  if (
    ARTIST_GENRE_CLUSTERS.some(
      (c) =>
        c.keywords.some((kw) => matchesKeyword(artLower, kw)) ||
        (c.peers || []).some((p) => matchesKeyword(artLower, p))
    )
  ) {
    return 64;
  }
  if (INDONESIAN_ARTIST_KEYWORDS.some((kw) => matchesKeyword(artLower, kw))) return 56;
  if (detectTrackRegion(track.artist, track.title, track.genre, track.album) === 'k-ost') return 58;
  // Unknown bedroom/indie uploaders without popularity metadata do NOT pass Randomize filter
  return 25;
}

/**
 * Enforces mandatory popularity threshold:
 * - INTL: popularity >= 50
 * - ID: popularity >= 40
 */
export function passesRandomPopularityFilter(track, category = 'ID') {
  if (!track || !isCleanPopularTrack(track)) return false;
  const minPop = category === 'ID' ? 40 : 50;
  return getNormalizedPopularityScore(track) >= minPop;
}

/**
 * Detects the musical region & vibe of a track:
 * (k-ost vs k-indie vs kpop vs jpop vs indo-pop vs indo-indie vs indo-band vs indo-koplo vs western-pop vs western-rock vs western-rnb vs western-hiphop vs western-edm)
 * Strictly prevents cross-vibe contamination (e.g. Western pop / Daisies inside Korean OSTs).
 */
export function detectTrackRegion(artistName = '', title = '', genre = '', album = '') {
  const normArtist = (artistName || '').toLowerCase().trim();
  const normTitle = (title || '').toLowerCase().trim();
  const normGenre = (genre || '').toLowerCase().trim();
  const normAlbum = (album || '').toLowerCase().trim();
  const combined = `${normArtist} ${normTitle} ${normAlbum} ${normGenre}`;

  // 1. Script-based detection
  const HANGUL_REGEX = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;
  const JAPANESE_REGEX = /[\u3040-\u309F\u30A0-\u30FF]/;

  if (HANGUL_REGEX.test(combined)) {
    if (combined.includes('ost') || combined.includes('soundtrack') || combined.includes('score') || combined.includes('drama') || normGenre.includes('soundtrack')) {
      return 'k-ost';
    }
    return 'kpop';
  }

  if (JAPANESE_REGEX.test(combined)) {
    return 'jpop';
  }

  // 2. Direct cluster keyword lookup (Exact or bounded keyword matching against artist, title, or album)
  for (const cluster of ARTIST_GENRE_CLUSTERS) {
    if (cluster.keywords.some(k => matchesKeyword(normArtist, k) || matchesKeyword(normAlbum, k))) {
      return cluster.region;
    }
  }

  // 2.5 Expanded Indonesian artist & title word check
  if (INDONESIAN_ARTIST_KEYWORDS.some((kw) => matchesKeyword(normArtist, kw))) {
    return 'indo-pop';
  }
  const indoTitleTokens = normTitle.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (indoTitleTokens.filter((tok) => INDONESIAN_TITLE_WORDS.includes(tok)).length >= 2) {
    return 'indo-pop';
  }

  // 3. Korean Drama & OST contextual check
  const isOstContext = combined.includes('ost') || combined.includes('soundtrack') || combined.includes('part.') || normGenre.includes('soundtrack') || normGenre.includes('tv soundtrack');
  const koreanNameHints = [
    'kim ', 'lee ', 'park ', 'choi ', 'jung ', 'kang ', 'cho ', 'yoon ', 'jang ', 'lim ', 'han ',
    'chanyeol', 'punch', 'taeyeon', 'baekhyun', 'chen', 'iu', 'gaho', 'crush', 'heize', 'davichi',
    'taeri', 'tae-ri', 'joo-hyuk', 'hyun-wook', 'hyunsang', 'bo-gum', 'eun-woo', 'song kang'
  ];
  if (isOstContext && (koreanNameHints.some(hint => normArtist.includes(hint)) || combined.includes('twenty five') || combined.includes('goblin') || combined.includes('korean'))) {
    return 'k-ost';
  }

  // 4. Genre keyword hints
  if (normGenre.includes('dangdut') || normGenre.includes('koplo') || normGenre.includes('campursari')) {
    return 'indo-koplo';
  }
  if (normGenre.includes('indo') || normGenre.includes('indonesian')) {
    return 'indo-pop';
  }
  if (normGenre.includes('k-pop') || normGenre.includes('kpop') || normGenre.includes('korean')) {
    return 'kpop';
  }
  if (normGenre.includes('j-pop') || normGenre.includes('jpop') || normGenre.includes('anime') || normGenre.includes('japanese')) {
    return 'jpop';
  }
  if (normGenre.includes('rock') || normGenre.includes('metal') || normGenre.includes('punk') || normGenre.includes('grunge')) {
    return 'western-rock';
  }
  if (normGenre.includes('hip-hop') || normGenre.includes('rap') || normGenre.includes('trap')) {
    return 'western-hiphop';
  }
  if (normGenre.includes('electronic') || normGenre.includes('dance') || normGenre.includes('edm')) {
    return 'western-edm';
  }
  if (normGenre.includes('r&b') || normGenre.includes('soul')) {
    return 'western-rnb';
  }

  // 5. Common English words in Western song titles / artist names
  const englishWords = [
    'the', 'you', 'me', 'love', 'night', 'madness', 'midsummer', 'die', 'smile',
    'summer', 'winter', 'fall', 'spring', 'heart', 'baby', 'boy', 'girl', 'good',
    'bad', 'time', 'life', 'world', 'star', 'sun', 'moon', 'sky', 'blue', 'red',
    'black', 'white', 'feel', 'kiss', 'dance', 'stay', 'go', 'run', 'walk', 'eyes',
    'dream', 'happy', 'sad', 'cry', 'tears', 'rain', 'fire', 'light', 'dark', 'sweet',
    'young', 'forever', 'together', 'without', 'about', 'never', 'again', 'always',
    'some', 'where', 'what', 'when', 'how', 'why', 'who', 'little', 'big', 'high',
    'low', 'cold', 'hot', 'wild', 'free', 'crazy', 'lost', 'found', 'broken', 'home'
  ];
  const titleTokens = normTitle.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (titleTokens.some(token => englishWords.includes(token))) {
    return 'western-pop';
  }

  return 'western-pop';
}

/**
 * Intelligently resolves peer hitmaker artists matching the artist, genre, or playlist context.
 * Strictly locks to the target track's region & vibe to ensure coherent recommendations.
 */
export function getSimilarArtists(artistName = '', genreName = '', playlistTracks = [], title = '', album = '') {
  const normArtist = (artistName || '').toLowerCase().trim();
  const normGenre = (genreName || '').toLowerCase().trim();

  // Determine target region
  const targetRegion = detectTrackRegion(artistName, title, genreName, album);

  // 1. Direct artist match in cluster
  if (normArtist) {
    for (const cluster of ARTIST_GENRE_CLUSTERS) {
      if (cluster.keywords.some(k => matchesKeyword(normArtist, k))) {
        const peers = cluster.peers.filter(p => !matchesKeyword(normArtist, p));
        return [...peers].sort(() => Math.random() - 0.5);
      }
    }
  }

  // 2. Dominant playlist artist cluster matching the target region
  if (playlistTracks && playlistTracks.length > 0) {
    const clusterScores = new Map();
    for (const t of playlistTracks) {
      const art = (t.artist || '').toLowerCase().trim();
      const g = (t.genre || '').toLowerCase().trim();
      for (const cluster of ARTIST_GENRE_CLUSTERS) {
        if (cluster.region === targetRegion) {
          if (cluster.keywords.some(k => matchesKeyword(art, k)) ||
              (g && cluster.genreKeywords.some(gk => g.includes(gk)))) {
            clusterScores.set(cluster, (clusterScores.get(cluster) || 0) + 1);
          }
        }
      }
    }
    if (clusterScores.size > 0) {
      let topCluster = null;
      let maxVotes = 0;
      for (const [cluster, votes] of clusterScores.entries()) {
        if (votes > maxVotes) {
          maxVotes = votes;
          topCluster = cluster;
        }
      }
      if (topCluster) {
        const peers = topCluster.peers.filter(p => !matchesKeyword(normArtist, p));
        return [...peers].sort(() => Math.random() - 0.5);
      }
    }
  }

  // 3. Match genre keyword restricted to target region
  if (normGenre) {
    for (const cluster of ARTIST_GENRE_CLUSTERS) {
      if (cluster.region === targetRegion && cluster.genreKeywords.some(gk => normGenre.includes(gk))) {
        const peers = cluster.peers.filter(p => !matchesKeyword(normArtist, p));
        return [...peers].sort(() => Math.random() - 0.5);
      }
    }
  }

  // 4. Region-locked fallbacks (strictly respect target region!)
  for (const cluster of ARTIST_GENRE_CLUSTERS) {
    if (cluster.region === targetRegion) {
      const peers = cluster.peers.filter(p => !matchesKeyword(normArtist, p));
      return [...peers].sort(() => Math.random() - 0.5);
    }
  }

  return ['The Weeknd', 'Bruno Mars', 'Coldplay', 'Taylor Swift', 'Billie Eilish'];
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function normalizeSearchText(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[ü]/g, 'u')
    .replace(/['’´`]/g, '')
    .replace(/[\(\)\[\]\-–—.,\/#!$%\^&\*;:{}=\_`~?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Expand common informal abbreviations
  return base.split(' ').map(t => {
    if (t === 'u') return 'you';
    if (t === 'ur') return 'your';
    if (t === 'r') return 'are';
    if (t === 'im') return 'i am';
    if (t === 'ft' || t === 'feat') return 'featuring';
    return t;
  }).join(' ');
}

function artistMatchesQuery(trackArtist = '', targetArtist = '', track = null, targetRegion = '') {
  if (track && isImpostorOrSelfTitledTrack(track)) return false;
  const a = normalizeImpostorToken(trackArtist);
  const t = normalizeImpostorToken(targetArtist);
  if (!a || !t) return false;
  if (a.includes(t) || t.includes(a)) return true;

  const tTokens = t.split(' ').filter((w) => w.length >= 3);
  if (tTokens.length > 0 && tTokens.every((w) => a.includes(w))) return true;

  if (track && targetRegion === 'k-ost' && detectTrackRegion(track.artist, track.title, track.genre, track.album) === 'k-ost') {
    return true;
  }

  if (SUPERSTAR_ARTISTS.some((art) => matchesKeyword(a, art))) {
    if (!targetRegion) return true;
    const reg = track ? detectTrackRegion(track.artist, track.title, track.genre, track.album) : detectTrackRegion(trackArtist);
    if (reg === targetRegion || (targetRegion.startsWith('western-') && reg.startsWith('western-')) || (targetRegion.startsWith('indo-') && reg.startsWith('indo-'))) {
      return true;
    }
  }
  return false;
}

function calculateSearchRelevance(track, rawQuery) {
  const qNorm = normalizeSearchText(rawQuery);
  const qTokens = qNorm.split(' ').filter(t => t.length > 0);
  if (qTokens.length === 0) return 0;

  const tTitle = normalizeSearchText(track.title);
  const tArtist = normalizeSearchText(track.artist);
  const tAlbum = normalizeSearchText(track.album || '');
  const combined = `${tTitle} ${tArtist}`;
  const trackWords = combined.split(' ').filter(w => w.length > 0);

  let score = 1000;

  let matchedTokens = 0;
  for (const qTok of qTokens) {
    let bestDist = 999;
    let exactFound = false;

    for (const w of trackWords) {
      if (w === qTok) {
        exactFound = true;
        break;
      }
      if (w.includes(qTok) || qTok.includes(w)) {
        if (qTok.length >= 3 && w.length >= 3) {
          exactFound = true;
          break;
        }
      }
      if (qTok.length >= 4 && w.length >= 4) {
        const d = levenshtein(qTok, w);
        if (d < bestDist) bestDist = d;
      }
    }

    if (exactFound) {
      matchedTokens += 1.0;
      score += 260;
    } else if (bestDist <= 1) {
      matchedTokens += 0.9;
      score += 190;
    } else if (bestDist <= 2 && qTok.length >= 6) {
      matchedTokens += 0.6;
      score += 110;
    }
  }

  const matchRatio = matchedTokens / qTokens.length;
  score += Math.round(matchRatio * 700);
  if (matchRatio >= 0.99 && qTokens.length >= 2) {
    score += 1600; // Full-query match bonus (e.g. "Hong Kong The Weeknd" beats older songs matching only "The Weeknd")
  } else if (qTokens.length >= 2 && matchRatio < 0.6) {
    score -= 600;
  }

  // YouTube Music search engine rank bonus (preserves deep neural / lyrics ranking)
  if (typeof track.ytRank === 'number') {
    if (track.ytRank === 0) score += 950;
    else if (track.ytRank === 1) score += 700;
    else if (track.ytRank === 2) score += 500;
    else if (track.ytRank < 5) score += 300;
    else if (track.ytRank < 10) score += 150;
  }

  // Lyrics Search Detection:
  // When a user types 3+ words (e.g. "hidup berjalan seperti bajingan" or "cause you're a sky full of stars"),
  // and direct title match is low (<0.4), but YouTube Music returned it in top results:
  if (qTokens.length >= 3 && matchRatio < 0.4 && typeof track.ytRank === 'number' && track.ytRank < 3) {
    track.isLyricMatch = true;
    score += 1200; // Strong boost to put lyric match on top!
  }

  // 1. Core title & Prefix match bonus (collab songs with feat. Demi Lovato shouldn't lose to solo tracks)
  const coreTitle = tTitle.replace(/\s*[\(\[](?:feat|ft)\.?\s+[^\)\]]+[\)\]]/gi, '').replace(/\s*(?:feat|ft)\.?\s+.*$/i, '').trim();
  if (coreTitle === qNorm || tTitle === qNorm) {
    score += 750;
  } else if (coreTitle.startsWith(qNorm) || tTitle.startsWith(qNorm)) {
    score += 550;
  } else if (combined.startsWith(qNorm)) {
    score += 400;
  }

  if (coreTitle.includes(qNorm) || tTitle.includes(qNorm) || combined.includes(qNorm)) {
    score += 450;
  }

  // 2. Popularity / Rank weighting
  const rank = track.popularity || track.rank || 0;
  if (rank > 0) {
    score += Math.round((rank / 1000) * 0.85);
  }

  // 3. Superstar / Global Hitmaker artist bonus (ONLY when artist matches, never when title spoofs artist!)
  if (SUPERSTAR_ARTISTS.some(art => matchesKeyword(tArtist, art))) {
    score += 450;
  }

  // Impostor / self-titled track penalty
  if (isImpostorOrSelfTitledTrack(track)) {
    score -= 3000;
  }

  // Artist-query alignment: reward tracks actually sung by queried artist, penalize impostor titles
  const qMatchesKnownArtist = SUPERSTAR_ARTISTS.some(art => normalizeImpostorToken(art) === qNorm) ||
    FAMOUS_ARTIST_TITLE_BLOCKLIST.includes(qNorm);
  if (qMatchesKnownArtist) {
    if (matchesKeyword(tArtist, qNorm)) {
      score += 850;
    } else if (normalizeImpostorToken(coreTitle) === qNorm) {
      score -= 1800;
    }
  }

  // 3.5 Direct verified YouTube playable track bonus
  if (track.videoId) {
    score += 350;
  }

  // 4. Two-way version scoring for search (acoustic, remix, live)
  const isAcousticRequested = qNorm.includes('acoustic') || qNorm.includes('unplugged');
  const isRemixRequested = qNorm.includes('remix') || qNorm.includes('club') || qNorm.includes('edit');
  const isLiveRequested = qNorm.includes('live') || qNorm.includes('concert') || qNorm.includes('konser');

  if (isAcousticRequested) {
    if (tTitle.includes('acoustic') || tTitle.includes('unplugged')) score += 750;
    else score -= 900;
  } else if (tTitle.includes('acoustic') || tTitle.includes('unplugged')) {
    score -= 750;
  }

  if (isRemixRequested) {
    if (tTitle.includes('remix') || tTitle.includes('club edit')) score += 750;
    else score -= 900;
  } else if (tTitle.includes('remix') || tTitle.includes('club edit') || tTitle.includes('stripped') || tTitle.includes('eden prince') || tTitle.includes('bassjackers') || tTitle.includes('ashworth')) {
    score -= 750;
  }

  if (isLiveRequested) {
    if (tTitle.includes('live') || tTitle.includes('concert')) score += 750;
    else score -= 900;
  }

  // HEAVY PENALTIES FOR NON-ORIGINAL VERSIONS (Remix, Live, Concert, Cover, Karaoke, Tribute, Slowed)
  const junkTerms = [
    'cover', 'karaoke', 'instrumental', 'tribute', 'parodi', 'parody',
    'sped up', 'speed up', 'slowed', 'reverb', 'nightcore', 'reaction',
    'tutorial', 'originally performed', 'in the style of', 'backing track',
    'guitar cover', 'piano cover', 'acoustic cover'
  ];

  for (const term of junkTerms) {
    if (!qNorm.includes(term)) {
      if (tTitle.includes(term)) score -= 850;
      if (tAlbum.includes(term)) score -= 450;
      if (tArtist.includes(term)) score -= 950;
    } else {
      score += 300;
    }
  }

  if (!isRemixRequested && !qNorm.includes('remix') && tTitle.includes('remix')) {
    score -= 850;
  }
  if (!isLiveRequested && !isAcousticRequested && !qNorm.includes('live') &&
      (tTitle.includes('live') || tTitle.includes('concert') || tTitle.includes('konser'))) {
    score -= 850;
  }

  const isMvTitle = tTitle.includes('music video') || tTitle.includes('official music video') || tTitle.includes('official video') || tTitle.includes('video klip') || tTitle.includes('short film') || /\b(official mv|m\/v)\b/i.test(tTitle);
  if (!qNorm.includes('video') && !qNorm.includes('mv') && isMvTitle) {
    score -= 1200; // Avoid Music Videos (often have long intros/skits instead of going straight to the song)
  }

  // STUDIO ORIGINAL BONUS
  if (!tTitle.includes('remix') && !tTitle.includes('live') && !tTitle.includes('cover') && !tTitle.includes('karaoke') && !isMvTitle) {
    score += 250;
  }
  if (tTitle.includes('official audio') || (!isMvTitle && (tTitle.includes('official') || tTitle.includes('original')))) {
    score += 200;
  }

  return score;
}

const _ytMatchCache = new Map();

export const musicApi = {
  /**
   * Resolve Full Song YouTube Video ID & Duration (with title/artist context, exclude list & multi-search fallback)
   */
  async resolveYouTubeMatch(title, artist, duration, excludeVideoIds = []) {
    if (!title) return null;
    const cleanText = (s) => (s || '')
      .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
      .replace(/◐/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const cleanTitle = cleanText(title);
    const cleanArtist = cleanText(artist);
    const excludeSet = new Set(Array.isArray(excludeVideoIds) ? excludeVideoIds.filter(Boolean) : []);
    const cacheKey = `${cleanTitle.toLowerCase()}___${cleanArtist.toLowerCase()}`;

    if (_ytMatchCache.has(cacheKey)) {
      const cached = _ytMatchCache.get(cacheKey);
      if (cached && cached.videoId && !excludeSet.has(cached.videoId)) {
        return cached;
      }
    }

    const excludeParam = excludeSet.size > 0 ? `&exclude=${encodeURIComponent([...excludeSet].join(','))}` : '';
    const durParam = duration ? `&duration=${encodeURIComponent(duration)}` : '';
    const titleParam = `&title=${encodeURIComponent(cleanTitle)}`;
    const artistParam = cleanArtist ? `&artist=${encodeURIComponent(cleanArtist)}` : '';

    try {
      const q = `${cleanTitle} ${cleanArtist}`.trim();
      const res = await fetch(`/api/yt/search?q=${encodeURIComponent(q)}${titleParam}${artistParam}${durParam}${excludeParam}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.videoId && !excludeSet.has(data.videoId)) {
          if (data.thumbnail) {
            data.thumbnail = getHighResArtworkUrl(data.thumbnail);
          }
          _ytMatchCache.set(cacheKey, data);
          return data;
        }
      }
    } catch (e) {
      console.warn('YouTube backend resolver lookup failed:', e);
    }

    // Retry with core title + exclude if primary lookup failed
    try {
      const coreTitle = cleanTitle
        .replace(/\s*[\(\[](feat|ft|with|prod\.)[^\)\]]*[\)\]]/gi, '')
        .replace(/\s*-\s*(remastered.*|acoustic|live|version).*/gi, '')
        .trim() || cleanTitle;
      const qAlt = `${coreTitle} ${cleanArtist}`.trim();
      const res = await fetch(`/api/yt/search?q=${encodeURIComponent(qAlt)}&title=${encodeURIComponent(coreTitle)}${artistParam}${durParam}${excludeParam}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.videoId && !excludeSet.has(data.videoId)) {
          if (data.thumbnail) {
            data.thumbnail = getHighResArtworkUrl(data.thumbnail);
          }
          _ytMatchCache.set(cacheKey, data);
          return data;
        }
      }
    } catch (_) {}

    // Fallback to /api/yt/search-multi (returns multiple embeddable song matches)
    try {
      const firstArtist = cleanArtist.split(',')[0].split('ft.')[0].split('feat.')[0].trim().toLowerCase();
      const qMulti = `${cleanTitle} ${cleanArtist}`.trim();
      const res = await fetch(`/api/yt/search-multi?q=${encodeURIComponent(qMulti)}`);
      if (res.ok) {
        const data = await res.json();
        const songs = Array.isArray(data?.songs) ? data.songs : [];
        const available = songs.filter((s) => s?.videoId && !excludeSet.has(s.videoId));
        const match = (firstArtist
          ? available.find((s) =>
              (s.artist || '').toLowerCase().includes(firstArtist) ||
              (s.title || '').toLowerCase().includes(firstArtist)
            )
          : null) || available[0];
        if (match) {
          const result = {
            videoId: match.videoId,
            title: match.title || cleanTitle,
            artist: match.artist || cleanArtist,
            duration: match.duration || duration || 180,
            thumbnail: getHighResArtworkUrl(match.artwork || ''),
          };
          _ytMatchCache.set(cacheKey, result);
          return result;
        }
      }
    } catch (_) {}

    // Final free-text fallback without strict title/artist constraints
    try {
      const firstArtist = cleanArtist.split(',')[0].split('ft.')[0].split('feat.')[0].trim();
      const qFree = `${cleanTitle} ${firstArtist}`.trim();
      const res = await fetch(`/api/yt/search?q=${encodeURIComponent(qFree)}${excludeParam}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.videoId && !excludeSet.has(data.videoId)) {
          if (data.thumbnail) {
            data.thumbnail = getHighResArtworkUrl(data.thumbnail);
          }
          _ytMatchCache.set(cacheKey, data);
          return data;
        }
      }
    } catch (_) {}

    return null;
  },

  /**
   * Search both Songs and Artists across YouTube Music, iTunes, and Deezer
   */
  async searchAll(query) {
    if (!query || !query.trim()) return { songs: [], artists: [] };

    try {
      const q = query.trim();
      const qLower = q.toLowerCase();
      const isKaraokeReq = qLower.includes('karaoke') || qLower.includes('backing track');
      const isInstrumentalReq = qLower.includes('instrumental') || qLower.includes('instrumen');
      const isCoverReq = qLower.includes('cover');
      const isSlowedReq = qLower.includes('slowed') || qLower.includes('reverb') || qLower.includes('sped up');

      const isAllowedCandidate = (s) => {
        if (!s || !s.title) return false;
        if (isKaraokeReq || isInstrumentalReq || isCoverReq || isSlowedReq) return true;
        return isCleanPopularTrack(s, { maxDuration: 900 });
      };

      // 1. YouTube Music backend multi-search
      const ytPromise = fetch(`/api/yt/search-multi?q=${encodeURIComponent(q)}`)
        .then(r => r.ok ? r.json() : { songs: [], artists: [] })
        .catch(() => ({ songs: [], artists: [] }));

      // 2. iTunes Global Search (Worldwide hits indexing)
      const itunesPromise = fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=25`)
        .then(r => r.ok ? r.json() : { results: [] })
        .catch(() => ({ results: [] }));

      // 3. Deezer Global Music Catalog (90M+ tracks)
      const deezerPromise = fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=20`)
        .then(r => r.ok ? r.json() : { data: [] })
        .catch(() => ({ data: [] }));

      const [ytData, itunesData, deezerData] = await Promise.all([ytPromise, itunesPromise, deezerPromise]);

      const itunesTracks = (itunesData.results || []).map(item => this.formatTrack(item));

      const deezerTracks = (deezerData.data || []).map(item => ({
        id: `dz_${item.id}`,
        title: item.title || '',
        artist: item.artist?.name || '',
        album: item.album?.title || 'Single',
        artwork: getHighResArtworkUrl(item.album?.cover_big || item.album?.cover_medium || DEFAULT_ARTWORK),
        originalArtwork: item.album?.cover_medium || DEFAULT_ARTWORK,
        duration: item.duration || 180,
        genre: 'Pop',
        audioUrl: '',
      }));

      const ytSongs = (ytData.songs || []).map((s, idx) => ({
        id: s.videoId || s.id,
        videoId: s.videoId || s.id,
        title: s.title,
        artist: s.artist,
        album: s.album || 'Single',
        artwork: getHighResArtworkUrl(s.artwork) || DEFAULT_ARTWORK,
        duration: s.duration || 180,
        genre: 'Pop',
        audioUrl: '',
        ytRank: idx,
      }));

      // Deduplicate and rank all candidates prioritizing verified studio original tracks
      const map = new Map();

      // Prioritize ytSongs first to retain clean videoId & YouTube Music rank
      for (const s of ytSongs) {
        if (!isAllowedCandidate(s)) continue;
        const key = `${normalizeSearchText(s.title)}___${normalizeSearchText(s.artist)}`;
        map.set(key, s);
      }

      for (const s of [...itunesTracks, ...deezerTracks]) {
        if (!isAllowedCandidate(s)) continue;
        const key = `${normalizeSearchText(s.title)}___${normalizeSearchText(s.artist)}`;
        if (map.has(key)) {
          const existing = map.get(key);
          if (!existing.album || existing.album === 'Single') {
            existing.album = s.album;
          }
          if (s.artwork && !existing.artwork) {
            existing.artwork = s.artwork;
          }
        } else {
          map.set(key, s);
        }
      }

      const uniqueSongs = Array.from(map.values());

      // Sort by Studio Original Relevance: Famous original songs and lyric matches on top!
      uniqueSongs.sort((a, b) => calculateSearchRelevance(b, q) - calculateSearchRelevance(a, q));

      return {
        songs: uniqueSongs,
        artists: ytData.artists || [],
        albums: ytData.albums || [],
        suggestions: ytData.suggestions || [],
      };
    } catch (e) {
      console.error('searchAll error:', e);
      return { songs: [], artists: [], albums: [], suggestions: [] };
    }
  },

  /**
   * Fast Spotify-style typeahead search suggestions
   */
  async getSearchSuggestions(query) {
    if (!query || !query.trim()) return [];
    try {
      const res = await fetch(`/api/yt/search-multi?mode=suggest&q=${encodeURIComponent(query.trim())}`);
      if (!res.ok) return [];
      const data = await res.json();
      return data.suggestions || [];
    } catch {
      return [];
    }
  },

  /**
   * Get artist details and their popular singles/songs
   */
  async getArtistDetails(artistId, artistName) {
    try {
      const res = await fetch(`/api/yt/artist?id=${encodeURIComponent(artistId || '')}&name=${encodeURIComponent(artistName || '')}`);
      if (res.ok) {
        const data = await res.json();
        return data; // { artist, topSongs, allSongs }
      }
    } catch (e) {
      console.error('getArtistDetails error:', e);
    }

    // Fallback if needed
    const songs = await this.searchTracks(artistName, 12);
    return {
      artist: {
        id: artistId || 'art-' + encodeURIComponent(artistName),
        name: artistName,
        headerBanner: songs[0]?.artwork || DEFAULT_ARTWORK,
        avatar: songs[0]?.artwork || DEFAULT_ARTWORK,
        monthlyListeners: '4,9 jt pendengar bulanan',
        verified: true,
      },
      topSongs: songs.slice(0, 5),
      allSongs: songs,
    };
  },

  /**
   * Search tracks by keyword (uses combined searchAll with studio original ranking)
   */
  async searchTracks(query, limit = 25) {
    if (!query || !query.trim()) return [];

    try {
      const data = await this.searchAll(query);
      if (data.songs && data.songs.length > 0) {
        return data.songs.slice(0, limit);
      }
    } catch (e) {
      console.warn('searchTracks combined failed, trying fallback:', e);
    }

    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query.trim())}&entity=song&limit=${limit}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Search request failed');

      const data = await res.json();
      const list = (data.results || []).map(item => this.formatTrack(item));
      list.sort((a, b) => calculateSearchRelevance(b, query) - calculateSearchRelevance(a, query));
      return list;
    } catch (e) {
      console.error('Music search error:', e);
      return [];
    }
  },

  /**
   * Search for single track to match an imported title/artist
   */
  async findTrackMatch(title, artist) {
    const q = `${title} ${artist || ''}`.trim();
    const results = await this.searchTracks(q, 5);
    if (results.length > 0) return results[0];

    // Fallback search with title only
    const titleOnlyResults = await this.searchTracks(title, 3);
    return titleOnlyResults[0] || null;
  },

  /**
   * Extract YouTube Video ID from any URL, share link, or raw ID.
   * Handles: youtu.be, music.youtube.com, m.youtube.com, shorts, embed, and share text with embedded links.
   */
  extractYouTubeId(input) {
    if (!input || typeof input !== 'string') return null;
    const clean = input.trim();

    // 1. Support share message text with embedded URL (e.g. "Check out this song: https://youtu.be/...")
    const urlMatch = clean.match(/https?:\/\/[^\s]+/i);
    let target = urlMatch ? urlMatch[0] : clean;
    target = target.replace(/[\.,!?;:)\>\]"']+$/, '');

    try {
      const url = new URL(target.startsWith('http') ? target : `https://${target}`);
      let videoId = url.searchParams.get('v');
      if (!videoId) {
        if (url.hostname.includes('youtu.be')) {
          const parts = url.pathname.split('/').filter(Boolean);
          videoId = parts[0];
        } else if (url.pathname.includes('/shorts/') || url.pathname.includes('/embed/') || url.pathname.includes('/live/') || url.pathname.includes('/v/')) {
          const parts = url.pathname.split('/').filter(Boolean);
          videoId = parts[parts.length - 1];
        }
      }
      if (videoId) {
        if (videoId.includes('?')) videoId = videoId.split('?')[0];
        if (videoId.includes('&')) videoId = videoId.split('&')[0];
        if (/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return videoId;
      }
    } catch (_) {}

    // 2. Regex fallback for non-standard formats
    const match = target.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|watch\?.*v=|shorts\/|live\/))([a-zA-Z0-9_-]{11})/i);
    if (match) return match[1];
    if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
    return null;
  },

  /**
   * Resolve YouTube URL or Query into a playable Track
   */
  async resolveYouTubeImport(urlOrQuery) {
    if (!urlOrQuery || typeof urlOrQuery !== 'string') return null;
    const clean = urlOrQuery.trim();
    const videoId = this.extractYouTubeId(clean);

    if (videoId) {
      try {
        const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
        const res = await fetch(oembedUrl);
        if (res.ok) {
          const data = await res.json();
          let rawTitle = data.title || 'YouTube Music';
          let artist = data.author_name || 'YouTube';
          let title = rawTitle;

          // If title is "Artist - Title" format
          if (rawTitle.includes(' - ')) {
            const parts = rawTitle.split(' - ');
            artist = parts[0].trim();
            title = parts.slice(1).join(' - ').trim();
          }

          // Clean common video tag strings
          title = title.replace(/\(Official (Music )?Video\)/gi, '')
                       .replace(/\[Official (Music )?Video\]/gi, '')
                       .replace(/\(Official Audio\)/gi, '')
                       .replace(/\[Official Audio\]/gi, '')
                       .replace(/\(Lyric(s)? Video\)/gi, '')
                       .replace(/\[Lyric(s)? Video\]/gi, '')
                       .trim();

          return {
            id: `yt_${videoId}`,
            title,
            artist,
            album: 'YouTube Import',
            artwork: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            originalArtwork: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            audioUrl: '',
            videoId: videoId,
            duration: 210,
            genre: 'YouTube Import',
            releaseYear: new Date().getFullYear().toString(),
            isYouTubeImport: true,
          };
        }
      } catch (e) {
        console.warn('YouTube oEmbed resolve error:', e);
      }

      // Direct fallback - We have videoId, so NEVER fail
      return {
        id: `yt_${videoId}`,
        title: `YouTube Video (${videoId})`,
        artist: 'YouTube',
        album: 'YouTube Import',
        artwork: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        audioUrl: '',
        videoId: videoId,
        duration: 210,
        genre: 'YouTube Import',
        releaseYear: new Date().getFullYear().toString(),
        isYouTubeImport: true,
      };
    }

    // If it's a playlist URL (list=...), extract and resolve the first track or import the playlist
    if (clean.includes('list=')) {
      const plMatch = clean.match(/[?&]list=([^#&?]+)/);
      if (plMatch) {
        try {
          const plRes = await fetch(`/api/yt/playlist?id=${encodeURIComponent(plMatch[1])}&_t=${Date.now()}`);
          if (plRes.ok) {
            const plData = await plRes.json();
            if (plData.tracks && plData.tracks.length > 0) {
              const first = plData.tracks[0];
              return {
                id: first.id,
                title: first.title,
                artist: first.artist,
                album: plData.name || 'YouTube Playlist',
                artwork: first.artwork || plData.cover || DEFAULT_ARTWORK,
                audioUrl: '',
                videoId: first.videoId,
                duration: first.duration || 210,
                genre: 'YouTube Playlist',
                releaseYear: new Date().getFullYear().toString(),
                isYouTubeImport: true,
                playlistTracks: plData.tracks,
                playlistName: plData.name,
              };
            }
          }
        } catch (_) {}
      }
    }

    // If query string instead of direct link, resolve via backend search
    try {
      const match = await this.resolveYouTubeMatch(clean, '');
      if (match && match.videoId) {
        return {
          id: `yt_${match.videoId}`,
          title: match.title || clean,
          artist: match.artist || 'YouTube',
          album: 'YouTube Search',
          artwork: match.thumbnail || `https://i.ytimg.com/vi/${match.videoId}/hqdefault.jpg`,
          audioUrl: '',
          videoId: match.videoId,
          duration: match.duration || 210,
          genre: 'YouTube Import',
          releaseYear: new Date().getFullYear().toString(),
          isYouTubeImport: true,
        };
      }

      // Catalog fallback (iTunes/Deezer -> YouTube match)
      const tracks = await this.searchTracks(clean, 2);
      if (tracks && tracks.length > 0) {
        const top = tracks[0];
        const topMatch = await this.resolveYouTubeMatch(top.title, top.artist, top.duration);
        if (topMatch && topMatch.videoId) {
          return {
            ...top,
            videoId: topMatch.videoId,
            duration: topMatch.duration || top.duration,
            artwork: topMatch.thumbnail || top.artwork,
            isYouTubeImport: true,
          };
        }
        return {
          ...top,
          isYouTubeImport: true,
        };
      }
    } catch (_) {}

    return null;
  },

  /**
   * Search Tracks by Lyrics snippet (using YouTube Music full lyrics indexing + LRCLIB)
   */
  async searchTracksByLyrics(lyricsQuery) {
    if (!lyricsQuery || !lyricsQuery.trim()) return [];
    const q = lyricsQuery.trim();

    try {
      const ytPromise = fetch(`/api/yt/search-multi?q=${encodeURIComponent(q)}`)
        .then(r => r.ok ? r.json() : null)
        .catch(() => null);

      const lrclibPromise = fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`)
        .then(r => r.ok ? r.json() : [])
        .catch(() => []);

      const [ytData, lrcData] = await Promise.all([ytPromise, lrclibPromise]);

      const results = [];
      const seen = new Set();

      if (ytData?.songs && Array.isArray(ytData.songs)) {
        for (const s of ytData.songs) {
          if (!s || !s.title) continue;
          const key = `${s.title.toLowerCase().trim()}_${(s.artist || '').toLowerCase().trim()}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              ...s,
              isLyricMatch: true,
              lyricSnippet: q,
            });
          }
        }
      }

      if (Array.isArray(lrcData)) {
        for (const item of lrcData) {
          if (!item.trackName || !item.artistName) continue;
          const key = `${item.trackName.toLowerCase().trim()}_${item.artistName.toLowerCase().trim()}`;
          if (!seen.has(key)) {
            seen.add(key);
            results.push({
              id: `lrc_${item.id}`,
              title: item.trackName,
              artist: item.artistName,
              album: item.albumName || 'Single',
              artwork: DEFAULT_ARTWORK,
              audioUrl: '',
              videoId: null,
              duration: item.duration ? Math.round(item.duration) : 180,
              isLyricMatch: true,
              lyricSnippet: q,
            });
          }
        }
      }

      if (results.length > 0) return results.slice(0, 20);
      return await this.searchTracks(`${q} lagu`, 10);
    } catch (e) {
      console.warn('searchTracksByLyrics error:', e);
      return [];
    }
  },

  /**
   * Format raw iTunes API track into clean app format
   */
  formatTrack(item) {
    let artwork = DEFAULT_ARTWORK;
    if (item.artworkUrl100) {
      artwork = getHighResArtworkUrl(item.artworkUrl100);
    }

    return {
      id: item.trackId ? item.trackId.toString() : 't-' + Math.random().toString(36).substr(2, 9),
      title: item.trackName || 'Unknown Title',
      artist: item.artistName || 'Unknown Artist',
      album: item.collectionName || 'Single',
      artwork: artwork,
      originalArtwork: item.artworkUrl100 || DEFAULT_ARTWORK,
      audioUrl: item.previewUrl || '',
      videoId: null, // Will be filled dynamically by YouTube Matcher
      duration: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 180,
      genre: item.primaryGenreName || 'Pop',
      releaseYear: item.releaseDate ? item.releaseDate.slice(0, 4) : '2024',
    };
  },

  /**
   * Fetch Live Trending Tracks blending verified 2016-2018 Gen Z hits + Indonesian favorites with live clean charts
   */
  async fetchTrendingTracks() {
    const genZIntlShuffled = [...THROWBACK_2016_2018_INTL_TRACKS].sort(() => Math.random() - 0.5);
    const genZIndoShuffled = [...GENZ_INDO_POPULAR_TRACKS].sort(() => Math.random() - 0.5);
    const curatedMix = [];
    const seenKeys = new Set();

    const pushUnique = (t, strictCategory = null) => {
      if (!t || !t.title || !t.artist) return;
      if (!isCleanPopularTrack(t, { maxDuration: 900 })) return;
      if (strictCategory && !passesRandomPopularityFilter(t, strictCategory)) return;
      const k = `${normalizeSearchText(t.title)}___${normalizeSearchText(t.artist)}`;
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        curatedMix.push(t);
      }
    };

    // Interleave verified Gen Z Throwback 2016-2018 global & Indo mega-hits first
    for (let i = 0; i < 8; i++) {
      if (genZIntlShuffled[i]) pushUnique(genZIntlShuffled[i], 'INTL');
      if (genZIndoShuffled[i]) pushUnique(genZIndoShuffled[i], 'ID');
    }

    try {
      // Blend with live global & Indonesian chart tracks that pass popularity & anti-impostor filters
      const [dzRes, itIdRes] = await Promise.all([
        fetch('https://api.deezer.com/chart/0/tracks?limit=25').then(r => r.ok ? r.json() : { data: [] }).catch(() => ({ data: [] })),
        fetch('https://itunes.apple.com/id/rss/topsongs/limit=20/json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
      ]);

      for (const item of (dzRes?.data || [])) {
        if (!item?.title || !item?.artist?.name) continue;
        const cand = {
          id: `dz_${item.id}`,
          title: item.title,
          artist: item.artist.name,
          album: item.album?.title || 'Single',
          artwork: getHighResArtworkUrl(item.album?.cover_big || item.album?.cover_medium || DEFAULT_ARTWORK),
          duration: item.duration || 180,
          genre: 'Pop',
          audioUrl: '',
          videoId: null,
          popularity: item.rank || 500000,
        };
        pushUnique(cand, detectRandomCategory(cand));
      }

      const idFeed = Array.isArray(itIdRes?.feed?.entry) ? itIdRes.feed.entry : [];
      for (const entry of idFeed) {
        const title = entry?.['im:name']?.label;
        const artist = entry?.['im:artist']?.label;
        if (!title || !artist) continue;
        const images = entry?.['im:image'] || [];
        const rawArt = images[images.length - 1]?.label || DEFAULT_ARTWORK;
        const rawId = entry?.id?.attributes?.['im:id'] || `${title}_${artist}`;
        const cand = {
          id: `it_chart_${rawId}`,
          title,
          artist,
          album: entry?.['im:collection']?.['im:name']?.label || 'Single',
          artwork: getHighResArtworkUrl(rawArt.replace(/\/\d+x\d+bb\./i, '/1000x1000bb.')),
          duration: 200,
          genre: entry?.category?.attributes?.label || 'Pop',
          audioUrl: '',
          videoId: null,
        };
        pushUnique(cand, 'ID');
      }
    } catch (e) {
      console.warn('Live charts fetch note:', e);
    }

    if (curatedMix.length < 24) {
      for (const t of [...genZIntlShuffled, ...genZIndoShuffled]) {
        pushUnique(t);
        if (curatedMix.length >= 24) break;
      }
    }

    return curatedMix.slice(0, 24);
  },

  /**
   * Smart Next / Autoplay: Intelligently finds famous, popular tracks related to current track and playlist
   * strictly filtering out skipped tracks, penalized artists, and recently played songs.
   * Guarantees a generous batch of 25-35 recommendations for a deep, non-exhausting queue.
   */
  async getSmartRecommendations(currentTrack, existingQueue = [], targetCount = 30) {
    if (!currentTrack) return [];
    // Request plenty of candidates from radio engine so post-deduplication yields targetCount
    const radioTracks = await this.getArtistGenreRadio(currentTrack, targetCount + 20, existingQueue);
    
    // Only exclude currently playing track and immediate upcoming items (not past dead queue items)
    const upcomingSlice = Array.isArray(existingQueue) ? existingQueue.slice(-10) : [];
    const excludeIds = new Set([String(currentTrack.id || ''), ...upcomingSlice.map(t => String(t.id || ''))]);
    const excludeTitles = new Set([
      (currentTrack.title || '').toLowerCase().trim(),
      ...upcomingSlice.map(t => (t.title || '').toLowerCase().trim())
    ]);
    const historyExclusions = storageService.getRecentExclusionKeys(6);

    const result = [];
    const seen = new Set();

    // 1. First pass: strict filter (no current/upcoming duplicates, no immediate back-to-back repeats)
    for (const t of radioTracks) {
      if (result.length >= targetCount) break;
      const idStr = String(t.id || '');
      const cleanT = (t.title || '').toLowerCase().trim();
      const pairKey = `${cleanT}:::${(t.artist || '').toLowerCase().trim()}`;

      if (excludeIds.has(idStr) || excludeTitles.has(cleanT) || seen.has(idStr) || seen.has(cleanT)) continue;
      if (historyExclusions.has(pairKey)) continue;

      seen.add(idStr);
      seen.add(cleanT);
      result.push(t);
    }

    // 2. Guarantee volume: If result is still fewer than targetCount, backfill from clean radio tracks
    if (result.length < targetCount) {
      for (const t of radioTracks) {
        if (result.length >= targetCount) break;
        const idStr = String(t.id || '');
        const cleanT = (t.title || '').toLowerCase().trim();
        if (idStr !== String(currentTrack.id || '') && !seen.has(idStr) && !seen.has(cleanT)) {
          seen.add(idStr);
          seen.add(cleanT);
          result.push(t);
        }
      }
    }

    return result.slice(0, targetCount);
  },

  /**
   * Search Radio Mode / Smart Autoplay Engine:
   * Generates a context-aware randomized queue of TOP POPULAR, FAMOUS songs matching the artist or peer hitmakers.
   * Dynamically adapts to user taste profile, skips, and negative feedback with zero repetition across cycles.
   */
  async getArtistGenreRadio(track, limit = 35, playlistContext = []) {
    if (!track) return [];
    const targetId = track.id ? String(track.id) : '';
    const targetTitle = (track.title || '').toLowerCase().trim();
    const targetArtist = (track.artist || '').toLowerCase().trim();
    const targetAlbum = (track.album || '').toLowerCase().trim();
    const targetGenre = (track.genre || '').toLowerCase().trim();

    try {
      const seen = new Set();
      if (targetId) seen.add(targetId);
      seen.add(targetTitle);

      // 1. Fetch user taste profile, skipped tracks, and recent session exclusions
      let taste = null;
      let historyExclusions = new Set();
      try {
        taste = storageService.getTasteProfile();
        historyExclusions = storageService.getRecentExclusionKeys(6);
      } catch (err) {
        console.warn('Taste retrieval in radio:', err);
      }

      const skippedKeys = taste?.skippedTrackKeys || new Set();
      const penalizedArtists = taste?.penalizedArtists || {};

      // Helper to check if a track is skipped (only skip the exact track, never ban the whole artist!)
      const isNegativeFeedback = (t) => {
        if (!t) return true;
        const idStr = String(t.id || '');
        const cleanT = (t.title || '').toLowerCase().trim();
        const artKey = (t.artist || '').toLowerCase().trim();
        const pairKey = `${cleanT}:::${artKey}`;

        if (skippedKeys.has(idStr) || skippedKeys.has(pairKey)) return true;
        return false;
      };

      // 2. Precise region, vibe & ID/INTL category detection (prevents cross-genre/cross-language mixing)
      const targetRegion = detectTrackRegion(track.artist, track.title, track.genre, track.album);
      const targetCategory = detectRandomCategory(track);

      // 3. Identify peer hitmakers and prioritize non-penalized artists first without dropping any hitmaker
      const peerArtists = getSimilarArtists(track.artist, track.genre, playlistContext, track.title, track.album);
      peerArtists.sort((a, b) => (penalizedArtists[a.toLowerCase()] || 0) - (penalizedArtists[b.toLowerCase()] || 0));

      // Extract primary artist name cleanly (e.g. "Kim Taeri" from "Kim Taeri, Nam Joo-hyuk, 보나...")
      const primaryArtist = (track.artist || '')
        .replace(/\s*\(feat\..*?\)/i, '')
        .replace(/\s*\[feat\..*?\]/i, '')
        .replace(/\s*feat\..*$/i, '')
        .split(/[,&/x]/)[0]
        .trim();

      // 4. Fetch user's frequently played & liked songs (STRICTLY matching target region & NOT skipped!)
      const userFavoriteHits = [];
      try {
        const liked = storageService.getLikedTracks() || [];
        const mostPlayed = taste?.mostPlayedTracks || [];
        const userPool = [...liked, ...mostPlayed];

        for (const t of userPool) {
          if (!t || !t.id || !t.title) continue;
          const artLower = (t.artist || '').toLowerCase();
          const cleanT = (t.title || '').toLowerCase().trim();
          if (seen.has(t.id) || seen.has(cleanT) || isNegativeFeedback(t)) continue;

          // STRICT REGION & CATEGORY CHECK: Keep ID strictly Indonesian and INTL strictly International
          const itemRegion = detectTrackRegion(t.artist, t.title, t.genre, t.album);
          if (detectRandomCategory(t) !== targetCategory) continue;
          if (itemRegion !== targetRegion && !(targetCategory === 'ID' && itemRegion.startsWith('indo-'))) continue;

          // If track belongs to the target artist or matching genre peers
          const isArtistMatch = primaryArtist && (artLower.includes(primaryArtist.toLowerCase()) || primaryArtist.toLowerCase().includes(artLower));
          const isPeerMatch = peerArtists.some(p => artLower.includes(p.toLowerCase()));

          if ((isArtistMatch || isPeerMatch) && passesRandomPopularityFilter(t, targetCategory)) {
            seen.add(t.id);
            seen.add(cleanT);
            userFavoriteHits.push(t);
          }
        }
      } catch (err) {
        console.warn('Taste profile lookup in radio:', err);
      }

      // 5. Broad Queries based on track context for rich volume:
      // A. Primary artist's hits (up to 25 hits)
      const artistQuery = primaryArtist || track.artist;
      const artistSearchPromise = artistQuery ? this.searchTracks(artistQuery, 25).catch(() => []) : Promise.resolve([]);

      // B. Album / Soundtrack context (up to 20 hits)
      let albumSearchPromise = Promise.resolve([]);
      const isSoundtrack = targetRegion === 'k-ost' || targetAlbum.includes('ost') || targetAlbum.includes('soundtrack') || targetGenre.includes('soundtrack');
      if (isSoundtrack && track.album && track.album !== 'Single' && !track.album.includes('Unknown')) {
        albumSearchPromise = this.searchTracks(track.album, 20).catch(() => []);
      }

      // C. Peer hitmakers (query 8-10 peers in parallel)
      const selectedPeers = [...peerArtists].slice(0, 10);
      const peerPromises = selectedPeers.map(peer => {
        const q = (targetRegion === 'k-ost' && !peer.toLowerCase().includes('ost')) ? `${peer} OST` : peer;
        return this.searchTracks(q, 10).catch(() => []);
      });

      const [artistSearch, albumSearch, ...peerResults] = await Promise.all([
        artistSearchPromise,
        albumSearchPromise,
        ...peerPromises,
      ]);

      // Collect album/soundtrack hits (same drama / same album)
      const cleanAlbumHits = [];
      for (const t of albumSearch) {
        const cleanT = (t.title || '').toLowerCase().trim();
        const songRegion = detectTrackRegion(t.artist, t.title, t.genre, t.album);
        const isRegionCoherent = detectRandomCategory(t) === targetCategory && (songRegion === targetRegion || (targetRegion === 'k-ost' && (songRegion === 'kpop' || songRegion === 'k-indie')) || (targetCategory === 'ID' && songRegion.startsWith('indo-')));
        if (isRegionCoherent && passesRandomPopularityFilter(t, targetCategory) && !seen.has(t.id) && !seen.has(cleanT) && !isNegativeFeedback(t)) {
          seen.add(t.id);
          seen.add(cleanT);
          cleanAlbumHits.push(t);
        }
      }
      const sampledAlbumHits = cleanAlbumHits.sort(() => Math.random() - 0.5).slice(0, 10);

      // Collect artist's TOP popular tracks (top 6 studio hits only, artist verified)
      const cleanArtistHits = [];
      for (const t of artistSearch) {
        const cleanT = (t.title || '').toLowerCase().trim();
        const songRegion = detectTrackRegion(t.artist, t.title, t.genre, t.album);
        const isRegionCoherent = detectRandomCategory(t) === targetCategory && (songRegion === targetRegion || (targetRegion === 'k-ost' && (songRegion === 'kpop' || songRegion === 'k-indie')) || (targetCategory === 'ID' && songRegion.startsWith('indo-')));
        const matchesArtist = !artistQuery || artistMatchesQuery(t.artist, artistQuery, t, targetRegion);
        if (matchesArtist && isRegionCoherent && passesRandomPopularityFilter(t, targetCategory) && !seen.has(t.id) && !seen.has(cleanT) && !isNegativeFeedback(t)) {
          seen.add(t.id);
          seen.add(cleanT);
          cleanArtistHits.push(t);
          if (cleanArtistHits.length >= 6) break;
        }
      }
      const sampledArtistHits = cleanArtistHits.sort(() => Math.random() - 0.5).slice(0, 6);

      // Collect peer hitmakers' TOP popular tracks (top 6 per peer before sampling up to 4)
      const sampledPeerHits = [];
      peerResults.forEach((peerSongs, idx) => {
        const peerName = selectedPeers[idx] || '';
        const cleanPeers = [];
        for (const t of peerSongs) {
          const cleanT = (t.title || '').toLowerCase().trim();
          const songRegion = detectTrackRegion(t.artist, t.title, t.genre, t.album);
          const sameCategory = detectRandomCategory(t) === targetCategory;
          const matchesPeer = !peerName || artistMatchesQuery(t.artist, peerName, t, targetRegion);
          if (matchesPeer && sameCategory && (songRegion === targetRegion || (targetCategory === 'ID' && songRegion.startsWith('indo-'))) && passesRandomPopularityFilter(t, targetCategory) && !seen.has(t.id) && !seen.has(cleanT) && !isNegativeFeedback(t)) {
            seen.add(t.id);
            seen.add(cleanT);
            cleanPeers.push(t);
            if (cleanPeers.length >= 6) break;
          }
        }
        const sampled = cleanPeers.sort(() => Math.random() - 0.5).slice(0, 4);
        sampledPeerHits.push(...sampled);
      });

      // Curated Gen Z & Throwback 2016-2018 Hit Injection so Randomize always features recognizable anthems
      const curatedRegionalHits = [];
      if (targetCategory === 'INTL' && targetRegion.startsWith('western-')) {
        const regionFirst = THROWBACK_2016_2018_INTL_TRACKS.filter(
          (t) => detectTrackRegion(t.artist, t.title, t.genre, t.album) === targetRegion
        ).sort(() => Math.random() - 0.5);
        const globalWestern = THROWBACK_2016_2018_INTL_TRACKS.filter(
          (t) => detectRandomCategory(t) === 'INTL'
        ).sort(() => Math.random() - 0.5);
        for (const t of [...regionFirst, ...globalWestern]) {
          if (curatedRegionalHits.length >= 18) break;
          const cleanT = (t.title || '').toLowerCase().trim();
          if (!seen.has(t.id) && !seen.has(cleanT) && !isNegativeFeedback(t)) {
            seen.add(t.id);
            seen.add(cleanT);
            curatedRegionalHits.push(t);
          }
        }
      } else if (targetCategory === 'ID') {
        const shuffledIndoCurated = [...THROWBACK_2016_2018_INDO_TRACKS, ...GENZ_INDO_POPULAR_TRACKS].sort(() => Math.random() - 0.5);
        for (const t of shuffledIndoCurated) {
          if (curatedRegionalHits.length >= 16) break;
          const cleanT = (t.title || '').toLowerCase().trim();
          if (!seen.has(t.id) && !seen.has(cleanT) && !isNegativeFeedback(t)) {
            seen.add(t.id);
            seen.add(cleanT);
            curatedRegionalHits.push(t);
          }
        }
      }

      // Shuffle peer hits
      sampledPeerHits.sort(() => Math.random() - 0.5);

      // Combine candidates: same album/OST, artist hits, peer hits, and curated Gen Z 2016-2018 hits
      const combinedCandidates = [...sampledAlbumHits, ...sampledArtistHits, ...sampledPeerHits, ...curatedRegionalHits];

      // Anti-repetition filter across immediate recent plays
      const freshCandidates = combinedCandidates.filter(t => {
        const cleanT = cleanTrackTitle(t.title || '').toLowerCase().trim();
        const pairKey = `${cleanT}:::${(t.artist || '').toLowerCase().trim()}`;
        return !recentRadioHistory.has(cleanT) && !historyExclusions.has(pairKey);
      });

      // Assemble poolToSpread without dropping candidates if fresh is under limit
      const poolToSpread = [...freshCandidates];
      const existingKeys = new Set(poolToSpread.map(t => `${cleanTrackTitle(t.title || '').toLowerCase()}:::${(t.artist || '').toLowerCase()}`));
      for (const t of combinedCandidates) {
        if (poolToSpread.length >= limit) break;
        const k = `${cleanTrackTitle(t.title || '').toLowerCase()}:::${(t.artist || '').toLowerCase()}`;
        if (!existingKeys.has(k) && !isNegativeFeedback(t)) {
          existingKeys.add(k);
          poolToSpread.push(t);
        }
      }

      // Live Regional Charts + Broad Genre/Era Expansion (up to 3 automatic retry rounds, zero wildcard spam)
      if (poolToSpread.length < limit) {
        const pushExtra = (t) => {
          if (!t || poolToSpread.length >= limit) return;
          const cleanT = cleanTrackTitle(t.title || '').toLowerCase().trim();
          const k = `${cleanT}:::${(t.artist || '').toLowerCase()}`;
          if (
            !existingKeys.has(k) &&
            detectRandomCategory(t) === targetCategory &&
            passesRandomPopularityFilter(t, targetCategory) &&
            !isNegativeFeedback(t)
          ) {
            existingKeys.add(k);
            poolToSpread.push(t);
            combinedCandidates.push(t);
          }
        };

        // Attempt 0: Verified Curated Gen Z Pool + Strict-Filtered Regional Charts
        if (targetCategory === 'ID') {
          const curatedIndoPool = [...GENZ_INDO_POPULAR_TRACKS].sort(() => Math.random() - 0.5);
          for (const t of curatedIndoPool) {
            if (poolToSpread.length >= limit) break;
            pushExtra(t);
          }

          if (poolToSpread.length < limit) {
            const itIdRes = await fetch('https://itunes.apple.com/id/rss/topsongs/limit=40/json')
              .then((r) => (r.ok ? r.json() : {}))
              .catch(() => ({}));
            const entries = Array.isArray(itIdRes?.feed?.entry) ? itIdRes.feed.entry : [];
            for (const entry of entries.sort(() => Math.random() - 0.5)) {
              if (poolToSpread.length >= limit) break;
              const title = entry?.['im:name']?.label;
              const artist = entry?.['im:artist']?.label;
              if (!title || !artist) continue;
              const images = entry?.['im:image'] || [];
              const rawArt = images[images.length - 1]?.label || DEFAULT_ARTWORK;
              const rawId = entry?.id?.attributes?.['im:id'] || `${title}_${artist}`;
              // Require genuine popularity match without blind isChartHit bypass for obscure tracks
              pushExtra({
                id: `it_id_${rawId}`,
                title,
                artist,
                album: entry?.['im:collection']?.['im:name']?.label || 'Single',
                artwork: getHighResArtworkUrl(rawArt.replace(/\/\d+x\d+bb\./i, '/1000x1000bb.')),
                duration: 200,
                genre: 'Indonesian Pop',
              });
            }
          }
        } else if (targetRegion !== 'k-ost' && targetRegion !== 'kpop') {
          // Verified 2016-2018 Gen Z International Mega-Hits instead of unfiltered US/UK chart clutter
          const shuffledIntlCurated = [...THROWBACK_2016_2018_INTL_TRACKS].sort(() => Math.random() - 0.5);
          for (const t of shuffledIntlCurated) {
            if (poolToSpread.length >= limit) break;
            pushExtra(t);
          }
        }

        // Attempts 1 & 2: Broad verified catalog queries (never geo-biased for INTL)
        const retryBatches = targetCategory === 'ID'
          ? [
              ['Pop Indonesia Terpopuler', 'Lagi Viral Indonesia', 'Musik Indonesia 2010an'],
              ['Indie Indonesia Hits', 'Band Indonesia 2000an', 'Top 50 Indonesia'],
            ]
          : targetRegion === 'k-ost'
          ? [
              ['Korean OST Hits', 'Punch OST', 'Gaho OST'],
              ['Taeyeon OST', 'Crush OST', 'Heize OST'],
            ]
          : targetRegion === 'kpop'
          ? [
              ['K-Pop Hits', 'BLACKPINK', 'BTS'],
              ['NewJeans', 'aespa', 'IVE'],
            ]
          : [
              ['Coldplay', 'Bruno Mars', 'Taylor Swift', 'The Weeknd'],
              ['Billie Eilish', 'Dua Lipa', 'Adele', 'Ed Sheeran'],
            ];

        for (let attempt = 0; attempt < 2 && poolToSpread.length < limit; attempt++) {
          const batchQueries = retryBatches[attempt];
          const batchResults = await Promise.all(
            batchQueries.map((bq) => this.searchTracks(bq, 12).catch(() => []))
          );
          for (const extraHits of batchResults) {
            for (const t of extraHits) {
              pushExtra(t);
            }
          }
        }
      }

      if (poolToSpread.length === 0) {
        recentRadioHistory.clear();
      }

      // Apply Yugen-inspired Round-Robin spread across artists (up to 3 tracks per artist)
      const spreadTracks = spreadArtists(poolToSpread, 3);

      // Build structured popular queue interleaving user favorites
      const finalRadioQueue = [];
      const queuedIds = new Set();
      const queuedTitles = new Set();

      const addTrackToQueue = (t) => {
        if (!t || !t.id) return false;
        const idStr = String(t.id);
        const cleanT = (t.title || '').toLowerCase().trim();
        if (queuedIds.has(idStr) || queuedTitles.has(cleanT)) return false;
        queuedIds.add(idStr);
        queuedTitles.add(cleanT);
        finalRadioQueue.push(t);
        return true;
      };

      let userIdx = 0;
      let spreadIdx = 0;

      while (
        finalRadioQueue.length < limit &&
        (userIdx < userFavoriteHits.length || spreadIdx < spreadTracks.length)
      ) {
        if (spreadIdx < spreadTracks.length) {
          addTrackToQueue(spreadTracks[spreadIdx++]);
        }
        if (userIdx < userFavoriteHits.length && finalRadioQueue.length % 3 === 0 && finalRadioQueue.length < limit) {
          addTrackToQueue(userFavoriteHits[userIdx++]);
        }
        if (spreadIdx >= spreadTracks.length && userIdx < userFavoriteHits.length && finalRadioQueue.length < limit) {
          addTrackToQueue(userFavoriteHits[userIdx++]);
        }
      }

      // Backfill to GUARANTEE generous volume: if queue is still short, pull from remaining candidates
      if (finalRadioQueue.length < limit) {
        for (const t of combinedCandidates) {
          if (finalRadioQueue.length >= limit) break;
          if (!isNegativeFeedback(t)) {
            addTrackToQueue(t);
          }
        }
      }

      // Record selected tracks in session memory
      for (const t of finalRadioQueue) {
        recordRecentRadioTrack(cleanTrackTitle(t.title || ''));
      }

      return finalRadioQueue.slice(0, limit);
    } catch (e) {
      console.warn('getArtistGenreRadio error:', e);
      return [];
    }
  },

  /**
   * Fetch Dynamic Personalized Home Sections based on User Taste Profile
   */
  async fetchPersonalizedHome(tasteProfile) {
    try {
      if (tasteProfile && tasteProfile.hasHistory) {
        const topArtistsList = (tasteProfile.topArtists || []).slice(0, 5);
        const topArtist = topArtistsList[0];
        const secondaryArtist = topArtistsList[1];
        const thirdArtist = topArtistsList[2];
        const lastTrack = tasteProfile.lastPlayedTrack;

        // Fetch tracks for top artists, smart recommendations & trending in parallel
        const [artistTracks, secondaryArtistTracks, thirdArtistTracks, similarTracks, trending] = await Promise.all([
          topArtist ? this.searchTracks(topArtist, 8) : Promise.resolve([]),
          secondaryArtist ? this.searchTracks(secondaryArtist, 8) : Promise.resolve([]),
          thirdArtist ? this.searchTracks(thirdArtist, 8) : Promise.resolve([]),
          lastTrack ? this.getSmartRecommendations(lastTrack) : Promise.resolve([]),
          this.fetchTrendingTracks(),
        ]);

        // Construct dynamic, randomized and artist-diverse quick cards
        const rawPool = [
          ...(tasteProfile.likedTracks || []),
          ...(tasteProfile.recentTracks || []),
          ...(tasteProfile.mostPlayedTracks || []),
          ...(similarTracks || []),
          ...(artistTracks || []),
          ...(secondaryArtistTracks || []),
          ...(thirdArtistTracks || []),
          ...(trending || []),
        ];

        // Shuffle candidates for fresh, randomized discovery on every refresh
        const shuffledPool = [...rawPool].sort(() => Math.random() - 0.5);

        const seenIds = new Set();
        const seenTitles = new Set();
        const artistCounts = {};
        const quickCards = [];

        // Pass 1: Maximum 1 song per artist for diverse Spotify-style cards
        for (const t of shuffledPool) {
          if (!t || !t.id || !t.title) continue;
          const artKey = (t.artist || '').trim().toLowerCase();
          const titleKey = (t.title || '').trim().toLowerCase();
          if (seenIds.has(t.id) || seenTitles.has(titleKey)) continue;
          if (artistCounts[artKey] && artistCounts[artKey] >= 1) continue;

          seenIds.add(t.id);
          seenTitles.add(titleKey);
          artistCounts[artKey] = (artistCounts[artKey] || 0) + 1;
          quickCards.push(t);
          if (quickCards.length >= 6) break;
        }

        // Pass 2: If fewer than 6, allow max 2 per artist
        if (quickCards.length < 6) {
          for (const t of shuffledPool) {
            if (!t || !t.id || !t.title) continue;
            const artKey = (t.artist || '').trim().toLowerCase();
            const titleKey = (t.title || '').trim().toLowerCase();
            if (seenIds.has(t.id) || seenTitles.has(titleKey)) continue;
            if (artistCounts[artKey] && artistCounts[artKey] >= 2) continue;

            seenIds.add(t.id);
            seenTitles.add(titleKey);
            artistCounts[artKey] = (artistCounts[artKey] || 0) + 1;
            quickCards.push(t);
            if (quickCards.length >= 6) break;
          }
        }

        // Pass 3: Fill remaining with unique trending tracks
        if (quickCards.length < 6) {
          for (const t of trending) {
            if (!t || !t.id || !t.title) continue;
            const titleKey = (t.title || '').trim().toLowerCase();
            if (!seenIds.has(t.id) && !seenTitles.has(titleKey)) {
              seenIds.add(t.id);
              seenTitles.add(titleKey);
              quickCards.push(t);
              if (quickCards.length >= 6) break;
            }
          }
        }

        const sections = [
          ...(topArtist ? [{
            id: 'top-artist',
            title: `Karena kamu sering memutar ${topArtist}`,
            subtitle: `Rekomendasi terbaik dan lagu serupa dengan artis favoritmu`,
            badge: 'Berdasarkan Selera Musik',
            tracks: artistTracks.length > 0 ? artistTracks : trending.slice(0, 8),
          }] : []),
          ...(lastTrack ? [{
            id: 'similar-vibe',
            title: `Lagu serupa dengan "${lastTrack.title}"`,
            subtitle: `Dipersonalisasi berdasarkan musik yang baru saja kamu dengar`,
            badge: 'Radio Pintar',
            tracks: similarTracks.length > 0 ? similarTracks : trending.slice(6, 14),
          }] : []),
          ...(secondaryArtist && secondaryArtistTracks.length > 0 ? [{
            id: 'secondary-artist',
            title: `Eksplorasi ${secondaryArtist}`,
            subtitle: `Koleksi musik pilihan dari artis favoritmu yang lain`,
            badge: 'Artis Pilihan',
            tracks: secondaryArtistTracks,
          }] : []),
          ...(thirdArtist && thirdArtistTracks.length > 0 ? [{
            id: 'third-artist',
            title: `Hits dari ${thirdArtist}`,
            subtitle: `Pilihan lagu terbaik dari ${thirdArtist}`,
            badge: 'Artis Favorit',
            tracks: thirdArtistTracks,
          }] : []),
          {
            id: 'trending-section',
            title: 'Lagu Terpopuler Saat Ini',
            subtitle: 'Tangga lagu terhangat dan musik paling banyak didengar',
            badge: 'Trending',
            tracks: trending,
          },
        ];

        return {
          isPersonalized: true,
          topArtist,
          quickCards: quickCards.slice(0, 6),
          sections,
          trending,
        };
      }

      // Default state for brand new user with no history yet
      const trending = await this.fetchTrendingTracks();
      return {
        isPersonalized: false,
        quickCards: trending.slice(0, 6),
        sections: [
          {
            id: 'trending-today',
            title: 'Lagu Terpopuler Saat Ini',
            subtitle: 'Musik yang sedang viral dan menduduki puncak tangga lagu',
            badge: 'Trending',
            tracks: trending.slice(0, 10),
          },
          {
            id: 'fresh-finds',
            title: 'Pilihan Musik Segar & Terkini',
            subtitle: 'Eksplorasi ragam genre mulai dari pop, r&b, hingga akustik',
            badge: 'Pilihan Untukmu',
            tracks: trending.slice(6, 16),
          },
        ],
        trending,
      };
    } catch (e) {
      console.warn('Personalized home fetch failed, using fallback:', e);
      const trending = await this.fetchTrendingTracks();
      return {
        isPersonalized: false,
        quickCards: trending.slice(0, 6),
        sections: [
          {
            id: 'fallback-trending',
            title: 'Lagu Terpopuler Saat Ini',
            subtitle: 'Musik terhangat',
            badge: 'Trending',
            tracks: trending,
          },
        ],
        trending,
      };
    }
  },
};
