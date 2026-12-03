import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { storageService } from '../services/storageService';
import { DEFAULT_ARTWORK } from '../services/musicApi';

const SAMPLE_WRAPPED = {
  year: 2026,
  hasRealData: false,
  totalMinutes: 14820,
  totalSongsPlayed: 312,
  uniqueArtistsCount: 28,
  peakHour: 22,
  quadrantTotals: { Pagi: 1200, Siang: 2400, Sore: 3800, Malam: 7420 },
  topGenres: [
    { name: 'R&B & Soul', score: 12 },
    { name: 'Electronic & EDM', score: 8 },
    { name: 'Pop Hits', score: 6 },
    { name: 'Indie & Alternative', score: 4 },
  ],
  musicEvolution: [
    { season: 'Awal Tahun', phase: 'R&B & Soul Energy', artist: 'The Weeknd', color: '#CDF564' },
    { season: 'Pertengahan Tahun', phase: 'Electronic & EDM Vibes', artist: 'Cheat Codes', color: '#FF7AD9' },
    { season: 'Akhir Tahun', phase: 'Late Night Replay', artist: 'Bruno Mars', color: '#A1A2F7' },
  ],
  listeningAge: 23,
  soundTown: {
    city: 'Los Angeles',
    country: 'Amerika Serikat',
    reason: 'Vibe R&B malam dan pop modern kamu sangat cocok dengan kota ini.',
  },
  topArtistSharePercent: 22,
  topArtists: [
    { name: 'The Weeknd', plays: 68, seconds: 14200, artwork: DEFAULT_ARTWORK, topSong: { id: 'LtdvULNjM5k', videoId: 'LtdvULNjM5k', title: 'Hong Kong', artist: 'The Weeknd', plays: 42, duration: 217, artwork: DEFAULT_ARTWORK } },
    { name: 'Bruno Mars', plays: 52, seconds: 10800, artwork: DEFAULT_ARTWORK, topSong: { id: 'e-fA-gBCkj0', videoId: 'e-fA-gBCkj0', title: 'Locked out of Heaven', artist: 'Bruno Mars', plays: 29, duration: 233, artwork: DEFAULT_ARTWORK } },
    { name: 'Cheat Codes', plays: 41, seconds: 8400, artwork: DEFAULT_ARTWORK, topSong: { id: '2Vv-BfVoq4g', videoId: '2Vv-BfVoq4g', title: 'No Promises (feat. Demi Lovato)', artist: 'Cheat Codes', plays: 35, duration: 223, artwork: DEFAULT_ARTWORK } },
    { name: 'Daft Punk', plays: 35, seconds: 7600, artwork: DEFAULT_ARTWORK },
    { name: 'NIKI', plays: 29, seconds: 6100, artwork: DEFAULT_ARTWORK },
  ],
  topSongs: [
    { id: 'LtdvULNjM5k', videoId: 'LtdvULNjM5k', title: 'Hong Kong', artist: 'The Weeknd', plays: 42, duration: 217, artwork: DEFAULT_ARTWORK },
    { id: '2Vv-BfVoq4g', videoId: '2Vv-BfVoq4g', title: 'No Promises (feat. Demi Lovato)', artist: 'Cheat Codes', plays: 35, duration: 223, artwork: DEFAULT_ARTWORK },
    { id: 'e-fA-gBCkj0', videoId: 'e-fA-gBCkj0', title: 'Locked out of Heaven', artist: 'Bruno Mars', plays: 29, duration: 233, artwork: DEFAULT_ARTWORK },
    { id: '34Na4j8AVgA', videoId: '34Na4j8AVgA', title: 'Starboy', artist: 'The Weeknd', plays: 24, duration: 230, artwork: DEFAULT_ARTWORK },
    { id: 'J2i8tJ6kG5I', videoId: 'J2i8tJ6kG5I', title: 'Lowkey', artist: 'NIKI', plays: 20, duration: 171, artwork: DEFAULT_ARTWORK },
  ],
  personality: {
    title: 'The Midnight Curator',
    subtitle: 'Kamu paling hidup saat lampu meredup, memutar lagu favorit hingga larut.',
    aura: 'Indigo & Periwinkle Aura',
  },
};

const SHOWCASE_SLIDES = [
  {
    key: 'artist',
    question: 'Which artist did you spend the most time with?',
    sub: 'Jawabannya ada di Wrapped kamu.',
  },
  {
    key: 'song',
    question: 'Which song topped your list?',
    sub: 'Lagu yang paling sering kamu putar ulang tahun ini.',
  },
  {
    key: 'minutes',
    question: 'How many minutes did you listen?',
    sub: 'Setiap detik musikmu tercatat rapi.',
  },
];

// Per-slide Spotify Wrapped kinetic theme palettes (12 full Spotify Wrapped slides)
const SLIDE_THEMES = [
  { bg: 'linear-gradient(160deg, #1B1B1B 0%, #241E4A 55%, #1B1B1B 100%)', accent: '#A1A2F7', badge: '#A9CC52' }, // 0: Intro
  { bg: 'linear-gradient(160deg, #122214 0%, #1B1B1B 55%, #1E2E14 100%)', accent: '#CDF564', badge: '#1ED760' }, // 1: Minutes Listened
  { bg: 'linear-gradient(160deg, #1A1230 0%, #311B6B 55%, #161326 100%)', accent: '#F7C873', badge: '#CDF564' }, // 2: Top Genres
  { bg: 'linear-gradient(160deg, #142228 0%, #1B3B48 55%, #141B20 100%)', accent: '#C7F2E3', badge: '#F7C873' }, // 3: Music Evolution
  { bg: 'linear-gradient(160deg, #2D180A 0%, #5B2E12 55%, #1B1614 100%)', accent: '#F7C873', badge: '#CDF564' }, // 4: Listening Age
  { bg: 'linear-gradient(160deg, #0D2520 0%, #164C3F 55%, #121B19 100%)', accent: '#1ED760', badge: '#C7F2E3' }, // 5: Sound Town
  { bg: 'linear-gradient(160deg, #211042 0%, #3F1E8E 55%, #18142C 100%)', accent: '#A1A2F7', badge: '#F7C873' }, // 6: Listening Clock
  { bg: 'linear-gradient(160deg, #3A0E2D 0%, #7C195C 50%, #1C1326 100%)', accent: '#FF7AD9', badge: '#CDF564' }, // 7: Top Artist #1
  { bg: 'radial-gradient(circle at 90% 55%, #4B30AD 0%, #241954 42%, #121118 85%)', accent: '#9B8CF2', badge: '#9B8CF2' }, // 8: Top 5 Artists (Kapwing 2026)
  { bg: 'linear-gradient(160deg, #07291A 0%, #0D5E38 50%, #121B17 100%)', accent: '#1ED760', badge: '#CDF564' }, // 9: Top Song #1
  { bg: 'radial-gradient(circle at 90% 55%, #4B30AD 0%, #241954 42%, #121118 85%)', accent: '#9B8CF2', badge: '#9B8CF2' }, // 10: Top 5 Songs (Kapwing 2026)
  { bg: 'radial-gradient(circle at 90% 55%, #4B30AD 0%, #241954 42%, #121118 85%)', accent: '#9B8CF2', badge: '#C7F2E3' }, // 11: Personality + Final Card
];

