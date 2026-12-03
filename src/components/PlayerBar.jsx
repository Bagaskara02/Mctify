import React, { useRef, useState, useEffect } from 'react';
import { audioQualityService } from '../services/audioQualityService';
import { 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward, 
  Shuffle, 
  Repeat, 
  Repeat1, 
  Mic2, 
  Volume2, 
  Volume1,
  VolumeX, 
  Heart,
  ListMusic,
  PanelRight,
  MoreHorizontal,
  Sliders,
  Gauge,
  Moon,
  Share2,
  Wand2
} from 'lucide-react';
import { DEFAULT_ARTWORK, cleanTrackTitle, detectRandomCategory } from '../services/musicApi';
import { extractPaletteFromImage } from '../utils/colorExtractor';

// cleanTrackTitle imported from musicApi.js

export default function PlayerBar({
  currentTrack,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  isShuffle,
  isRepeat,
  repeatMode = 'off',
  isLiked,
  playbackRate = 1.0,
  onPlaybackRateChange,
  isSleepTimerActive = false,
  onOpenSleepTimer,
  isLyricsOpen,
  isQueueOpen,
  isRightSidebarOpen,
  isEqualizerOpen,
  isAudioQualityOpen,
  onPlayPause,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onToggleLyrics,
  onToggleQueue,
  onToggleRightSidebar,
  onToggleEqualizer,
  onToggleAudioQuality,
  onOpenTransitionModal,
  isTransitionModalOpen,
  liveTransitionState = null,
  onTrackContextMenu,
  onShareTrack,
}) {
  const progressBarRef = useRef(null);
  const volumeBarRef = useRef(null);

  // Scrubber drag & hover state
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [isScrubberHovered, setIsScrubberHovered] = useState(false);
  const [hoverTime, setHoverTime] = useState(null);
  const [hoverPercent, setHoverPercent] = useState(0);

  // Countdown toggle state (Spotify Desktop spec: click duration to toggle -remaining time)
  const [isCountdown, setIsCountdown] = useState(false);

  // Effective repeat state ('off' | 'all' | 'one')
  const currentRepeatMode = repeatMode || (isRepeat ? 'all' : 'off');

  // Volume drag state
  const [isVolumeScrubbing, setIsVolumeScrubbing] = useState(false);
  const [isVolumeHovered, setIsVolumeHovered] = useState(false);
  const [currentQuality, setCurrentQuality] = useState(() => audioQualityService.getQuality());
  const [ambientHex, setAmbientHex] = useState('#3b82f6');

  useEffect(() => {
    if (!currentTrack?.artwork) return;
    let cancelled = false;
    extractPaletteFromImage(currentTrack.artwork).then((pal) => {
      if (!cancelled && pal?.primary) {
        setAmbientHex(pal.primary);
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

  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // --- Scrubber Pointer Event Handlers (Prevents text selection, smooth dragging) ---
  const handleScrubberPointerDown = (e) => {
    e.preventDefault();
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const newTime = ratio * duration;
    setIsScrubbing(true);
    setScrubTime(newTime);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleScrubberPointerMove = (e) => {
    if (!progressBarRef.current || !duration) return;
    const rect = progressBarRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverTime(ratio * duration);
    setHoverPercent(ratio * 100);
    if (isScrubbing) {
      setScrubTime(ratio * duration);
    }
  };

  const handleScrubberPointerUp = (e) => {
    if (!isScrubbing) return;
    setIsScrubbing(false);
    if (progressBarRef.current && duration) {
      const rect = progressBarRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      onSeek(ratio * duration);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}
  };

  // --- Volume Pointer Event Handlers ---
  const handleVolumePointerDown = (e) => {
    e.preventDefault();
    if (!volumeBarRef.current) return;
    const rect = volumeBarRef.current.getBoundingClientRect();
    const newVol = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setIsVolumeScrubbing(true);
    onVolumeChange(newVol);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleVolumePointerMove = (e) => {
    if (!isVolumeScrubbing || !volumeBarRef.current) return;
    const rect = volumeBarRef.current.getBoundingClientRect();
    const newVol = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onVolumeChange(newVol);
  };

  const handleVolumePointerUp = (e) => {
    if (!isVolumeScrubbing) return;
    setIsVolumeScrubbing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}
  };

  const activeDisplayTime = isScrubbing ? scrubTime : currentTime;
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (activeDisplayTime / duration) * 100)) : 0;
  const currentVolumePercent = isMuted ? 0 : Math.round(volume * 100);

  const isYtThumbnail = (currentTrack?.artwork || '').includes('ytimg.com') || (currentTrack?.artwork || '').includes('youtube.com');

  return (
    <footer className="h-20 bg-[#0c0d10]/95 backdrop-blur-xl border-t border-white/[0.08] px-3 sm:px-4 md:px-6 flex items-center justify-between select-none z-40 relative text-white shadow-[0_-8px_30px_rgba(0,0,0,0.6)]">
      {/* Dynamic Artwork-Matched Ambient Glow */}
      {currentTrack && (
        <div
          className="absolute inset-0 pointer-events-none opacity-35 transition-all duration-700"
          style={{
            backgroundImage: `radial-gradient(circle at 12% 50%, ${ambientHex}aa, transparent 48%), radial-gradient(circle at 50% 130%, ${ambientHex}55, transparent 55%)`,
          }}
        />
      )}
      {/* Left Column: Track Info */}
      <div className="flex items-center gap-2 sm:gap-3 w-[28%] sm:w-[30%] min-w-0 max-w-[260px] lg:max-w-[320px] shrink-0">
        {currentTrack ? (
          <>
            <div 
              className="relative group cursor-pointer flex-shrink-0 w-12 h-12 sm:w-14 sm:h-14 rounded-md overflow-hidden bg-[#242424] shadow-md" 
              onClick={onToggleLyrics}
              title="Buka Lirik Karaoke"
            >
              <img
                src={(currentTrack.artwork && currentTrack.artwork.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg')) || (currentTrack.videoId ? `https://i.ytimg.com/vi/${currentTrack.videoId}/hqdefault.jpg` : DEFAULT_ARTWORK)}
                alt={currentTrack.title}
                onLoad={(e) => {
                  // YouTube 120x90 404 placeholder detection
                  if (e.currentTarget.naturalWidth === 120 && e.currentTarget.naturalHeight === 90) {
                    e.currentTarget.src = DEFAULT_ARTWORK;
                  }
                }}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  if (currentTrack.videoId && !e.currentTarget.src.includes('hqdefault.jpg')) {
                    e.currentTarget.src = `https://i.ytimg.com/vi/${currentTrack.videoId}/hqdefault.jpg`;
                  } else {
                    e.currentTarget.src = DEFAULT_ARTWORK;
                  }
                }}
                className={`w-full h-full object-cover transition-transform duration-300 ${
                  isYtThumbnail ? 'scale-[1.35]' : ''
                }`}
              />
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Mic2 className="w-5 h-5 text-[#3B82F6]" />
              </div>
            </div>

            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h4 
                  onClick={onToggleLyrics}
                  className="font-bold text-sm truncate hover:underline cursor-pointer text-white tracking-tight"
                  title={currentTrack.title}
                >
                  {cleanTrackTitle(currentTrack.title)}
                </h4>
                {currentQuality === 'lossless' && (
                  <span className="shrink-0 px-1.5 py-0.2 rounded text-[9px] font-black tracking-wider bg-gradient-to-r from-amber-400 to-yellow-400 text-black shadow-sm" title="Hi-Res Lossless 1411 kbps Studio Master Audio">
                    LOSSLESS
                  </span>
                )}
                {(() => {
                  const randomCat = detectRandomCategory(currentTrack);
                  const isId = randomCat === 'ID';
                  return (
                    <span
                      className={`hidden xl:inline-flex shrink-0 items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold tracking-tight border ${
                        isId
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      }`}
                      title={isId ? 'Mode Random: Lagu Indonesia (popularitas >= 40)' : 'Mode Random: Lagu Luar (popularitas >= 50)'}
                    >
                      {isId ? 'Mode Random: Lagu Indonesia' : 'Mode Random: Lagu Luar'}
                    </span>
                  );
                })()}
              </div>
              <p 
                className="text-xs text-[#b3b3b3] truncate hover:underline hover:text-white cursor-pointer mt-0.5"
                title={currentTrack.artist}
              >
                {currentTrack.artist}
              </p>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                onClick={() => onToggleLike(currentTrack)}
                className={`p-1.5 rounded-full transition-all active:scale-90 ${
                  isLiked 
                    ? 'text-[#3B82F6]' 
                    : 'text-[#b3b3b3] hover:text-white'
                }`}
                title={isLiked ? 'Hapus dari Favorit' : 'Simpan ke Favorit'}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>

              <button
                onClick={(e) => onTrackContextMenu?.(e, currentTrack)}
                className="p-1.5 rounded-full text-[#b3b3b3] hover:text-white transition-colors"
                title="Lainnya"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3 text-neutral-500 text-xs">
            <div className="w-14 h-14 rounded-md bg-[#181818]" />
            <span>Pilih lagu untuk memutar</span>
          </div>
        )}
      </div>

      {/* Center Column: Controls & Timeline */}
      <div className="flex flex-col items-center gap-1 sm:gap-1.5 flex-1 max-w-xl min-w-0 px-2 sm:px-4 select-none">
        {/* Playback Buttons */}
        <div className="flex items-center gap-4 sm:gap-6">
          <button
            onClick={onToggleShuffle}
            className={`p-1.5 transition-colors ${
              isShuffle ? 'text-[#3B82F6]' : 'text-[#b3b3b3] hover:text-white'
            }`}
            title="Putar Acak"
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            onClick={onPrev}
            className="p-1.5 text-[#b3b3b3] hover:text-white active:scale-95 transition-all"
            title="Sebelumnya"
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={onPlayPause}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white hover:scale-105 active:scale-95 text-black flex items-center justify-center transition-all shadow-md"
            title={isPlaying ? 'Jeda' : 'Putar'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-black" />
            ) : (
              <Play className="w-4 h-4 fill-black ml-0.5" />
            )}
          </button>

          <button
            onClick={onNext}
            className="p-1.5 text-[#b3b3b3] hover:text-white active:scale-95 transition-all"
            title="Berikutnya"
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            onClick={onToggleRepeat}
            className={`p-1.5 relative transition-colors ${
              currentRepeatMode !== 'off' ? 'text-[#3B82F6]' : 'text-[#b3b3b3] hover:text-white'
            }`}
            title={
              currentRepeatMode === 'one'
                ? 'Ulangi 1 Lagu (Aktif)'
                : currentRepeatMode === 'all'
                ? 'Ulangi Semua (Aktif)'
                : 'Ulangi (Mati)'
            }
          >
            {currentRepeatMode === 'one' ? (
              <Repeat1 className="w-4 h-4" />
            ) : (
              <Repeat className="w-4 h-4" />
            )}
            {currentRepeatMode !== 'off' && (
              <span className="w-1 h-1 bg-[#3B82F6] rounded-full absolute bottom-0 left-1/2 -translate-x-1/2" />
            )}
          </button>
        </div>

        {/* Scrubber Progress Bar (Spotify Native Spec) */}
        <div className="w-full flex items-center gap-2 text-[11px] text-[#a7a7a7] select-none">
          <span className="w-10 text-right tabular-nums select-none pointer-events-none">
            {formatTime(activeDisplayTime)}
          </span>

          {/* Interactive Scrub Track Hitbox */}
          <div
            ref={progressBarRef}
            onPointerDown={handleScrubberPointerDown}
            onPointerMove={handleScrubberPointerMove}
            onPointerUp={handleScrubberPointerUp}
            onMouseEnter={() => setIsScrubberHovered(true)}
            onMouseLeave={() => {
              setIsScrubberHovered(false);
              setHoverTime(null);
            }}
            className="relative flex-1 h-4 flex items-center cursor-pointer group select-none touch-none"
          >
            {/* Spotify Desktop Scrubber Hover Tooltip */}
            {isScrubberHovered && hoverTime !== null && duration > 0 && (
              <div 
                className="absolute -top-7 -translate-x-1/2 bg-[#282828] text-white text-[10px] font-semibold px-2 py-0.5 rounded shadow-lg pointer-events-none z-50 whitespace-nowrap border border-white/10"
                style={{ left: `${hoverPercent}%` }}
              >
                {formatTime(hoverTime)}
              </div>
            )}

            {/* Background Rail */}
            <div className="w-full h-1 group-hover:h-1.5 bg-[#4d4d4d] rounded-full transition-all duration-150 relative overflow-visible">
              {/* Filled Progress Bar */}
              <div
                className={`absolute left-0 top-0 bottom-0 rounded-full transition-colors ${
                  isScrubberHovered || isScrubbing ? 'bg-[#3B82F6]' : 'bg-white'
                }`}
                style={{ 
                  width: `${progressPercent}%`,
                  transition: isScrubbing ? 'none' : 'width 0.2s cubic-bezier(0.2, 0, 0, 1)'
                }}
              />

              {/* White Playhead Knob */}
              <div 
                className={`w-3 h-3 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.5)] absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-opacity pointer-events-none ${
                  isScrubberHovered || isScrubbing ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                }`}
                style={{ 
                  left: `${progressPercent}%`,
                  transition: isScrubbing ? 'none' : 'left 0.2s cubic-bezier(0.2, 0, 0, 1)'
                }}
              />
            </div>
          </div>

          <button
            onClick={() => setIsCountdown(!isCountdown)}
            className="w-10 text-left tabular-nums select-none cursor-pointer hover:text-white transition-colors"
            title={isCountdown ? 'Tampilkan durasi total' : 'Tampilkan waktu tersisa (hitung mundur)'}
          >
            {isCountdown && duration > 0
              ? `-${formatTime(Math.max(0, duration - activeDisplayTime))}`
              : formatTime(duration)}
          </button>
        </div>
      </div>

      {/* Right Column: Tools & Volume */}
      <div className="flex items-center justify-end gap-1 sm:gap-1.5 md:gap-2 w-[28%] sm:w-[30%] min-w-0 shrink-0">
        {/* Playback Speed Cycle Button */}
        <button
          onClick={() => {
            const speeds = [0.75, 1.0, 1.25, 1.5, 2.0];
            const curIdx = speeds.indexOf(playbackRate);
            const nextIdx = (curIdx === -1 ? 1 : curIdx + 1) % speeds.length;
            onPlaybackRateChange?.(speeds[nextIdx]);
          }}
          className={`hidden 2xl:block px-2 py-0.5 rounded-md text-[10px] font-black tracking-wider uppercase border transition-all active:scale-95 ${
            playbackRate !== 1.0
              ? 'bg-[#3B82F6]/20 text-[#3B82F6] border-[#3B82F6]/40 shadow-sm'
              : 'text-[#b3b3b3] hover:text-white border-white/10 hover:border-white/20'
          }`}
          title={`Kecepatan Putar: ${playbackRate}x (Klik untuk ganti)`}
        >
          {playbackRate}x
        </button>

        {/* Sleep Timer Trigger */}
        <button
          onClick={onOpenSleepTimer}
          className={`hidden xl:block relative p-2 rounded-full transition-all active:scale-95 ${
            isSleepTimerActive
              ? 'text-[#3B82F6]'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Pengatur Waktu Tidur (Sleep Timer)"
        >
          <Moon className="w-4 h-4" />
          {isSleepTimerActive && (
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#3B82F6] animate-ping" />
          )}
        </button>

        {/* Beautiful Lyrics Trigger */}
        <button
          onClick={onToggleLyrics}
          className={`p-1.5 sm:p-2 rounded-full transition-all active:scale-95 shrink-0 ${
            isLyricsOpen
              ? 'text-[#3B82F6]'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Lirik Karaoke Bersinkron"
        >
          <Mic2 className="w-4 h-4" />
        </button>

        {/* Audio Quality Trigger */}
        <button
          onClick={onToggleAudioQuality}
          className={`hidden sm:flex p-1.5 sm:p-2 rounded-full transition-all active:scale-95 items-center gap-1 shrink-0 ${
            isAudioQualityOpen
              ? 'text-[#3B82F6]'
              : currentQuality === 'lossless'
              ? 'text-amber-400 hover:text-amber-300'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
          title={`Kualitas Audio: ${currentQuality === 'lossless' ? 'Hi-Res Lossless (1411 kbps FLAC)' : currentQuality}`}
        >
          <Gauge className="w-4 h-4" />
          {currentQuality === 'lossless' && (
            <span className="hidden xl:inline text-[9px] font-black px-1 py-0.2 rounded bg-amber-400/20 text-amber-300 border border-amber-400/30">
              FLAC
            </span>
          )}
        </button>

        {/* Equalizer Trigger */}
        <button
          onClick={onToggleEqualizer}
          className={`hidden sm:block p-1.5 sm:p-2 rounded-full transition-all active:scale-95 shrink-0 ${
            isEqualizerOpen
              ? 'text-[#3B82F6]'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Equalizer & Efek Suara"
        >
          <Sliders className="w-4 h-4" />
        </button>

        {/* Spotify Transition Songs Trigger (Edit transition Beta) */}
        <button
          onClick={onOpenTransitionModal}
          className={`hidden sm:flex items-center gap-1 p-1.5 sm:p-2 rounded-full transition-all active:scale-95 relative shrink-0 ${
            liveTransitionState?.active
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2.5'
              : isTransitionModalOpen
              ? 'text-emerald-400'
              : 'text-[#b3b3b3] hover:text-emerald-400'
          }`}
          title="Edit transition (Beta) - Spotify Dual-Deck Automix"
        >
          <Wand2 className={`w-4 h-4 ${liveTransitionState?.active ? 'animate-spin' : ''}`} />
          {liveTransitionState?.active ? (
            <span className="text-[10px] font-black font-mono text-emerald-300">
              MIX {Math.round((liveTransitionState.progress || 0) * 100)}%
            </span>
          ) : (
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400" />
          )}
        </button>

        {/* Dengarkan Bareng / Share Live URL Trigger */}
        <button
          onClick={onShareTrack}
          disabled={!currentTrack}
          className="hidden lg:block p-2 rounded-full transition-all active:scale-95 text-[#b3b3b3] hover:text-[#3B82F6] disabled:opacity-30 disabled:pointer-events-none"
          title="Dengarkan Bareng (Salin Tautan Musik Live)"
        >
          <Share2 className="w-4 h-4" />
        </button>

        {/* Queue Drawer Trigger */}
        <button
          onClick={onToggleQueue}
          className={`p-1.5 sm:p-2 rounded-full transition-all active:scale-95 shrink-0 ${
            isQueueOpen
              ? 'text-[#3B82F6]'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Daftar Antrean Putar"
        >
          <ListMusic className="w-4 h-4" />
        </button>

        {/* Now Playing Right Sidebar Toggle */}
        <button
          onClick={onToggleRightSidebar}
          className={`hidden xl:block p-2 rounded-full transition-all active:scale-95 ${
            isRightSidebarOpen
              ? 'text-[#3B82F6]'
              : 'text-[#b3b3b3] hover:text-white'
          }`}
          title="Tampilan Sedang Diputar"
        >
          <PanelRight className="w-4 h-4" />
        </button>

        {/* Spotify Native Custom Volume Control */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={onToggleMute}
            className="text-[#b3b3b3] hover:text-white transition-colors p-1"
            title={isMuted ? 'Batal Bisukan' : 'Bisukan'}
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : volume < 0.5 ? (
              <Volume1 className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          {/* Custom Volume Track */}
          <div
            ref={volumeBarRef}
            onPointerDown={handleVolumePointerDown}
            onPointerMove={handleVolumePointerMove}
            onPointerUp={handleVolumePointerUp}
            onMouseEnter={() => setIsVolumeHovered(true)}
            onMouseLeave={() => setIsVolumeHovered(false)}
            className="w-14 sm:w-18 md:w-24 h-4 flex items-center cursor-pointer group select-none touch-none"
            title={`Volume ${currentVolumePercent}%`}
          >
            <div className="w-full h-1 group-hover:h-1.5 bg-[#4d4d4d] rounded-full transition-all relative">
              <div
                className={`absolute left-0 top-0 bottom-0 rounded-full transition-colors ${
                  isVolumeHovered || isVolumeScrubbing ? 'bg-[#3B82F6]' : 'bg-white'
                }`}
                style={{ width: `${currentVolumePercent}%` }}
              />
              <div 
                className={`w-3 h-3 rounded-full bg-white shadow-md absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-opacity pointer-events-none ${
                  isVolumeHovered || isVolumeScrubbing ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ left: `${currentVolumePercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
