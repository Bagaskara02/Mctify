import React, { useEffect, useRef, useState } from 'react';
import { 
  X, 
  Maximize2, 
  Minimize2, 
  Music,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ArrowDownToLine
} from 'lucide-react';
import { extractPaletteFromImage } from '../utils/colorExtractor';
import { DEFAULT_ARTWORK, getHighResArtworkUrl } from '../services/musicApi';
import { isNonLatin } from '../utils/romanizer';

/**
 * Spicy Lyrics True Syllable & Word-Synced Karaoke Wipe
 * Driven directly by studio-grade start/end timestamps (Apple Music / NetEase YRC / Musixmatch style)
 */
function KaraokeWord({ word, currentTimeSec, onTap }) {
  const start = word.startTime;
  const end = word.endTime;
  const dur = Math.max(0.04, word.duration || (end - start));

  let progress = 0;
  if (currentTimeSec < start) {
    progress = 0;
  } else if (currentTimeSec >= end) {
    progress = 1;
  } else {
    progress = Math.max(0, Math.min(1, (currentTimeSec - start) / dur));
  }

  const isActivelySinging = progress > 0 && progress < 1;
  const isFinished = progress >= 1;

  // Syllable/character-level sub-sweep if chars array exists
  if (word.chars && word.chars.length > 0) {
    return (
      <span
        onClick={(e) => {
          e.stopPropagation();
          onTap?.();
        }}
        className={`inline-flex items-baseline cursor-pointer select-none transition-all duration-100 ${
          isActivelySinging
            ? 'scale-[1.04] -translate-y-0.5 font-black drop-shadow-[0_0_16px_rgba(59,130,246,0.85)]'
            : isFinished
            ? 'text-white font-extrabold drop-shadow-[0_0_8px_rgba(255,255,255,0.25)]'
            : 'text-white/28 font-bold hover:text-white/60'
        }`}
        style={{ letterSpacing: '-0.02em' }}
      >
        {word.chars.map((ch, idx) => {
          let cp = 0;
          if (currentTimeSec < ch.startTime) {
            cp = 0;
          } else if (currentTimeSec >= ch.endTime) {
            cp = 1;
          } else {
            const cd = Math.max(0.02, ch.duration || (ch.endTime - ch.startTime));
            cp = Math.max(0, Math.min(1, (currentTimeSec - ch.startTime) / cd));
          }

          const isCharActive = cp > 0 && cp < 1;
          const charPercent = (cp * 100).toFixed(1);

          return (
            <span
              key={idx}
              className="inline-block"
              style={
                isCharActive
                  ? {
                      backgroundImage: `linear-gradient(90deg, #FFFFFF 0%, #FFFFFF ${Math.max(0, charPercent - 4)}%, #60A5FA ${charPercent}%, rgba(255, 255, 255, 0.28) ${Math.min(100, Number(charPercent) + 8)}%, rgba(255, 255, 255, 0.28) 100%)`,
                      WebkitBackgroundClip: 'text',
                      WebkitTextFillColor: 'transparent',
                      filter: 'drop-shadow(0 0 12px rgba(59, 130, 246, 0.95))',
                    }
                  : cp >= 1
                  ? { color: '#FFFFFF' }
                  : { color: 'rgba(255, 255, 255, 0.28)' }
              }
            >
              {ch.char}
            </span>
          );
        })}
      </span>
    );
  }

  // Word-level smooth gradient wipe
  const p = (progress * 100).toFixed(1);

  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        onTap?.();
      }}
      className={`inline-block cursor-pointer select-none transition-all duration-100 ${
        isActivelySinging
          ? 'scale-[1.04] -translate-y-0.5 font-black'
          : isFinished
          ? 'text-white font-extrabold drop-shadow-[0_0_8px_rgba(255,255,255,0.25)]'
          : 'text-white/28 font-bold hover:text-white/60'
      }`}
      style={{
        letterSpacing: '-0.02em',
        ...(isActivelySinging
          ? {
              backgroundImage: `linear-gradient(90deg, #FFFFFF 0%, #FFFFFF ${Math.max(0, p - 5)}%, #60A5FA ${p}%, rgba(255, 255, 255, 0.28) ${Math.min(100, Number(p) + 8)}%, rgba(255, 255, 255, 0.28) 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 0 14px rgba(59, 130, 246, 0.9))',
            }
          : {}),
      }}
    >
      {word.word}
    </span>
  );
}

function KaraokeLineFallback({ line, displayText, currentTimeSec }) {
  const text = displayText || line.romanizedText || line.text;
  const dur = Math.max(0.5, line.duration || (line.endTime - line.time) || 3.5);
  let progress = 0;
  if (currentTimeSec < line.time) {
    progress = 0;
  } else if (currentTimeSec >= (line.endTime || line.time + dur)) {
    progress = 1;
  } else {
    progress = Math.max(0, Math.min(1, (currentTimeSec - line.time) / dur));
  }
  const p = (progress * 100).toFixed(1);
  const isActivelySinging = progress > 0 && progress < 1;

  return (
    <span
      className={`inline-block transition-all duration-100 ${
        isActivelySinging ? 'font-black scale-[1.01]' : 'font-extrabold'
      }`}
      style={
        isActivelySinging
          ? {
              backgroundImage: `linear-gradient(90deg, #FFFFFF 0%, #FFFFFF ${Math.max(0, p - 4)}%, #60A5FA ${p}%, rgba(255, 255, 255, 0.28) ${Math.min(100, Number(p) + 6)}%, rgba(255, 255, 255, 0.28) 100%)`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: 'drop-shadow(0 0 16px rgba(59, 130, 246, 0.85))',
            }
          : {
              color: progress >= 1 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.28)',
            }
      }
    >
      {text}
    </span>
  );
}