function AnimatedNumber({ value, duration = 900, locale = 'id-ID' }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const target = Number(value) || 0;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{display.toLocaleString(locale)}</>;
}

function IridescentWaveBanner() {
  return (
    <div className="relative w-full h-[clamp(160px,24vw,340px)] overflow-hidden flex items-start justify-center pointer-events-none select-none">
      <svg
        viewBox="0 0 1200 360"
        preserveAspectRatio="xMidYMin slice"
        className="w-full h-full wrapped-float-slow"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="wrapIridescentA" cx="50%" cy="15%" r="65%">
            <stop offset="0%" stopColor="#F7C873" stopOpacity="0.95" />
            <stop offset="28%" stopColor="#C7F2E3" stopOpacity="0.9" />
            <stop offset="52%" stopColor="#A9CC52" stopOpacity="0.85" />
            <stop offset="76%" stopColor="#A1A2F7" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#4B3FE2" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="wrapIridescentB" cx="50%" cy="20%" r="55%">
            <stop offset="0%" stopColor="#E9F7B0" stopOpacity="0.9" />
            <stop offset="40%" stopColor="#85B863" stopOpacity="0.85" />
            <stop offset="70%" stopColor="#6558F5" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#1B1B1B" stopOpacity="0" />
          </radialGradient>
          <filter id="wrapSoftBlur" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
        </defs>
        <g filter="url(#wrapSoftBlur)">
          <path d="M90,20 Q600,190 1110,20 Q600,65 90,20 Z" fill="url(#wrapIridescentA)" />
          <path d="M180,75 Q600,235 1020,75 Q600,125 180,75 Z" fill="url(#wrapIridescentB)" opacity="0.9" />
          <path d="M290,140 Q600,275 910,140 Q600,195 290,140 Z" fill="url(#wrapIridescentA)" opacity="0.82" />
          <path d="M390,205 Q600,300 810,205 Q600,245 390,205 Z" fill="url(#wrapIridescentB)" opacity="0.72" />
          <path d="M475,260 Q600,320 725,260 Q600,286 475,260 Z" fill="url(#wrapIridescentA)" opacity="0.6" />
        </g>
      </svg>

      {/* Solid #000000 Circular Badge matching spotify.com/us/wrapped */}
      <div className="absolute top-4 sm:top-7 w-14 h-14 sm:w-20 sm:h-20 xl:w-24 xl:h-24 rounded-full bg-black flex items-center justify-center shadow-[0_12px_40px_rgba(0,0,0,0.65)] wrapped-fade-up">
        <svg viewBox="0 0 64 64" className="w-8 h-8 sm:w-10 sm:h-10 xl:w-12 xl:h-12" aria-label="McTify">
          <path d="M16 24 C27 19, 39 20, 48 25" stroke="#A1A2F7" strokeWidth="4.8" strokeLinecap="round" fill="none" />
          <path d="M19 33 C28 29, 38 30, 45 34" stroke="#A9CC52" strokeWidth="4.2" strokeLinecap="round" fill="none" />
          <path d="M22 42 C29 39, 36 40, 42 43" stroke="#C7F2E3" strokeWidth="3.6" strokeLinecap="round" fill="none" />
        </svg>
      </div>
    </div>
  );
}

function IridescentSpiralGraphic({ compact = false }) {
  return (
    <div className={`w-full flex items-center justify-center pointer-events-none select-none ${compact ? 'h-[115px] sm:h-[135px]' : 'h-[clamp(140px,18vw,240px)]'}`}>
      <svg viewBox="0 0 560 220" className="w-full max-w-[clamp(260px,42vw,520px)] h-full mx-auto" aria-hidden="true">
        <defs>
          <linearGradient id="spiralGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F7C873" />
            <stop offset="35%" stopColor="#C7F2E3" />
            <stop offset="68%" stopColor="#8BB95C" />
            <stop offset="100%" stopColor="#6B63F6" />
          </linearGradient>
          <filter id="spiralGlow" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        {/* Outer translate stays fixed at center (280,110); inner group breathes cleanly */}
        <g transform="translate(280,110)" filter="url(#spiralGlow)">
          <g className="wrapped-spiral-breathe" fill="none" stroke="url(#spiralGrad)" strokeLinecap="round">
            <ellipse cx="0" cy="0" rx="205" ry="74" strokeWidth="11" opacity="0.85" />
            <ellipse cx="-6" cy="4" rx="158" ry="54" strokeWidth="9" opacity="0.88" />
            <ellipse cx="-4" cy="2" rx="112" ry="37" strokeWidth="7" opacity="0.92" />
            <ellipse cx="0" cy="0" rx="68" ry="22" strokeWidth="5.5" opacity="0.95" />
            <ellipse cx="2" cy="1" rx="30" ry="10" strokeWidth="4" opacity="0.95" />
          </g>
        </g>
      </svg>
    </div>
  );
}

function LiveBeatBars({ active }) {
  return (
    <div className="flex items-end gap-1 h-4" aria-hidden="true">
      {[0.4, 0.9, 0.6, 1, 0.5].map((scale, i) => (
        <span
          key={i}
          className={`w-1 rounded-full bg-[#1ED760] transition-all duration-300 ${active ? 'animate-pulse' : 'opacity-40'}`}
          style={{
            height: active ? `${Math.round(scale * 16)}px` : '4px',
            animationDelay: `${i * 120}ms`,
          }}
        />
      ))}
    </div>
  );
}

