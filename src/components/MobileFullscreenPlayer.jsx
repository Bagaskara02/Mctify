import React, { useRef, useState, useEffect } from 'react';
import { audioQualityService } from '../services/audioQualityService';
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Mic2,
  ListMusic,
  Sliders,
  Gauge,
  Moon,
  Wand2,
  Maximize2,
} from 'lucide-react';
import { DEFAULT_ARTWORK, cleanTrackTitle } from '../services/musicApi';
import { extractPaletteFromImage } from '../utils/colorExtractor';

const DEFAULT_ARTWORK_FALLBACK = DEFAULT_ARTWORK;

function colorWithAlpha(color, alpha) {
  if (!color || typeof color !== 'string') return `rgba(24,42,68,${alpha})`;
  const c = color.trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex.slice(0, 6);
    if (full.length === 6) {
      const r = parseInt(full.slice(0, 2), 16);
      const g = parseInt(full.slice(2, 4), 16);
      const b = parseInt(full.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return `rgba(${r},${g},${b},${alpha})`;
      }
    }
  }
  const rgbMatch = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]},${rgbMatch[2]},${rgbMatch[3]},${alpha})`;
  }
  return `rgba(24,42,68,${alpha})`;
}

export default function MobileFullscreenPlayer({
  isOpen,
  onClose,
  currentTrack,
  queue = [],
  onPlayTrack,
  isPlaying,
  currentTime,
  duration,
  isShuffle,
  isRepeat,
  repeatMode = 'off',
  isLiked,
  lyricsData = null,
  playbackRate = 1.0,
  onPlaybackRateChange,
  isSleepTimerActive = false,
  onOpenSleepTimer,
  onPlayPause,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onOpenLyrics,
  onOpenQueue,
  onOpenEqualizer,
  onOpenAudioQuality,
  onOpenTransitionModal,
}) {
  const scrubberRef = useRef(null);
  const lyricsContainerRef = useRef(null);
  const activeLineRef = useRef(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [currentQuality, setCurrentQuality] = useState(() => audioQualityService.getQuality());
  const [palette, setPalette] = useState({ primary: '#182a44', secondary: '#121212' });
  const [activeRightTab, setActiveRightTab] = useState('lyrics'); // 'lyrics' | 'queue'

  useEffect(() => {
    if (!currentTrack?.artwork) return;
    let cancelled = false;
    extractPaletteFromImage(currentTrack.artwork).then((pal) => {
      if (!cancelled && pal?.primary) {
        setPalette(pal);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.artwork]);

  useEffect(() => {
    return audioQualityService.subscribe((qId) => {
      setCurrentQuality(qId);
    });
  }, []);

  // Compute active lyric line index cleanly before hooks
  const lyricLines = lyricsData?.lines || [];
  const isSynced = lyricsData?.synced !== false;
  const cleanTitleKey = (currentTrack?.title || '')
    .replace(/\s*[\(\[](official\s*(music\s*)?video|official\s*audio|visualizer|mv|hd|4k)[^\)\]]*[\)\]]/gi, '')
    .toLowerCase()
    .trim();
  const cleanArtistKey = (currentTrack?.artist || '')
    .replace(/\s*-\s*topic$/i, '')
    .toLowerCase()
    .trim();
  const trackKey = cleanTitleKey ? `${cleanTitleKey}__${cleanArtistKey}` : '';
  let syncOffsetSec = 0;
  try {
    if (trackKey) {
      const saved = localStorage.getItem(`mctify_lyrics_sync_${trackKey}`);
      if (saved !== null) syncOffsetSec = parseFloat(saved) || 0;
    }
  } catch {}
  const effectiveLyricTime = Math.max(0, currentTime + 0.08 + syncOffsetSec);
  let activeLyricIdx = -1;
  if (isSynced && lyricLines.length > 0) {
    for (let i = 0; i < lyricLines.length; i++) {
      if (lyricLines[i].time <= effectiveLyricTime) {
        if (i === lyricLines.length - 1 || lyricLines[i + 1].time > effectiveLyricTime) {
          activeLyricIdx = i;
          break;
        }
      }
    }
  }

  // Smooth auto-scroll active line in the horizontal tablet frosted-glass right panel
  useEffect(() => {
    if (!isOpen || activeRightTab !== 'lyrics' || activeLyricIdx < 0) return;
    const container = lyricsContainerRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl) return;
    const targetTop =
      activeEl.offsetTop - container.clientHeight * 0.34 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeLyricIdx, activeRightTab, isOpen, currentTrack?.id]);

  if (!isOpen || !currentTrack) return null;

  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    if (!scrubberRef.current || !duration) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const newTime = ratio * duration;
    setIsScrubbing(true);
    setScrubTime(newTime);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isScrubbing || !scrubberRef.current || !duration) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setScrubTime(ratio * duration);
  };

  const handlePointerUp = (e) => {
    if (!isScrubbing) return;
    setIsScrubbing(false);
    if (scrubberRef.current && duration) {
      const rect = scrubberRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      onSeek(ratio * duration);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}
  };

  const activeDisplayTime = isScrubbing ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (activeDisplayTime / duration) * 100)) : 0;

  const activeLyric = activeLyricIdx !== -1 ? lyricLines[activeLyricIdx] : lyricLines[0];
  const nextLyric = activeLyricIdx !== -1 && activeLyricIdx + 1 < lyricLines.length ? lyricLines[activeLyricIdx + 1] : lyricLines[1];

  // Queue breakdown
  const currentQueueIdx = queue.findIndex((t) => t.id === currentTrack.id);
  const upcomingTracks = currentQueueIdx >= 0 ? queue.slice(currentQueueIdx + 1) : queue.filter((t) => t.id !== currentTrack.id);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#09090c] text-white flex flex-col overflow-hidden safe-pt safe-pb select-none animate-view-fade-in"
    >
      {/* Full-bleed blurred album artwork ambient backdrop */}
      <img
        src={currentTrack.artwork || DEFAULT_ARTWORK_FALLBACK}
        alt=""
        aria-hidden="true"
        onError={(e) => {
          e.currentTarget.onerror = null;
          e.currentTarget.src = DEFAULT_ARTWORK_FALLBACK;
        }}
        className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-3xl opacity-35"
      />
      <div
        className="pointer-events-none absolute inset-0 transition-colors duration-700"
        style={{
          background: `linear-gradient(145deg, ${colorWithAlpha(palette.primary, 0.78)} 0%, ${colorWithAlpha(palette.secondary, 0.86)} 52%, rgba(9,9,12,0.96) 100%)`,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'radial-gradient(circle at 50% 25%, transparent 18%, rgba(0,0,0,0.45) 100%)',
        }}
      />

      {/* Inner Shell */}
      <div className="relative z-10 flex flex-col flex-1 min-h-0 overflow-y-auto md:overflow-hidden px-5 py-2.5 sm:px-7 sm:py-3">
        {/* Top Header */}
        <div className="flex items-center justify-between max-w-6xl w-full mx-auto shrink-0 mb-1.5 md:mb-2">
          <button
            onClick={onClose}
            aria-label="Tutup pemutar layar penuh"
            className="p-2 rounded-full hover:bg-white/10 text-white/85 active:scale-95 transition-transform"
          >
            <ChevronDown className="w-7 h-7" />
          </button>

          <div className="text-center min-w-0 px-3">
            <p className="text-[10px] font-bold tracking-[0.16em] uppercase text-white/65">
              Sedang Memutar
            </p>
            <p className="text-xs font-semibold text-white truncate max-w-[200px] sm:max-w-[380px]">
              {currentTrack.album || 'Koleksi Musik'}
            </p>
          </div>

          <button
            onClick={() => {
              onClose();
              onOpenQueue();
            }}
            aria-label="Buka antrean penuh"
            className="p-2 rounded-full hover:bg-white/10 text-white/85 active:scale-95 transition-transform"
          >
            <ListMusic className="w-6 h-6" />
          </button>
        </div>

        {/* Responsive Main Stage: Stacked on Phone, Full-Height 2-Column Dashboard on Tablet/Desktop (md+) */}
        <div className="w-full max-w-6xl mx-auto flex-1 min-h-0 flex flex-col md:grid md:grid-cols-12 md:gap-7 md:items-stretch pb-3 md:pb-2">
          {/* LEFT STAGE (5 cols on md+): Artwork + Info + Scrubber + Transport + Utility Strip */}
          <div className="md:col-span-5 flex flex-col justify-center min-w-0 md:overflow-y-auto no-scrollbar md:pr-1">
            {/* Big Cover Art with Play/Pause Scale Bounce */}
            <div className="flex justify-center py-1.5 md:py-1 shrink-0">
              <div
                onClick={onOpenLyrics}
                className={`relative aspect-square w-full max-w-[290px] md:w-[clamp(180px,calc(100vh-375px),330px)] md:max-w-[330px] rounded-2xl overflow-hidden bg-[#242424] cursor-pointer transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isPlaying ? 'scale-100' : 'scale-[0.93]'
                }`}
                style={{
                  boxShadow: `0 22px 50px rgba(0,0,0,0.55), 0 0 42px ${colorWithAlpha(palette.primary, 0.42)}`,
                }}
              >
                <img
                  src={currentTrack.artwork || DEFAULT_ARTWORK}
                  alt={currentTrack.title}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_ARTWORK;
                  }}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Track Info & Like */}
            <div className="flex items-center justify-between mt-2.5 md:mt-3 mb-1.5 md:mb-2 gap-3 shrink-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl md:text-[21px] font-black text-white truncate tracking-tight">
                    {cleanTrackTitle(currentTrack.title)}
                  </h2>
                  {currentQuality === 'lossless' && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider bg-gradient-to-r from-amber-400 to-yellow-400 text-black shadow-md">
                      LOSSLESS
                    </span>
                  )}
                </div>
                <p className="text-sm text-white/75 truncate mt-0.5">
                  {currentTrack.artist}
                </p>
              </div>

              <button
                onClick={() => onToggleLike(currentTrack)}
                aria-label={isLiked ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                className={`p-2 rounded-full active:scale-90 transition-transform shrink-0 ${
                  isLiked ? 'text-[#00a3ff]' : 'text-white/70 hover:text-white'
                }`}
              >
                <Heart className={`w-6 h-6 ${isLiked ? 'fill-current' : ''}`} />
              </button>
            </div>

            {/* Progress Bar & Timestamps */}
            <div className="mb-1.5 shrink-0">
              <div
                ref={scrubberRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="relative h-5 flex items-center cursor-pointer select-none touch-none"
              >
                <div className="w-full h-1.5 bg-white/25 rounded-full relative overflow-visible">
                  <div
                    className="absolute left-0 top-0 bottom-0 bg-[#00a3ff] rounded-full"
                    style={{ width: `${progressPercent}%` }}
                  />
                  <div
                    className="w-3.5 h-3.5 rounded-full bg-white shadow-md absolute top-1/2 -translate-y-1/2 -translate-x-1/2"
                    style={{ left: `${progressPercent}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-white/70 font-medium tabular-nums px-0.5">
                <span>{formatTime(activeDisplayTime)}</span>
                <span>-{formatTime(Math.max(0, duration - activeDisplayTime))}</span>
              </div>
            </div>

            {/* Playback Controls */}
            <div className="flex items-center justify-between px-2 mb-2 md:mb-2.5 shrink-0">
              <button
                onClick={onToggleShuffle}
                aria-label="Putar acak"
                className={`p-2 transition-colors ${
                  isShuffle ? 'text-[#00a3ff]' : 'text-white/70 hover:text-white'
                }`}
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                onClick={onPrev}
                aria-label="Lagu sebelumnya"
                className="p-2 text-white active:scale-95 transition-transform"
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>

              <button
                onClick={onPlayPause}
                aria-label={isPlaying ? 'Jeda' : 'Putar'}
                className="w-14 h-14 md:w-14 md:h-14 rounded-full bg-white text-black flex items-center justify-center shadow-xl active:scale-95 transition-transform"
              >
                {isPlaying ? (
                  <Pause className="w-6 h-6 fill-black" />
                ) : (
                  <Play className="w-6 h-6 fill-black ml-0.5" />
                )}
              </button>

              <button
                onClick={onNext}
                aria-label="Lagu berikutnya"
                className="p-2 text-white active:scale-95 transition-transform"
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>

              <button
                onClick={onToggleRepeat}
                aria-label="Mode ulangi"
                className={`p-2 relative transition-colors ${
                  repeatMode !== 'off' || isRepeat ? 'text-[#00a3ff]' : 'text-white/70 hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
                {(repeatMode !== 'off' || isRepeat) && (
                  <span className="w-1 h-1 bg-[#00a3ff] rounded-full absolute bottom-1 left-1/2 -translate-x-1/2" />
                )}
              </button>
            </div>

            {/* Compact Utility Strip */}
            <div className="grid grid-cols-5 gap-1.5">
              <button
                onClick={() => {
                  onClose();
                  onOpenLyrics();
                }}
                className="py-2 px-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] transition-all"
              >
                <Mic2 className="w-4 h-4 text-[#00a3ff]" />
                <span className="text-[10px] font-bold text-white tracking-tight">Lirik</span>
              </button>

              <button
                onClick={() => {
                  onClose();
                  onOpenEqualizer?.();
                }}
                className="py-2 px-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] transition-all"
              >
                <Sliders className="w-4 h-4 text-[#00a3ff]" />
                <span className="text-[10px] font-bold text-white tracking-tight">EQ</span>
              </button>

              <button
                onClick={() => {
                  onClose();
                  onOpenAudioQuality?.();
                }}
                className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] transition-all ${
                  currentQuality === 'lossless'
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                    : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
                }`}
              >
                <Gauge className={`w-4 h-4 ${currentQuality === 'lossless' ? 'text-amber-400' : 'text-[#00a3ff]'}`} />
                <span className="text-[10px] font-bold tracking-tight">
                  {currentQuality === 'lossless' ? 'FLAC' : 'Kualitas'}
                </span>
              </button>

              <button
                onClick={() => {
                  onClose();
                  onOpenSleepTimer?.();
                }}
                className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] transition-all relative ${
                  isSleepTimerActive
                    ? 'bg-[#00a3ff]/20 text-[#00a3ff] border-[#00a3ff]/40'
                    : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
                }`}
              >
                <Moon className={`w-4 h-4 ${isSleepTimerActive ? 'text-[#00a3ff]' : 'text-white/80'}`} />
                <span className="text-[10px] font-bold tracking-tight">Tidur</span>
              </button>

              <button
                onClick={() => {
                  const speeds = [0.75, 1.0, 1.25, 1.5, 2.0];
                  const curIdx = speeds.indexOf(playbackRate);
                  const nextIdx = (curIdx === -1 ? 1 : curIdx + 1) % speeds.length;
                  onPlaybackRateChange?.(speeds[nextIdx]);
                }}
                className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 active:scale-[0.98] transition-all ${
                  playbackRate !== 1.0
                    ? 'bg-[#00a3ff]/20 text-[#00a3ff] border-[#00a3ff]/40'
                    : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
                }`}
              >
                <span className="text-xs font-black text-[#00a3ff] leading-none">{playbackRate}x</span>
                <span className="text-[10px] font-bold text-white/80 tracking-tight">Speed</span>
              </button>
            </div>

            {/* Mobile-only compact 2-line preview card (replaced by full glass panel on md+) */}
            <div
              onClick={() => {
                onClose();
                onOpenLyrics();
              }}
              style={{
                background: `linear-gradient(145deg, ${colorWithAlpha(palette.primary, 0.82)} 0%, rgba(20,22,27,0.92) 100%)`,
              }}
              className="md:hidden mt-4 mb-2 p-4 rounded-2xl border border-white/15 shadow-xl cursor-pointer active:scale-[0.99] transition-all"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <Mic2 className="w-4 h-4 text-white" />
                  <span className="text-xs font-black tracking-wide text-white">Lirik</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-black/30 text-[10px] font-bold text-white">
                  Layar Penuh ↗
                </span>
              </div>

              {lyricLines.length === 0 ? (
                <p className="text-sm font-bold text-white/75">
                  Ketuk untuk membuka lirik sinkron &amp; mode karaoke penuh...
                </p>
              ) : (
                <div className="space-y-1">
                  <p className="text-base font-black text-white leading-snug line-clamp-2">
                    {activeLyric?.romanizedText || activeLyric?.text}
                  </p>
                  {nextLyric?.text && (
                    <p className="text-sm font-extrabold text-white/75 leading-snug line-clamp-2">
                      {nextLyric?.romanizedText || nextLyric.text}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT STAGE (7 cols on md+): Full-Height Frosted Glass Lirik Live | Antrean Dashboard */}
          <div className="hidden md:flex md:col-span-7 flex-col min-h-0 max-h-[calc(100vh-116px)] bg-white/[0.07] backdrop-blur-2xl border border-white/15 rounded-3xl overflow-hidden shadow-2xl">
            {/* Segmented Tab Header */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
              <div className="flex-1 flex p-1 rounded-2xl bg-black/30 border border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveRightTab('lyrics')}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all ${
                    activeRightTab === 'lyrics'
                      ? 'bg-white/20 text-white shadow-sm'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                  <span>Lirik Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveRightTab('queue')}
                  className={`flex-1 py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all ${
                    activeRightTab === 'queue'
                      ? 'bg-white/20 text-white shadow-sm'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <ListMusic className="w-4 h-4" />
                  <span>Antrean ({upcomingTracks.length})</span>
                </button>
              </div>

              {activeRightTab === 'lyrics' ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLyrics();
                  }}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-black/30 hover:bg-black/45 border border-white/15 text-[11px] font-extrabold text-white flex items-center gap-1.5 transition-colors"
                >
                  <span>Layar Penuh</span>
                  <Maximize2 className="w-3 h-3" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenTransitionModal) {
                      onOpenTransitionModal();
                    } else {
                      onClose();
                      onOpenQueue();
                    }
                  }}
                  className="shrink-0 px-3 py-2 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-300/40 text-[11px] font-extrabold text-cyan-200 flex items-center gap-1.5 transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Transisi BETA</span>
                </button>
              )}
            </div>

            {/* Tab 0: Lirik Live */}
            {activeRightTab === 'lyrics' && (
              <div className="flex-1 min-h-0 relative">
                {lyricLines.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8">
                    <div className="w-14 h-14 rounded-full bg-white/10 border border-white/15 flex items-center justify-center mb-4">
                      <Mic2 className="w-6 h-6 text-white/75" />
                    </div>
                    <p className="text-base font-extrabold text-white">
                      Lirik sinkron belum tersedia atau sedang dimuat
                    </p>
                    <p className="text-xs text-white/60 mt-1.5 max-w-xs">
                      Anda tetap dapat membuka tampilan lirik layar penuh atau berpindah ke tab Antrean.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLyrics();
                      }}
                      className="mt-5 px-5 py-2.5 rounded-full bg-white text-black text-xs font-black hover:scale-105 active:scale-95 transition-transform"
                    >
                      Buka Lirik Penuh
                    </button>
                  </div>
                ) : (
                  <div
                    ref={lyricsContainerRef}
                    className="h-full overflow-y-auto no-scrollbar px-7 py-8 space-y-4"
                    style={{
                      WebkitMaskImage:
                        'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
                      maskImage:
                        'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
                    }}
                  >
                    {lyricLines.map((line, idx) => {
                      const isActive = idx === activeLyricIdx;
                      const isPast = activeLyricIdx >= 0 && idx < activeLyricIdx;
                      const text = line.romanizedText || line.text;
                      if (!text || !text.trim()) return null;
                      return (
                        <button
                          key={`${idx}-${line.time}`}
                          ref={isActive ? activeLineRef : null}
                          type="button"
                          onClick={() => {
                            if (typeof line.time === 'number') {
                              onSeek(line.time);
                            }
                          }}
                          className={`block w-full text-left transition-all duration-300 leading-snug tracking-tight cursor-pointer ${
                            isActive
                              ? 'text-xl lg:text-2xl font-black text-white scale-[1.01] origin-left'
                              : isPast
                              ? 'text-base lg:text-lg font-bold text-white/35 hover:text-white/70'
                              : 'text-base lg:text-lg font-bold text-white/60 hover:text-white/90'
                          }`}
                          style={
                            isActive
                              ? { textShadow: '0 0 22px rgba(0,163,255,0.65)' }
                              : undefined
                          }
                        >
                          {text}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 1: Antrean Berikutnya */}
            {activeRightTab === 'queue' && (
              <div className="flex-1 min-h-0 flex flex-col">
                {/* Currently Playing Highlight */}
                <div className="px-4 pt-3 pb-2 shrink-0">
                  <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/10 border border-[#00a3ff]/35">
                    <img
                      src={currentTrack.artwork || DEFAULT_ARTWORK}
                      alt={currentTrack.title}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_ARTWORK;
                      }}
                      className="w-11 h-11 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[9px] font-black tracking-widest uppercase text-[#00a3ff]">
                        Sedang Diputar
                      </p>
                      <p className="text-sm font-extrabold text-white truncate">
                        {cleanTrackTitle(currentTrack.title)}
                      </p>
                      <p className="text-xs text-white/65 truncate">{currentTrack.artist}</p>
                    </div>
                    <span className="text-xs text-white/65 font-medium tabular-nums shrink-0 pr-1">
                      {formatTime(duration || currentTrack.duration)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between px-5 py-1.5 shrink-0">
                  <span className="text-[10px] font-extrabold tracking-widest uppercase text-white/55">
                    Berikutnya dalam Antrean
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQueue();
                    }}
                    className="text-[11px] font-extrabold text-[#00a3ff] hover:underline"
                  >
                    Kelola Antrean
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3 pb-4 space-y-1">
                  {upcomingTracks.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6">
                      <ListMusic className="w-9 h-9 text-white/35 mb-2.5" />
                      <p className="text-sm font-bold text-white/75">
                        Belum ada lagu berikutnya dalam antrean
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenQueue();
                        }}
                        className="mt-3 px-4 py-1.5 rounded-full border border-white/25 text-xs font-bold text-white hover:bg-white/10"
                      >
                        Buka Antrean Penuh
                      </button>
                    </div>
                  ) : (
                    upcomingTracks.map((t, i) => (
                      <button
                        key={`${t.id}-${i}`}
                        type="button"
                        onClick={() => onPlayTrack?.(t)}
                        className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/10 active:scale-[0.99] transition-all text-left"
                      >
                        <img
                          src={t.artwork || DEFAULT_ARTWORK}
                          alt={t.title}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = DEFAULT_ARTWORK;
                          }}
                          className="w-11 h-11 rounded-lg object-cover shrink-0 bg-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">
                            {cleanTrackTitle(t.title)}
                          </p>
                          <p className="text-xs text-white/60 truncate">{t.artist}</p>
                        </div>
                        <span className="text-xs text-white/55 tabular-nums shrink-0 pr-1">
                          {formatTime(t.duration)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