function InterludeLine({ line, currentTimeSec, isActive, isPast }) {
  const dur = Math.max(0.5, line.endTime - line.time);
  const progress = Math.max(0, Math.min(1, (currentTimeSec - line.time) / dur));

  return (
    <div
      className={`transition-all duration-500 py-5 flex items-center gap-3 select-none ${
        isActive
          ? 'opacity-100 scale-100'
          : isPast
          ? 'opacity-20 scale-95'
          : 'opacity-55 scale-95'
      }`}
    >
      <div className="flex items-center gap-3">
        {[0, 1, 2].map((i) => {
          const phase = progress * Math.PI * 4 - i * 0.9;
          const wave = isActive ? (Math.sin(phase) * 0.5 + 0.5) : 0;
          const scale = isActive ? 0.85 + wave * 0.55 : 0.9;
          const opacity = isActive ? 0.35 + wave * 0.65 : 0.25;
          return (
            <span
              key={i}
              className="w-3 h-3 rounded-full bg-white transition-transform duration-150"
              style={{
                transform: `scale(${scale.toFixed(2)})`,
                opacity: Number(opacity.toFixed(2)),
                boxShadow: isActive && wave > 0.55 ? '0 0 14px rgba(96,165,250,0.85)' : 'none',
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export default function BeautifulLyrics({
  track,
  currentTime,
  duration,
  lyricsData,
  isLoadingLyrics,
  isPlaying,
  playbackRate = 1.0,
  onPlayPause,
  onPrev,
  onNext,
  onSeek,
  onClose,
}) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [palette, setPalette] = useState({ primary: '#2563EB', secondary: '#3B82F6', tertiary: '#1D4ED8' });
  const [userScrolled, setUserScrolled] = useState(false);

  // Normalized track-specific sync key (immune to YouTube video title noise)
  const cleanTitle = (track?.title || '')
    .replace(/\s*[\(\[](official\s*(music\s*)?video|official\s*audio|visualizer|mv|hd|4k)[^\)\]]*[\)\]]/gi, '')
    .toLowerCase()
    .trim();
  const cleanArtist = (track?.artist || '')
    .replace(/\s*-\s*topic$/i, '')
    .toLowerCase()
    .trim();
  const trackKey = cleanTitle ? `${cleanTitle}__${cleanArtist}` : '';

  // User lyric timing sync calibration (persisted strictly per-track so one song never corrupts others)
  const [syncOffsetSec, setSyncOffsetSec] = useState(() => {
    try {
      if (trackKey) {
        const perTrack = localStorage.getItem(`mctify_lyrics_sync_${trackKey}`);
        if (perTrack !== null) return parseFloat(perTrack);
      }
      return 0;
    } catch {
      return 0;
    }
  });

  // Re-sync whenever current track changes
  useEffect(() => {
    if (!trackKey) {
      setSyncOffsetSec(0);
      return;
    }
    try {
      const perTrack = localStorage.getItem(`mctify_lyrics_sync_${trackKey}`);
      if (perTrack !== null) {
        setSyncOffsetSec(parseFloat(perTrack));
      } else {
        setSyncOffsetSec(0);
      }
    } catch {
      setSyncOffsetSec(0);
    }
  }, [trackKey]);

  // Lyric script display mode: 'romaja' (Huruf Biasa / Latin), 'dual' (Romaja + Asli), 'native' (Asli)
  const [scriptMode, setScriptMode] = useState(() => {
    try {
      const saved = localStorage.getItem('mctify_lyrics_script_mode');
      if (saved === 'romaja' || saved === 'dual' || saved === 'native') return saved;
    } catch {}
    return 'romaja'; // Default to "Huruf Biasa" (Romanized Latin)
  });

  const cycleScriptMode = () => {
    setScriptMode((prev) => {
      const next = prev === 'romaja' ? 'dual' : prev === 'dual' ? 'native' : 'romaja';
      try {
        localStorage.setItem('mctify_lyrics_script_mode', next);
      } catch (_) {}
      return next;
    });
  };

  const updateSyncOffset = (delta) => {
    setSyncOffsetSec((prev) => {
      const next = Math.round((prev + delta) * 10) / 10;
      try {
        if (trackKey) {
          localStorage.setItem(`mctify_lyrics_sync_${trackKey}`, next.toString());
        }
      } catch (_) {}
      return next;
    });
  };

  const resetSyncOffset = () => {
    setSyncOffsetSec(0);
    try {
      if (trackKey) {
        localStorage.removeItem(`mctify_lyrics_sync_${trackKey}`);
      }
    } catch (_) {}
  };

  // Monotonic, buffer-safe time tracker locked to player clock (never drifts during YouTube buffering)
  const [smoothTime, setSmoothTime] = useState(currentTime || 0);
  const smoothTimeRef = useRef(currentTime || 0);
  const lastSyncWallRef = useRef(performance.now());
  const lastSyncPlayerRef = useRef(currentTime || 0);
  const isPlayerAdvancingRef = useRef(false);

  const containerRef = useRef(null);
  const scrollTimeoutRef = useRef(null);
  const activeLineRef = useRef(null);

  // Reset clock immediately on track change so previous song's timestamp never bleeds into new song
  useEffect(() => {
    const startSec = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
    lastSyncPlayerRef.current = startSec;
    lastSyncWallRef.current = performance.now();
    smoothTimeRef.current = startSec;
    isPlayerAdvancingRef.current = false;
    setSmoothTime(startSec);
    setUserScrolled(false);
  }, [track?.id, track?.videoId, track?.title]);

  // Synchronize reference with player's actual reported currentTime
  useEffect(() => {
    const now = performance.now();
    const safeCur = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
    const prevPlayer = lastSyncPlayerRef.current;
    const playerDelta = safeCur - prevPlayer;

    // Player is genuinely advancing if currentTime moved forward between ticks
    isPlayerAdvancingRef.current = isPlaying && playerDelta > 0.005 && playerDelta < 1.5;
    lastSyncPlayerRef.current = safeCur;
    lastSyncWallRef.current = now;

    // Snap immediately on pause, at start (<= 0.15s), or if drift exceeds 0.20s
    if (!isPlaying || safeCur <= 0.15 || Math.abs(safeCur - smoothTimeRef.current) > 0.20) {
      smoothTimeRef.current = safeCur;
      setSmoothTime(safeCur);
    } else if (safeCur > smoothTimeRef.current) {
      smoothTimeRef.current = safeCur;
      setSmoothTime(safeCur);
    }
  }, [currentTime, isPlaying]);

  // High-precision 60fps micro-interpolation between 100ms player ticks (bounded to 180ms max so buffering never drifts ahead)
  useEffect(() => {
    if (!isPlaying) {
      isPlayerAdvancingRef.current = false;
      smoothTimeRef.current = currentTime || 0;
      setSmoothTime(currentTime || 0);
      return;
    }
    let animId;
    const rate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1.0;
    const loop = () => {
      if (isPlayerAdvancingRef.current && lastSyncPlayerRef.current > 0.05) {
        const now = performance.now();
        const dt = (now - lastSyncWallRef.current) / 1000;
        if (dt >= 0 && dt <= 0.18) {
          const nextTime = lastSyncPlayerRef.current + dt * rate;
          if (nextTime > smoothTimeRef.current) {
            smoothTimeRef.current = nextTime;
            setSmoothTime(nextTime);
          }
        }
      }
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, playbackRate]);

  // Extract vibrant colors from album artwork for ambient backdrop
  useEffect(() => {
    if (track?.artwork) {
      extractPaletteFromImage(getHighResArtworkUrl(track.artwork)).then(pal => {
        setPalette({
          primary: pal.primary || '#2563EB',
          secondary: pal.secondary || '#3B82F6',
          tertiary: '#1D4ED8',
        });
      });
    }
  }, [track?.artwork]);

  const lines = lyricsData?.lines || [];
  const isSynced = lyricsData?.synced !== false;
  const hasNonLatinLyrics = lines.some((l) => l.hasRomanization || isNonLatin(l.text));

  // Fine-tuned visual attack lead (+0.08s / 80ms) matching RightSidebar & MobileFullscreen
  const visualAttackLeadSec = 0.08;
  const effectiveTime = Math.max(0, smoothTime + visualAttackLeadSec + syncOffsetSec);

  // Determine active line index (only for synchronized lyrics)
  let activeIndex = -1;
  if (isSynced) {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= effectiveTime) {
        if (i === lines.length - 1 || lines[i + 1].time > effectiveTime) {
          activeIndex = i;
          break;
        }
      }
    }
  }

  // Smooth autoscroll to keep active line centered
  useEffect(() => {
    if (userScrolled || activeIndex === -1) return;

    if (activeLineRef.current && containerRef.current) {
      const container = containerRef.current;
      const element = activeLineRef.current;

      const elementTop = element.offsetTop;
      const elementHeight = element.offsetHeight;
      const containerHeight = container.offsetHeight;

      const targetScroll = elementTop - containerHeight * 0.38 + elementHeight / 2;

      container.scrollTo({
        top: Math.max(0, targetScroll),
        behavior: 'smooth',
      });
    }
  }, [activeIndex, userScrolled]);

  // Keyboard UX: Escape closes lyrics cleanly
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const scrollBackToActive = () => {
    setUserScrolled(false);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    if (activeLineRef.current && containerRef.current) {
      const container = containerRef.current;
      const element = activeLineRef.current;
      const targetScroll = element.offsetTop - container.offsetHeight * 0.38 + element.offsetHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetScroll),
        behavior: 'smooth',
      });
    }
  };

  const handleUserScroll = () => {
    setUserScrolled(true);
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      setUserScrolled(false);
    }, 3200);
  };

  return (
    <div 
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#06080e] select-none transition-all duration-500 safe-pt ${
        isFullscreen ? 'p-0 pb-0' : 'p-3 sm:p-6 pb-20 md:pb-24'
      }`}
    >
      {/* Dynamic Ambient Background - Fluid Blurred Album Glow (Apple Music / Spicy Lyrics) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div 
          className="absolute -top-[20%] -left-[15%] w-[75vw] h-[75vw] rounded-full blur-[140px] opacity-50 animate-drift-1 transition-colors duration-1000"
          style={{ background: `radial-gradient(circle, ${palette.primary} 0%, transparent 70%)` }}
        />
        <div 
          className="absolute top-[25%] -right-[20%] w-[70vw] h-[70vw] rounded-full blur-[150px] opacity-42 animate-drift-2 transition-colors duration-1000"
          style={{ background: `radial-gradient(circle, ${palette.secondary} 0%, transparent 70%)` }}
        />
        <div 
          className="absolute -bottom-[25%] left-[20%] w-[80vw] h-[80vw] rounded-full blur-[160px] opacity-38 animate-drift-3 transition-colors duration-1000"
          style={{ background: `radial-gradient(circle, ${palette.tertiary} 0%, transparent 70%)` }}
        />
        {/* Contrast Darkening Overlay */}
        <div className="absolute inset-0 bg-black/58 backdrop-blur-[72px]" />
      </div>

      {/* Floating Minimal Controls (Top Right: Timing Calibrator, Fullscreen & Close) */}
      <div className="absolute top-3 right-3 sm:top-5 sm:right-6 z-30 flex flex-wrap justify-end items-center gap-1.5 sm:gap-2 max-w-[92vw]">
        {/* Real-time Lyrics Timing Calibrator (Synced) or Static Indicator */}
        {isSynced ? (
          <div 
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/10 text-xs font-semibold text-white/80 shadow-lg"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updateSyncOffset(-0.1);
              }}
              className="px-1.5 py-0.5 rounded hover:bg-white/20 text-white font-mono transition-colors active:scale-90"
              title="Mundur 0.1s (perlambat lirik jika lirik mendahului lagu)"
            >
              -0.1s
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                resetSyncOffset();
              }}
              className={`px-2 py-0.5 font-mono text-[11px] transition-colors ${
                syncOffsetSec !== 0 ? 'text-[#00a3ff] font-bold drop-shadow-[0_0_8px_rgba(0,163,255,0.6)]' : 'hover:text-white'
              }`}
              title="Klik untuk reset sinkronisasi lirik ke normal (0.0s)"
            >
              Sync {syncOffsetSec >= 0 ? `+${syncOffsetSec.toFixed(1)}s` : `${syncOffsetSec.toFixed(1)}s`}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updateSyncOffset(0.1);
              }}
              className="px-1.5 py-0.5 rounded hover:bg-white/20 text-white font-mono transition-colors active:scale-90"
              title="Maju 0.1s (percepat lirik jika lirik terlambat di belakang lagu)"
            >
              +0.1s
            </button>
          </div>
        ) : (
          <span className="px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/10 text-xs font-semibold text-white/70 shadow-lg">
            Lirik Statis
          </span>
        )}

        {/* Script Mode Toggle (Romaja / Huruf Biasa, Dual, Native) */}
        {hasNonLatinLyrics && (
          <button
            onClick={cycleScriptMode}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-semibold text-white/90 backdrop-blur-md transition-all active:scale-95 shadow-lg"
            title="Ganti Mode Huruf Lirik: Romaja (Huruf Biasa) / Dual (Dua Huruf) / Asli (Hangul/Karakter Asli)"
          >
            <span className="text-[10px] uppercase font-black tracking-wider px-1.5 py-0.5 rounded bg-blue-500/30 text-blue-300">
              {scriptMode === 'romaja' ? 'Romaja' : scriptMode === 'dual' ? 'Dual' : 'Asli'}
            </span>
            <span className="hidden sm:inline">
              {scriptMode === 'romaja' ? 'Huruf Biasa' : scriptMode === 'dual' ? 'Romaja + Asli' : 'Tulisan Asli'}
            </span>
          </button>
        )}

        <button
          onClick={() => setIsFullscreen(!isFullscreen)}
          className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white backdrop-blur-md transition-all active:scale-95"
          title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button
          onClick={onClose}
          className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-all active:scale-95"
          title="Tutup Lirik"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Container - Apple Music iPad Split-Screen starting at md: (768px+) */}
      <div className="relative z-10 flex-1 grid grid-cols-1 md:grid-cols-12 gap-4 lg:gap-8 min-h-0 max-w-7xl w-full mx-auto overflow-hidden pt-10 md:pt-0">
        {/* Left Column: Artwork, Aura Glow & Quick Transport Controls (ALL iPads portrait & landscape) */}
        <div className="hidden md:flex md:col-span-5 lg:col-span-4 flex-col justify-center items-center lg:items-start p-4 lg:p-8 select-none overflow-y-auto no-scrollbar">
          <div className="relative mb-5 lg:mb-7">
            <div
              className={`absolute -inset-4 rounded-[36px] blur-2xl transition-all duration-700 pointer-events-none ${
                isPlaying ? 'opacity-60 scale-105' : 'opacity-25 scale-95'
              }`}
              style={{ background: `radial-gradient(circle, ${palette.primary} 0%, transparent 70%)` }}
            />
            <img
              src={
                (track?.artwork && !track.artwork.includes('sqp=') && track.artwork.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg')) ||
                (track?.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : DEFAULT_ARTWORK)
              } 
              alt={track?.title} 
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth === 120 && e.currentTarget.naturalHeight === 90) {
                  if (track?.videoId) {
                    e.currentTarget.src = `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
                  } else {
                    e.currentTarget.src = DEFAULT_ARTWORK;
                  }
                }
              }}
              onError={(e) => {
                e.currentTarget.onerror = null;
                if (track?.videoId && !e.currentTarget.src.includes('hqdefault.jpg')) {
                  e.currentTarget.src = `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
                } else {
                  e.currentTarget.src = DEFAULT_ARTWORK;
                }
              }}
              className={`relative w-44 h-44 lg:w-64 lg:h-64 xl:w-80 xl:h-80 rounded-3xl object-cover shadow-2xl border border-white/15 bg-neutral-900 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isPlaying ? 'scale-100' : 'scale-[0.94]'
              }`}
              style={{
                boxShadow: `0 25px 60px -15px ${palette.primary}99`,
              }}
            />
          </div>

          <div className="max-w-xs w-full text-center lg:text-left space-y-1.5">
            <h1 className="text-white text-xl lg:text-3xl font-black tracking-tight line-clamp-2 leading-tight">
              {track?.title}
            </h1>
            <p className="text-white/80 text-sm lg:text-lg font-bold truncate">
              {track?.artist}
            </p>
            {track?.album && (
              <p className="text-white/45 text-xs lg:text-sm font-semibold truncate">
                {track?.album}
              </p>
            )}
          </div>

          {/* Inline quick transport controls for effortless tablet UX */}
          {onPlayPause && (
            <div className="mt-5 flex items-center justify-center lg:justify-start gap-4">
              {onPrev && (
                <button
                  onClick={onPrev}
                  className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all active:scale-90"
                  title="Lagu Sebelumnya"
                  aria-label="Lagu Sebelumnya"
                >
                  <SkipBack className="w-5 h-5 fill-current" />
                </button>
              )}
              <button
                onClick={onPlayPause}
                className="w-13 h-13 rounded-full bg-white hover:scale-105 active:scale-95 text-black flex items-center justify-center shadow-2xl transition-transform"
                title={isPlaying ? 'Jeda' : 'Putar'}
                aria-label={isPlaying ? 'Jeda' : 'Putar'}
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 fill-black" />
                ) : (
                  <Play className="w-6 h-6 fill-black ml-0.5" />
                )}
              </button>
              {onNext && (
                <button
                  onClick={onNext}
                  className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all active:scale-90"
                  title="Lagu Berikutnya"
                  aria-label="Lagu Berikutnya"
                >
                  <SkipForward className="w-5 h-5 fill-current" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Feathered Cinematic Flowing Lyrics */}
        <div className="relative col-span-1 md:col-span-7 lg:col-span-8 min-h-0 flex flex-col">
          <div 
            ref={containerRef}
            onScroll={handleUserScroll}
            style={{
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 11%, black 85%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 11%, black 85%, transparent 100%)',
            }}
            className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-10 pt-12 pb-44 scroll-smooth relative no-scrollbar"
          >
          {isLoadingLyrics ? (
            <div className="h-full flex flex-col items-center justify-center gap-4 text-white/50">
              <div className="w-10 h-10 border-4 border-white/20 border-t-[#3B82F6] rounded-full animate-spin" />
              <p className="text-sm font-medium animate-pulse">Menghubungkan lirik sinkron studio...</p>
            </div>
          ) : lines.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4 text-white/40">
              <Music className="w-16 h-16 opacity-30 stroke-[1.5]" />
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">Lirik Belum Tersedia</h3>
                <p className="text-sm max-w-md">
                  Lirik untuk lagu ini belum terdaftar di database sinkronisasi.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-8 sm:space-y-10 py-32 select-none">
              {lines.map((line, idx) => {
                const isActive = idx === activeIndex;
                const nextIdx = activeIndex === -1 ? 0 : activeIndex + 1;
                const isImmediateNext = idx === nextIdx;
                const isUpcoming = idx > nextIdx;
                const isPast = activeIndex !== -1 && idx < activeIndex;

                // Instrumental interlude line (3 dots)
                if (line.isInstrumental || line.isInterlude) {
                  return (
                    <div key={line.id || idx} ref={isActive ? activeLineRef : null}>
                      <InterludeLine
                        line={line}
                        currentTimeSec={effectiveTime}
                        isActive={isActive}
                        isPast={isPast}
                      />
                    </div>
                  );
                }

                const useRomanized = (scriptMode === 'romaja' || scriptMode === 'dual') && line.hasRomanization;
                const displayWords = (useRomanized && line.romanizedWords) ? line.romanizedWords : line.words;
                const displayText = useRomanized ? (line.romanizedText || line.text) : line.text;
                const showDualNative = scriptMode === 'dual' && line.hasRomanization && line.text !== displayText;

                const isLineActive = isSynced && isActive;
                const isLineImmediateNext = isSynced && isImmediateNext;
                const isLineUpcoming = isSynced && isUpcoming;
                const distance = isSynced && !userScrolled && activeIndex !== -1 ? Math.abs(idx - activeIndex) : 0;
                const blurClass = !isSynced || userScrolled || distance === 0
                  ? 'blur-0'
                  : distance === 1
                  ? 'blur-[0.6px] hover:blur-0'
                  : 'blur-[1.6px] hover:blur-0';

                return (
                  <div
                    key={line.id || idx}
                    ref={isLineActive ? activeLineRef : null}
                    onClick={() => {
                      if (isSynced) {
                        setUserScrolled(false);
                        onSeek(line.time);
                      }
                    }}
                    className={`cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] transform origin-left leading-snug ${blurClass} ${
                      !isSynced
                        ? 'opacity-88 hover:opacity-100 scale-100 font-bold text-2xl sm:text-3xl md:text-3xl lg:text-4xl text-white/90 hover:text-white py-1'
                        : isLineActive
                        ? 'opacity-100 scale-100 font-black text-3xl sm:text-4xl md:text-4xl lg:text-5xl text-white'
                        : isLineImmediateNext
                        ? 'opacity-82 hover:opacity-100 scale-[0.97] font-black text-2xl sm:text-3xl md:text-3xl lg:text-4xl text-white/88 drop-shadow-sm hover:scale-[0.99] hover:text-white'
                        : isLineUpcoming
                        ? 'opacity-58 hover:opacity-95 scale-[0.95] font-extrabold text-2xl sm:text-3xl md:text-3xl lg:text-4xl text-white/65 hover:scale-[0.97] hover:text-white'
                        : 'opacity-28 hover:opacity-75 scale-[0.93] font-semibold text-2xl sm:text-3xl md:text-3xl lg:text-4xl text-white/35'
                    }`}
                  >
                    {isLineActive ? (
                      <div>
                        {displayWords && displayWords.length > 0 ? (
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                            {displayWords.map((w) => (
                              <KaraokeWord
                                key={w.id}
                                word={w}
                                currentTimeSec={effectiveTime}
                                onTap={() => onSeek(w.startTime)}
                              />
                            ))}
                          </div>
                        ) : (
                          <KaraokeLineFallback
                            line={line}
                            displayText={displayText}
                            currentTimeSec={effectiveTime}
                          />
                        )}
                        {showDualNative && (
                          <div className="text-base sm:text-lg md:text-xl font-bold text-white/50 tracking-normal mt-2 select-text">
                            {line.text}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1">
                        <span>{displayText}</span>
                        {showDualNative && (
                          <span
                            className={`text-sm sm:text-base font-semibold tracking-normal transition-colors ${
                              isImmediateNext
                                ? 'text-white/60'
                                : isUpcoming
                                ? 'text-white/45'
                                : 'text-white/20'
                            }`}
                          >
                            {line.text}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>

          {/* UX Floating Pill: Return to active sung line after manual scrolling */}
          {userScrolled && isSynced && activeIndex !== -1 && (
            <button
              onClick={scrollBackToActive}
              className="absolute bottom-6 right-4 sm:right-8 z-20 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xl border border-white/25 text-white text-xs font-bold flex items-center gap-2 shadow-2xl animate-popover-up transition-all active:scale-95"
            >
              <ArrowDownToLine className="w-3.5 h-3.5 text-[#60A5FA]" />
              <span>Kembali ke baris aktif</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