export default function WrappedView({ onPlayTrack, currentTrack = null, isPlaying = false, onTogglePlayPause, onBack }) {
  const realStats = useMemo(() => storageService.getWrappedStats(2026), []);
  const [useDemoPreview, setUseDemoPreview] = useState(!realStats.hasRealData);
  const stats = useDemoPreview ? SAMPLE_WRAPPED : realStats;

  const [carouselIdx, setCarouselIdx] = useState(0);
  const [storyOpen, setStoryOpen] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [activeSoundTrack, setActiveSoundTrack] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    const id = setInterval(() => {
      setCarouselIdx((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, 4500);
    return () => clearInterval(id);
  }, []);

  const totalSlides = SLIDE_THEMES.length; // 9 slides

  // Auto-advance timer inside Story
  useEffect(() => {
    if (!storyOpen || isPaused) return;
    const intervalMs = 60;
    const durationMs = 6000;
    timerRef.current = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (intervalMs / durationMs) * 100;
        if (next >= 100) {
          if (slideIdx < totalSlides - 1) {
            setSlideIdx((s) => s + 1);
            return 0;
          }
          setIsPaused(true);
          return 100;
        }
        return next;
      });
    }, intervalMs);
    return () => clearInterval(timerRef.current);
  }, [storyOpen, isPaused, slideIdx, totalSlides]);

  // Jump straight to the chorus / reff (~28% into the track, clamped 30s..65s)
  const getChorusSeekSeconds = (track) => {
    const dur = Number(track?.duration) || 180;
    if (dur < 50) return 0;
    return Math.min(65, Math.max(30, Math.round(dur * 0.28)));
  };

  // Soundtrack controller: matches the song playing to the exact content of every slide
  // If the consecutive slide uses the SAME song, keep it playing continuously without restarting!
  const getTrackForSlide = (targetSlide) => {
    const fallback = stats.topSongs?.[0] || null;
    if (!fallback) return null;
    switch (targetSlide) {
      case 0: // Intro
      case 1: // Minutes Listened (same song -> continues seamlessly)
        return stats.topSongs[0] || fallback;
      case 2: // Top Genres
        return stats.topSongs[1] || fallback;
      case 3: // Music Evolution
        return stats.musicEvolution?.[1]?.song || stats.topSongs[2] || fallback;
      case 4: // Listening Age
      case 6: // Listening Clock
        return stats.topSongs[2] || fallback;
      case 5: // Sound Town
        return stats.topSongs[3] || stats.topSongs[0] || fallback;
      case 7: // Your #1 Top Artist -> Top Artist #1's top song
      case 8: // Top 5 Artists -> keeps playing Top Artist #1's song continuously!
        return stats.topArtists?.[0]?.topSong || fallback;
      case 9: // Your #1 Top Song -> Top Song #1
      case 10: // Top 5 Songs -> keeps playing Top Song #1 continuously!
      case 11: // Audio Aura & Final Summary Card -> keeps playing Top Song #1 continuously!
      default:
        return stats.topSongs[0] || fallback;
    }
  };

  const playSlideAudio = (targetSlide) => {
    if (isMuted || !onPlayTrack) return;
    const chosen = getTrackForSlide(targetSlide);
    const currentlyPlayingId = activeSoundTrack?.id || currentTrack?.id;
    if (chosen && chosen.id !== currentlyPlayingId) {
      setActiveSoundTrack(chosen);
      onPlayTrack(chosen, stats.topSongs, getChorusSeekSeconds(chosen));
    } else if (chosen && !activeSoundTrack) {
      setActiveSoundTrack(chosen);
    }
  };

  useEffect(() => {
    if (!storyOpen || isMuted) return;
    playSlideAudio(slideIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyOpen, slideIdx, isMuted]);

  const openStory = (startSlide = 0) => {
    setSlideIdx(startSlide);
    setProgress(0);
    setIsPaused(false);
    setStoryOpen(true);
    const initialTrack = getTrackForSlide(startSlide);
    const currentlyPlayingId = activeSoundTrack?.id || currentTrack?.id;
    if (!isMuted && onPlayTrack && initialTrack && initialTrack.id !== currentlyPlayingId) {
      setActiveSoundTrack(initialTrack);
      onPlayTrack(initialTrack, stats.topSongs, getChorusSeekSeconds(initialTrack));
    }
  };

  const closeStory = () => {
    setStoryOpen(false);
  };

  const toggleSound = (e) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (onTogglePlayPause) {
      if (nextMuted && isPlaying) onTogglePlayPause();
      else if (!nextMuted && !isPlaying) {
        if (activeSoundTrack && onPlayTrack) onPlayTrack(activeSoundTrack, stats.topSongs);
        else onTogglePlayPause();
      }
    }
  };

  const goNextSlide = () => {
    if (slideIdx < totalSlides - 1) {
      setSlideIdx((s) => s + 1);
      setProgress(0);
    } else {
      closeStory();
    }
  };

  const goPrevSlide = () => {
    if (slideIdx > 0) {
      setSlideIdx((s) => s - 1);
      setProgress(0);
    }
  };

  const handleDownloadCard = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');

      // Outer moody charcoal-black #121118 + grainy 2026 violet-indigo glow (matching Kapwing 2026 Wrapped)
      ctx.fillStyle = '#121118';
      ctx.fillRect(0, 0, 1080, 1920);

      const rightGlow = ctx.createRadialGradient(920, 960, 60, 920, 960, 820);
      rightGlow.addColorStop(0, 'rgba(90, 60, 196, 0.72)');
      rightGlow.addColorStop(0.5, 'rgba(59, 40, 134, 0.35)');
      rightGlow.addColorStop(1, 'rgba(18, 17, 24, 0)');
      ctx.fillStyle = rightGlow;
      ctx.fillRect(0, 0, 1080, 1920);

      const topLeftGlow = ctx.createRadialGradient(140, 200, 30, 140, 200, 480);
      topLeftGlow.addColorStop(0, 'rgba(78, 50, 184, 0.45)');
      topLeftGlow.addColorStop(1, 'rgba(18, 17, 24, 0)');
      ctx.fillStyle = topLeftGlow;
      ctx.fillRect(0, 0, 1080, 1920);

      // Header "Your 2026 Wrapped" (no Spotify logo)
      ctx.fillStyle = '#9B8CF2';
      ctx.textAlign = 'center';
      ctx.font = '800 72px "Archivo", "Figtree", sans-serif';
      ctx.fillText('Your 2026 Wrapped', 540, 170);

      // Inner rounded rectangle card
      ctx.fillStyle = 'rgba(24, 24, 34, 0.88)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(76, 230, 928, 1560, 42);
      ctx.fill();
      ctx.stroke();

      // Inner card right-side violet sheen
      const cardSheen = ctx.createRadialGradient(880, 820, 40, 880, 820, 680);
      cardSheen.addColorStop(0, 'rgba(90, 60, 196, 0.48)');
      cardSheen.addColorStop(1, 'rgba(24, 24, 34, 0)');
      ctx.fillStyle = cardSheen;
      ctx.beginPath();
      ctx.roundRect(76, 230, 928, 1560, 42);
      ctx.fill();

      // Asymmetrical 5-circle Top Artists bubble cluster (matching Kapwing 2026 template)
      const bubbles = [
        { cx: 345, cy: 525, r: 175 }, // #1 Largest top-left
        { cx: 745, cy: 575, r: 140 }, // #2 Second largest upper-right
        { cx: 295, cy: 845, r: 108 }, // #3 Medium lower-left
        { cx: 545, cy: 835, r: 90 },  // #4 Medium-small center
        { cx: 765, cy: 880, r: 74 },  // #5 Smallest lower-right
      ];
      bubbles.forEach((b, idx) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.cx, b.cy, b.r, 0, Math.PI * 2);
        ctx.fillStyle = '#08080C';
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(215, 215, 232, 0.72)';
        ctx.stroke();
        ctx.fillStyle = '#9B8CF2';
        ctx.font = `800 ${Math.round(b.r * 0.42)}px "Archivo", "Figtree", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const initials = (stats.topArtists[idx]?.name || `#${idx + 1}`).slice(0, 2).toUpperCase();
        ctx.fillText(initials, b.cx, b.cy);
        ctx.restore();
      });

      // Numbered 1-5 Top Artists block centered below cluster
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      stats.topArtists.slice(0, 5).forEach((art, idx) => {
        const y = 1095 + idx * 66;
        ctx.fillStyle = '#828290';
        ctx.font = '700 36px "Figtree", sans-serif';
        ctx.fillText(`${idx + 1}`, 240, y);
        ctx.fillStyle = '#9B8CF2';
        ctx.font = '800 38px "Archivo", "Figtree", sans-serif';
        ctx.fillText(art.name.slice(0, 22), 295, y);
      });

      // Minutes & Top Songs summary footer inside card
      ctx.fillStyle = '#828290';
      ctx.font = '700 26px "Figtree", sans-serif';
      ctx.fillText('MINUTES LISTENED', 160, 1485);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 60px "Archivo", "Figtree", sans-serif';
      ctx.fillText(stats.totalMinutes.toLocaleString('en-US'), 160, 1555);

      ctx.fillStyle = '#828290';
      ctx.font = '700 26px "Figtree", sans-serif';
      ctx.fillText('TOP SONG #1', 560, 1485);
      ctx.fillStyle = '#9B8CF2';
      ctx.font = '800 36px "Archivo", "Figtree", sans-serif';
      ctx.fillText((stats.topSongs[0]?.title || '').slice(0, 18), 560, 1545);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#828290';
      ctx.font = '700 28px "Figtree", sans-serif';
      ctx.fillText(`${stats.personality.title} • ${stats.soundTown?.city || 'McTify'}`, 540, 1695);

      const link = document.createElement('a');
      link.download = `McTify-Wrapped-${stats.year}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (e) {
      console.error('Wrapped export failed', e);
    } finally {
      setIsDownloading(false);
    }
  };

  const activeSlide = SHOWCASE_SLIDES[carouselIdx];
  const slideTheme = SLIDE_THEMES[slideIdx] || SLIDE_THEMES[0];
  const peakHourLabel = `${String(stats.peakHour ?? 21).padStart(2, '0')}:00`;

  const storyModal = storyOpen
    ? createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-black/92 backdrop-blur-lg flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="McTify 2026 Wrapped Story"
        >
          <div
            className="wrapped-surface wrapped-modal-enter relative w-full max-w-[min(94vw,440px)] h-[min(94dvh,860px)] rounded-3xl overflow-hidden border border-white/15 shadow-[0_24px_90px_rgba(0,0,0,0.9)] flex flex-col transition-colors duration-700"
            style={{ background: slideTheme.bg }}
          >
            {/* Segmented Story Progress Bars */}
            <div className="relative z-30 flex items-center gap-1.5 px-4 pt-4">
              {Array.from({ length: totalSlides }).map((_, idx) => (
                <div key={idx} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      backgroundColor: slideTheme.accent,
                      width: idx < slideIdx ? '100%' : idx === slideIdx ? `${progress}%` : '0%',
                    }}
                  />
                </div>
              ))}
            </div>

            {/* Top Controls + Live Soundtrack Badge */}
            <div className="relative z-30 flex items-center justify-between px-4 py-3 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-black flex items-center justify-center border border-white/25 flex-shrink-0">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: slideTheme.accent }} />
                </div>
                <div className="min-w-0">
                  <div className="wrapped-mono text-[10px] font-bold tracking-wider" style={{ color: slideTheme.accent }}>
                    2026 WRAPPED
                  </div>
                  {activeSoundTrack && (
                    <div className="flex items-center gap-1.5 text-[11px] text-white/85 truncate">
                      <LiveBeatBars active={!isMuted && isPlaying} />
                      <span className="truncate">{activeSoundTrack.title}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  onClick={toggleSound}
                  className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80 transition-colors"
                  title={isMuted ? 'Nyalakan Suara' : 'Matikan Suara'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4 text-white/60" /> : <Volume2 className="w-4 h-4 text-[#1ED760]" />}
                </button>
                <button
                  onClick={() => setIsPaused((p) => !p)}
                  className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80 transition-colors"
                  title={isPaused ? 'Lanjutkan' : 'Jeda'}
                >
                  {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  onClick={closeStory}
                  className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80 transition-colors"
                  title="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tap Zones for Prev / Next */}
            <button
              onClick={goPrevSlide}
              className="absolute left-0 top-16 bottom-16 w-1/3 z-20 cursor-w-resize"
              aria-label="Slide sebelumnya"
            />
            <button
              onClick={goNextSlide}
              className="absolute right-0 top-16 bottom-16 w-2/3 z-20 cursor-e-resize"
              aria-label="Slide berikutnya"
            />

            {/* Story Slide Content (12 Kinetic Spotify-style Slides) */}
            <div key={slideIdx} className="wrapped-slide-enter relative z-10 flex-1 flex flex-col justify-center px-5 sm:px-7 pb-6 text-center overflow-y-auto">
              {slideIdx === 0 && (
                <div className="space-y-4">
                  <IridescentSpiralGraphic compact />
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Your Year In Audio
                  </p>
                  <h2 className="wrapped-title-wide text-[42px] sm:text-[50px] leading-[1.03] text-[#A1A2F7]">
                    2026 Wrapped
                  </h2>
                  <p className="text-white/90 text-sm sm:text-base max-w-[300px] mx-auto leading-relaxed">
                    Siap melihat bagaimana musik mewarnai harimu sepanjang tahun ini?
                  </p>
                </div>
              )}

              {slideIdx === 1 && (
                <div className="space-y-4">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Minutes Listened
                  </p>
                  <div className="wrapped-title-wide text-[56px] sm:text-[66px] leading-none text-white">
                    <AnimatedNumber value={stats.totalMinutes} />
                  </div>
                  <p className="text-lg font-bold" style={{ color: slideTheme.accent }}>
                    menit bersama musik favoritmu
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-4">
                    <div className="p-3.5 rounded-2xl bg-black/35 border border-white/15">
                      <div className="wrapped-mono text-2xl font-bold text-white">
                        <AnimatedNumber value={stats.totalSongsPlayed} duration={700} />
                      </div>
                      <div className="text-xs text-white/75 mt-1">Total Putaran</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-black/35 border border-white/15">
                      <div className="wrapped-mono text-2xl font-bold text-white">
                        <AnimatedNumber value={stats.uniqueArtistsCount} duration={700} />
                      </div>
                      <div className="text-xs text-white/75 mt-1">Artis Berbeda</div>
                    </div>
                  </div>
                </div>
              )}

              {slideIdx === 2 && (
                <div className="space-y-4 text-left">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em] text-center" style={{ color: slideTheme.badge }}>
                    Your Top Genres
                  </p>
                  <h2 className="wrapped-title-wide text-2xl sm:text-3xl text-white text-center">
                    Genre yang Mendefinisikanmu
                  </h2>
                  <div className="space-y-3 pt-2">
                    {(stats.topGenres || []).map((g, i) => {
                      const maxScore = stats.topGenres?.[0]?.score || 1;
                      const pct = Math.max(22, Math.round((g.score / maxScore) * 100));
                      const barColors = ['#F7C873', '#CDF564', '#A1A2F7', '#FF7AD9', '#C7F2E3'];
                      return (
                        <div key={g.name} className="wrapped-fade-up space-y-1.5" style={{ animationDelay: `${i * 90}ms` }}>
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-white">{i + 1}. {g.name}</span>
                            <span className="wrapped-mono text-white/70">{pct}%</span>
                          </div>
                          <div className="h-3 rounded-full bg-black/40 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-700"
                              style={{ width: `${pct}%`, backgroundColor: barColors[i % barColors.length] }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {slideIdx === 3 && (
                <div className="space-y-4 text-left">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em] text-center" style={{ color: slideTheme.badge }}>
                    Music Evolution
                  </p>
                  <h2 className="wrapped-title-wide text-2xl text-white text-center">
                    Fase Musikmu Tahun Ini
                  </h2>
                  <div className="space-y-3 pt-1">
                    {(stats.musicEvolution || []).map((ev, i) => (
                      <div
                        key={ev.season}
                        className="wrapped-fade-up p-3.5 rounded-2xl bg-black/40 border border-white/15"
                        style={{ animationDelay: `${i * 110}ms` }}
                      >
                        <div className="wrapped-mono text-[10px] uppercase tracking-wider" style={{ color: ev.color }}>
                          {ev.season}
                        </div>
                        <div className="wrapped-title text-lg font-bold text-white mt-0.5">{ev.phase}</div>
                        <div className="text-xs text-white/75 mt-0.5">Dipimpin oleh {ev.artist}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {slideIdx === 4 && (
                <div className="space-y-4">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Listening Age
                  </p>
                  <h2 className="wrapped-title text-xl font-bold text-white/90">
                    Usia Musikmu Tahun Ini
                  </h2>
                  <div className="wrapped-title-wide text-[76px] leading-none" style={{ color: slideTheme.accent }}>
                    <AnimatedNumber value={stats.listeningAge || 22} duration={800} />
                  </div>
                  <p className="text-white/85 text-sm leading-relaxed max-w-[300px] mx-auto">
                    Kombinasi genre <span className="font-bold text-[#CDF564]">{stats.topGenres?.[0]?.name || 'Pop'}</span> dan rotasi artis pilihanmu mencerminkan jiwa musik yang segar dan dinamis.
                  </p>
                </div>
              )}

              {slideIdx === 5 && (
                <div className="space-y-4">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Your Sound Town
                  </p>
                  <div className="w-20 h-20 mx-auto rounded-full bg-[#1ED760]/20 border-2 border-[#1ED760] flex items-center justify-center wrapped-float-slow">
                    <Sparkles className="w-9 h-9 text-[#1ED760]" />
                  </div>
                  <h2 className="wrapped-title-wide text-3xl sm:text-4xl text-white">
                    {stats.soundTown?.city || 'Jakarta Selatan'}
                  </h2>
                  <p className="wrapped-mono text-xs uppercase tracking-widest text-[#C7F2E3]">
                    {stats.soundTown?.country || 'Indonesia'}
                  </p>
                  <p className="text-white/85 text-sm leading-relaxed max-w-[300px] mx-auto">
                    {stats.soundTown?.reason}
                  </p>
                </div>
              )}

              {slideIdx === 6 && (
                <div className="space-y-5">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Listening Clock
                  </p>
                  <h2 className="wrapped-title text-2xl sm:text-3xl font-bold text-white leading-tight">
                    Jam paling sering kamu memutar musik
                  </h2>
                  <div className="wrapped-title-wide text-[60px] leading-none" style={{ color: slideTheme.accent }}>
                    {peakHourLabel}
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-2">
                    {Object.entries(stats.quadrantTotals || { Pagi: 1, Siang: 2, Sore: 3, Malam: 4 }).map(([label, val]) => {
                      const vals = Object.values(stats.quadrantTotals || { a: 1 });
                      const maxV = Math.max(1, ...vals);
                      const hPct = Math.max(20, Math.round((val / maxV) * 100));
                      return (
                        <div key={label} className="flex flex-col items-center gap-1.5">
                          <div className="w-full h-16 bg-black/35 rounded-xl flex items-end justify-center p-1.5">
                            <div className="w-full rounded-md bg-[#A1A2F7]" style={{ height: `${hPct}%` }} />
                          </div>
                          <span className="wrapped-mono text-[10px] text-white/80">{label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {slideIdx === 7 && stats.topArtists[0] && (
                <div className="space-y-5">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Your #1 Top Artist
                  </p>
                  <div className="relative w-44 h-44 mx-auto">
                    <div className="absolute inset-0 rounded-full bg-[#FF7AD9]/30 blur-xl animate-pulse" />
                    <img
                      src={stats.topArtists[0].artwork || DEFAULT_ARTWORK}
                      alt={stats.topArtists[0].name}
                      className="relative w-44 h-44 rounded-full object-cover ring-4 ring-[#FF7AD9] shadow-[0_20px_50px_rgba(255,122,217,0.35)]"
                    />
                  </div>
                  <h2 className="wrapped-title-wide text-3xl text-white">{stats.topArtists[0].name}</h2>
                  <p className="text-white/90 text-sm sm:text-base">
                    Diputar <span className="font-bold text-[#CDF564]">{stats.topArtists[0].plays} kali</span> ({stats.topArtistSharePercent || 25}% dari total putaranmu).
                  </p>
                </div>
              )}

              {slideIdx === 8 && (
                <div className="flex flex-col items-center w-full">
                  {/* Exact 2026 Kapwing "Your top artists" header (no Spotify logo) */}
                  <h2 className="wrapped-title-wide text-[24px] sm:text-[28px] text-[#9B8CF2] tracking-tight mb-3">
                    Your top artists
                  </h2>

                  {/* Inner rounded dark-violet grainy card matching Kapwing 2026 template */}
                  <div
                    className="w-full rounded-[22px] border border-white/10 p-4 sm:p-5 flex flex-col items-center shadow-[0_18px_50px_rgba(0,0,0,0.55)]"
                    style={{
                      background:
                        'radial-gradient(circle at 88% 46%, rgba(90, 60, 196, 0.48), rgba(20, 19, 28, 0.94) 68%)',
                    }}
                  >
                    {/* Asymmetrical 5-circle bubble cluster */}
                    <div className="relative w-[250px] sm:w-[270px] h-[220px] sm:h-[235px] mx-auto">
                      {[
                        { idx: 0, cls: 'left-[8px] top-[4px] w-[116px] h-[116px] sm:w-[124px] sm:h-[124px]' },
                        { idx: 1, cls: 'right-[6px] top-[28px] w-[92px] h-[92px] sm:w-[98px] sm:h-[98px]' },
                        { idx: 2, cls: 'left-[10px] bottom-[8px] w-[72px] h-[72px] sm:w-[76px] sm:h-[76px]' },
                        { idx: 3, cls: 'left-[92px] bottom-[16px] w-[60px] h-[60px] sm:w-[64px] sm:h-[64px]' },
                        { idx: 4, cls: 'right-[14px] bottom-[8px] w-[48px] h-[48px] sm:w-[52px] sm:h-[52px]' },
                      ].map(({ idx, cls }) => {
                        const art = stats.topArtists[idx];
                        if (!art) return null;
                        return (
                          <div
                            key={art.name}
                            className={`wrapped-fade-up absolute rounded-full overflow-hidden bg-black border-[1.5px] border-[#d7d7e8]/70 shadow-lg ${cls}`}
                            style={{ animationDelay: `${idx * 90}ms` }}
                          >
                            <img
                              src={art.artwork || DEFAULT_ARTWORK}
                              alt={art.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* Centered 1-5 list matching Kapwing 2026 template */}
                    <div className="mt-4 mb-1 inline-flex flex-col items-start gap-1.5 text-left">
                      {stats.topArtists.map((art, i) => (
                        <div
                          key={art.name}
                          className="wrapped-fade-up flex items-baseline gap-2.5"
                          style={{ animationDelay: `${180 + i * 75}ms` }}
                        >
                          <span className="text-[#828290] font-bold text-sm sm:text-base w-4">{i + 1}</span>
                          <span className="wrapped-title-wide text-[#9B8CF2] text-base sm:text-lg leading-tight truncate max-w-[210px]">
                            {art.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {slideIdx === 9 && stats.topSongs[0] && (
                <div className="space-y-5">
                  <p className="wrapped-mono text-xs uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                    Your #1 Top Song
                  </p>
                  <img
                    src={stats.topSongs[0].artwork || DEFAULT_ARTWORK}
                    alt={stats.topSongs[0].title}
                    className="w-48 h-48 mx-auto rounded-2xl object-cover ring-2 ring-[#1ED760] shadow-[0_20px_50px_rgba(30,215,96,0.3)]"
                  />
                  <div>
                    <h2 className="wrapped-title text-2xl font-bold text-white">{stats.topSongs[0].title}</h2>
                    <p className="text-[#CDF564] text-base mt-1 font-semibold">{stats.topSongs[0].artist}</p>
                  </div>
                  {onPlayTrack && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsMuted(false);
                        setActiveSoundTrack(stats.topSongs[0]);
                        onPlayTrack(stats.topSongs[0], stats.topSongs, getChorusSeekSeconds(stats.topSongs[0]));
                      }}
                      className="relative z-30 wrapped-pill-btn inline-flex items-center gap-2 px-5 py-2.5 bg-[#1ED760] text-black font-bold text-sm"
                    >
                      <Volume2 className="w-4 h-4" />
                      Putar Lagu #1
                    </button>
                  )}
                </div>
              )}

              {slideIdx === 10 && (
                <div className="flex flex-col items-center w-full">
                  <h2 className="wrapped-title-wide text-[24px] sm:text-[28px] text-[#9B8CF2] tracking-tight mb-3">
                    Your top songs
                  </h2>
                  <div
                    className="w-full rounded-[22px] border border-white/10 p-4 sm:p-5 space-y-2.5 text-left shadow-[0_18px_50px_rgba(0,0,0,0.55)]"
                    style={{
                      background:
                        'radial-gradient(circle at 88% 46%, rgba(90, 60, 196, 0.48), rgba(20, 19, 28, 0.94) 68%)',
                    }}
                  >
                    {stats.topSongs.map((song, i) => (
                      <button
                        key={song.id || i}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onPlayTrack) {
                            setIsMuted(false);
                            setActiveSoundTrack(song);
                            onPlayTrack(song, stats.topSongs, getChorusSeekSeconds(song));
                          }
                        }}
                        className="wrapped-fade-up relative z-30 w-full text-left flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.07] transition-colors"
                        style={{ animationDelay: `${i * 80}ms` }}
                      >
                        <span className="text-[#828290] font-bold text-sm w-4 text-center">{i + 1}</span>
                        <img
                          src={song.artwork || DEFAULT_ARTWORK}
                          alt={song.title}
                          className="w-11 h-11 rounded-lg object-cover border border-white/15"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="wrapped-title-wide text-[#9B8CF2] text-sm sm:text-base truncate">{song.title}</div>
                          <div className="text-xs text-[#828290] truncate">{song.artist}</div>
                        </div>
                        <Play className="w-3.5 h-3.5 text-[#9B8CF2] flex-shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {slideIdx === 11 && (
                <div className="space-y-4 text-left">
                  <div className="text-center space-y-1 pb-1">
                    <p className="wrapped-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: slideTheme.badge }}>
                      Audio Aura & Ringkasan 2026
                    </p>
                    <h2 className="wrapped-title-wide text-xl text-white">{stats.personality.title}</h2>
                    <div className="text-[11px] text-[#C7F2E3]">{stats.personality.aura} • {stats.soundTown?.city}</div>
                  </div>

                  <div className="p-4 rounded-2xl bg-black/55 border border-[#A1A2F7]/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="wrapped-title-wide text-lg text-[#A1A2F7]">2026 Wrapped</span>
                      <span className="wrapped-mono text-[11px] text-[#A9CC52]">
                        {stats.totalMinutes.toLocaleString('id-ID')} MIN
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                      <div>
                        <div className="wrapped-mono text-[10px] text-[#A1A2F7]/70 mb-1.5">TOP ARTISTS</div>
                        {stats.topArtists.map((a, i) => (
                          <div key={a.name} className="text-white font-semibold truncate py-0.5">
                            {i + 1}. {a.name}
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="wrapped-mono text-[10px] text-[#A1A2F7]/70 mb-1.5">TOP SONGS</div>
                        {stats.topSongs.map((s, i) => (
                          <div key={s.id || i} className="text-white font-semibold truncate py-0.5">
                            {i + 1}. {s.title}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#A1A2F7]">
                      <span>Top Genre: {stats.topGenres?.[0]?.name}</span>
                      <span className="font-bold">#McTifyWrapped</span>
                    </div>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadCard();
                    }}
                    disabled={isDownloading}
                    className="relative z-30 w-full wrapped-pill-btn flex items-center justify-center gap-2 py-3 bg-[#A1A2F7] text-[#1B1B1B] font-bold text-sm"
                  >
                    <Share2 className="w-4 h-4" />
                    {isDownloading ? 'Menyimpan PNG...' : 'Unduh Kartu Wrapped (PNG 9:16)'}
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Navigation */}
            <div className="relative z-30 flex items-center justify-between px-5 pb-4 text-[11px] text-white/75">
              <button onClick={goPrevSlide} className="hover:text-white flex items-center gap-1">
                <ChevronLeft className="w-3.5 h-3.5" /> Sebelumnya
              </button>
              <span className="wrapped-mono">{slideIdx + 1} / {totalSlides}</span>
              <button onClick={goNextSlide} className="hover:text-white flex items-center gap-1">
                Berikutnya <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="wrapped-surface relative flex-1 overflow-y-auto overflow-x-hidden select-none min-h-0">
      {/* Subtle SVG feTurbulence fractalNoise grain overlay matching Spotify Wrapped */}
      <svg className="pointer-events-none fixed inset-0 w-full h-full opacity-[0.14] mix-blend-overlay z-10" aria-hidden="true">
        <filter id="wrappedGrainFilter">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#wrappedGrainFilter)" />
      </svg>

      {/* Top Back Bar */}
      <div className="relative z-20 max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 px-4 sm:px-8 xl:px-12 pt-4">
        <button
          onClick={onBack}
          className="wrapped-pill-btn inline-flex items-center gap-2 px-4 py-2 bg-black/50 text-[#A1A2F7] hover:text-white border border-[#A1A2F7]/25 text-xs sm:text-sm font-semibold"
        >
          <ChevronLeft className="w-4 h-4" />
          Kembali ke McTify
        </button>

        <button
          onClick={() => setUseDemoPreview((v) => !v)}
          className="wrapped-pill-btn px-3.5 py-1.5 bg-white/5 hover:bg-white/10 text-[#A1A2F7] text-xs font-semibold border border-[#A1A2F7]/20"
          title="Beralih antara statistik nyatamu dan pratinjau demo"
        >
          {useDemoPreview ? 'Mode: Pratinjau Demo (Klik untuk Data Saya)' : 'Mode: Data Asli Saya'}
        </button>
      </div>

      {/* HERO SECTION */}
      <section className="relative z-20 max-w-[1440px] mx-auto flex flex-col items-center text-center px-4 sm:px-8 xl:px-12 pb-10 sm:pb-14">
        <IridescentWaveBanner />

        <h1
          className="wrapped-title-wide wrapped-fade-up text-[#A1A2F7] leading-[1.06] mt-1"
          style={{ fontSize: 'clamp(2.4rem, 7vw, 6.25rem)' }}
        >
          2026 Wrapped
        </h1>

        <h2
          className="wrapped-title wrapped-fade-up text-[#A1A2F7] font-bold leading-[1.18] mt-3 sm:mt-4"
          style={{ fontSize: 'clamp(1.35rem, 3.6vw, 3.75rem)', animationDelay: '90ms' }}
        >
          Wrapped ada di aplikasimu
        </h2>

        <p
          className="wrapped-fade-up text-[#A1A2F7] leading-[1.38] max-w-[min(90vw,820px)] mt-3 sm:mt-4 font-normal"
          style={{ fontSize: 'clamp(0.95rem, 1.8vw, 1.75rem)', animationDelay: '160ms' }}
        >
          Tahun audionya kamu sudah siap. Putar rangkuman lagu, artis, dan momen mendengarkanmu di McTify sepanjang {stats.year}.
        </p>

        <div
          className="wrapped-fade-up flex flex-wrap items-center justify-center gap-3.5 mt-7 sm:mt-9"
          style={{ animationDelay: '220ms' }}
        >
          <button
            onClick={() => openStory(0)}
            className="wrapped-pill-btn inline-flex items-center gap-2.5 px-6 sm:px-8 py-3 sm:py-3.5 bg-[#A1A2F7] text-[#1B1B1B] font-bold text-sm sm:text-base shadow-[0_10px_30px_rgba(161,162,247,0.28)]"
          >
            <Play className="w-4 h-4 fill-current" />
            Putar 2026 Wrapped
          </button>

          <button
            onClick={handleDownloadCard}
            disabled={isDownloading}
            className="wrapped-pill-btn inline-flex items-center gap-2 px-5 sm:px-7 py-3 sm:py-3.5 bg-black/70 text-[#A1A2F7] hover:text-white border border-[#A1A2F7]/35 font-bold text-sm sm:text-base"
          >
            <Download className="w-4 h-4" />
            {isDownloading ? 'Membuat PNG...' : 'Unduh Kartu (PNG)'}
          </button>
        </div>

        <p
          className="wrapped-title wrapped-fade-up text-[#A1A2F7] font-bold mt-7 sm:mt-9 tracking-tight"
          style={{ fontSize: 'clamp(1.15rem, 2.1vw, 1.85rem)', animationDelay: '280ms' }}
        >
          #McTifyWrapped
        </p>
      </section>

      {/* SHOWCASE CAROUSEL */}
      <section className="relative z-20 max-w-[min(92vw,1040px)] mx-auto px-4 sm:px-8 py-8 sm:py-14 text-center">
        <div key={activeSlide.key} className="wrapped-slide-enter min-h-[210px] sm:min-h-[240px] flex flex-col items-center justify-center">
          <h2
            className="wrapped-title text-[#A1A2F7] font-bold leading-[1.2] max-w-[min(90vw,860px)]"
            style={{ fontSize: 'clamp(1.45rem, 3.6vw, 3.5rem)' }}
          >
            {activeSlide.question}
          </h2>
          <p className="text-[#A1A2F7]/90 mt-3" style={{ fontSize: 'clamp(0.95rem, 1.7vw, 1.65rem)' }}>
            {activeSlide.sub}
          </p>

          <div className="mt-7 inline-flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-white/[0.04] border border-[#A1A2F7]/20">
            {activeSlide.key === 'artist' && stats.topArtists[0] && (
              <>
                <img
                  src={stats.topArtists[0].artwork || DEFAULT_ARTWORK}
                  alt={stats.topArtists[0].name}
                  className="w-12 h-12 rounded-full object-cover"
                />
                <div className="text-left">
                  <div className="text-xs uppercase tracking-wider text-[#A1A2F7]/70">Top Artist #1</div>
                  <div className="text-white font-bold text-lg">{stats.topArtists[0].name}</div>
                  <div className="wrapped-mono text-xs text-[#A9CC52]">{stats.topArtists[0].plays}x diputar</div>
                </div>
              </>
            )}

            {activeSlide.key === 'song' && stats.topSongs[0] && (
              <>
                <img
                  src={stats.topSongs[0].artwork || DEFAULT_ARTWORK}
                  alt={stats.topSongs[0].title}
                  className="w-12 h-12 rounded-lg object-cover"
                />
                <div className="text-left">
                  <div className="text-xs uppercase tracking-wider text-[#A1A2F7]/70">Top Song #1</div>
                  <div className="text-white font-bold text-base sm:text-lg line-clamp-1">{stats.topSongs[0].title}</div>
                  <div className="text-xs text-[#A1A2F7]/80">{stats.topSongs[0].artist}</div>
                </div>
                {onPlayTrack && (
                  <button
                    onClick={() => onPlayTrack(stats.topSongs[0], stats.topSongs)}
                    className="wrapped-pill-btn p-2.5 bg-[#1ED760] text-black ml-2"
                    title="Putar lagu #1"
                  >
                    <Play className="w-4 h-4 fill-current" />
                  </button>
                )}
              </>
            )}

            {activeSlide.key === 'minutes' && (
              <div className="px-4 py-1 text-center">
                <div className="text-xs uppercase tracking-wider text-[#A1A2F7]/70">Total Waktu Mendengarkan</div>
                <div className="wrapped-title-wide text-white text-3xl sm:text-4xl mt-1">
                  {stats.totalMinutes.toLocaleString('id-ID')} menit
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-3.5 mt-8">
          {SHOWCASE_SLIDES.map((s, idx) => (
            <button
              key={s.key}
              onClick={() => setCarouselIdx(idx)}
              aria-label={`Slide ${idx + 1}`}
              className={`rounded-full bg-[#A1A2F7] transition-opacity w-3 h-3 sm:w-5 sm:h-5 ${
                carouselIdx === idx ? 'opacity-100' : 'opacity-40 hover:opacity-70'
              }`}
            />
          ))}
        </div>

        <div className="mt-8">
          <IridescentSpiralGraphic />
        </div>
      </section>

      {/* "What is Wrapped, anyway?" 3-Column Education Section */}
      <section className="relative z-20 max-w-[min(92vw,1240px)] mx-auto px-5 sm:px-8 py-10 sm:py-16 text-center">
        <h2
          className="wrapped-title text-[#A1A2F7] font-bold leading-[1.15]"
          style={{ fontSize: 'clamp(1.5rem, 3.6vw, 3.5rem)' }}
        >
          Apa itu McTify Wrapped?
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12 mt-10 sm:mt-14">
          <div className="space-y-3">
            <h3 className="wrapped-title text-[#A1A2F7] font-bold text-[22px] sm:text-[30px] leading-[1.3]">
              Tahunmu dalam audio
            </h3>
            <p className="text-[#A1A2F7]/90 text-[15px] sm:text-[18px] leading-[1.45]">
              Wrapped mengemas ulang artis, lagu, dan durasi mendengarkanmu sepanjang tahun menjadi cerita visual yang personal.
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="wrapped-title text-[#A1A2F7] font-bold text-[22px] sm:text-[30px] leading-[1.3]">
              Pembuka obrolan
            </h3>
            <p className="text-[#A1A2F7]/90 text-[15px] sm:text-[18px] leading-[1.45]">
              Unduh kartu ringkasan PNG dan bagikan ke Instagram Story, TikTok, atau WhatsApp untuk membandingkan selera musik dengan temanmu.
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="wrapped-title text-[#A1A2F7] font-bold text-[22px] sm:text-[30px] leading-[1.3]">
              Langsung di McTify
            </h3>
            <p className="text-[#A1A2F7]/90 text-[15px] sm:text-[18px] leading-[1.45]">
              Semua statistik dihitung otomatis dari lagu yang kamu putar di Web, Android, dan iOS.{' '}
              <button onClick={() => openStory(0)} className="underline hover:text-white font-semibold">
                Putar sekarang
              </button>
              .
            </p>
          </div>
        </div>
      </section>

      <footer className="relative z-20 max-w-[1058px] mx-auto px-6 pt-8 pb-20 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] text-[#A1A2F7]">
        <span className="underline">McTify Wrapped 2026</span>
        <span className="underline">Privacy</span>
        <span className="underline">Audio Analytics</span>
        <span>Indonesia</span>
        <span>© 2026 McTify</span>
      </footer>

      {storyModal}
    </div>
  );
}
