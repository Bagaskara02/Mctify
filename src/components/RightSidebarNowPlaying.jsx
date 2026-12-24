import React, { useState, useEffect } from 'react';
import { 
  X, 
  Heart, 
  CheckCircle2, 
  Mic2, 
  Maximize2, 
  Radio, 
  Music2, 
  UserPlus,
  Sparkles
} from 'lucide-react';
import { DEFAULT_ARTWORK } from '../services/musicApi';
import { audioQualityService } from '../services/audioQualityService';
import { extractPaletteFromImage } from '../utils/colorExtractor';

export default function RightSidebarNowPlaying({
  isOpen,
  onClose,
  currentTrack,
  currentTime,
  lyricsData,
  isLiked,
  onToggleLike,
  onOpenLyrics,
  onOpenArtist,
  onStartRadio,
}) {
  const [palette, setPalette] = useState({ primary: '#1e3264', secondary: '#242424' });
  const [currentQuality, setCurrentQuality] = useState(() => audioQualityService.getQuality());

  useEffect(() => {
    return audioQualityService.subscribe((qId) => setCurrentQuality(qId));
  }, []);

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

  if (!isOpen || !currentTrack) return null;

  // Extract current active line calibrated to Web audio clock & user per-track sync offset
  const lines = lyricsData?.lines || [];
  const isSynced = lyricsData?.synced !== false;
  const cleanTitle = (currentTrack?.title || '')
    .replace(/\s*[\(\[](official\s*(music\s*)?video|official\s*audio|visualizer|mv|hd|4k)[^\)\]]*[\)\]]/gi, '')
    .toLowerCase()
    .trim();
  const cleanArtist = (currentTrack?.artist || '')
    .replace(/\s*-\s*topic$/i, '')
    .toLowerCase()
    .trim();
  const trackKey = cleanTitle ? `${cleanTitle}__${cleanArtist}` : '';
  let syncOffsetSec = 0;
  try {
    if (trackKey) {
      const saved = localStorage.getItem(`mctify_lyrics_sync_${trackKey}`);
      if (saved !== null) syncOffsetSec = parseFloat(saved) || 0;
    }
  } catch {}
  const effectiveTime = Math.max(0, currentTime + 0.08 + syncOffsetSec);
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

  const previewLines = activeIndex !== -1 
    ? lines.slice(Math.max(0, activeIndex), activeIndex + 3)
    : lines.slice(0, 3);

  return (
    <>
      {/* Backdrop for slide-over drawer mode on tablets / iPad (< xl) */}
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs z-[84] xl:hidden animate-fade-backdrop"
        onClick={onClose}
      />

      <aside className="fixed inset-y-0 right-0 w-[min(92vw,380px)] z-[85] bg-[#121212]/95 backdrop-blur-2xl border-l border-white/10 shadow-2xl animate-drawer-in-right xl:static xl:z-auto xl:flex xl:w-80 2xl:w-96 xl:bg-[#121212] xl:border-l-0 xl:rounded-lg xl:shadow-none xl:animate-none flex flex-col select-none overflow-hidden text-white h-full min-h-0 flex-shrink-0 safe-pt safe-pb">
      {/* Top Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.04]">
        <h3 className="font-bold text-sm text-white truncate max-w-[220px]" title={currentTrack.album || currentTrack.title}>
          {currentTrack.album || currentTrack.title}
        </h3>
        <button
          onClick={onClose}
          className="p-1.5 rounded-full hover:bg-white/10 text-[#b3b3b3] hover:text-white transition-colors"
          title="Tutup panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 no-scrollbar">
        {/* Cover Art / Video Hero */}
        <div className="relative aspect-square w-full rounded-lg overflow-hidden shadow-2xl bg-[#242424] group">
          <img
            src={currentTrack.artwork || DEFAULT_ARTWORK}
            alt={currentTrack.title}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = DEFAULT_ARTWORK;
            }}
            className={`w-full h-full object-cover ${
              (currentTrack.artwork || '').includes('ytimg.com') || (currentTrack.artwork || '').includes('youtube.com')
                ? 'scale-[1.35]'
                : ''
            }`}
          />
        </div>

        {/* Title, Artist, Lossless & Like */}
        <div className="flex items-center justify-between">
          <div className="min-w-0 pr-3">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-xl font-black text-white truncate tracking-tight hover:underline cursor-pointer">
                {currentTrack.title}
              </h2>
              {currentQuality === 'lossless' && (
                <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider bg-gradient-to-r from-amber-400 to-yellow-400 text-black shadow-sm">
                  LOSSLESS
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <p className="text-sm text-[#b3b3b3] font-semibold truncate hover:underline hover:text-white cursor-pointer">
                {currentTrack.artist}
              </p>
              <CheckCircle2 className="w-4 h-4 text-[#3B82F6] fill-[#3B82F6]/20 flex-shrink-0" title="Terverifikasi" />
            </div>
          </div>

          <button
            onClick={() => onToggleLike(currentTrack)}
            className={`p-2 rounded-full transition-all active:scale-90 flex-shrink-0 ${
              isLiked ? 'text-[#3B82F6]' : 'text-[#b3b3b3] hover:text-white'
            }`}
            title={isLiked ? 'Disukai' : 'Sukai'}
          >
            <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* PRATINJAU LIRIK (Spotify-Exact Artwork-Tinted Lyrics Preview Widget) */}
        <div 
          onClick={onOpenLyrics}
          style={{
            background: `linear-gradient(155deg, ${palette.primary}dd 0%, #1c1d22 100%)`,
          }}
          className="p-4 rounded-xl cursor-pointer group transition-all shadow-md relative overflow-hidden border border-white/10 hover:brightness-110"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Mic2 className="w-4 h-4 text-[#3B82F6]" />
              <span className="text-xs font-bold text-white tracking-wide">
                Lirik
              </span>
            </div>
            <button className="p-1 rounded-full text-white/60 group-hover:text-white transition-colors">
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {lines.length === 0 ? (
            <p className="text-xs text-white/50 italic py-2">
              Lirik bersinkronisasi sedang dimuat...
            </p>
          ) : (
            <div className="space-y-2 py-1 select-none">
              {previewLines.map((line, idx) => {
                const isCurrentLine = idx === 0 && activeIndex !== -1;
                const isNextLine = idx === 1;
                return (
                  <p
                    key={line.id || idx}
                    className={`text-sm sm:text-base transition-all font-bold line-clamp-2 leading-snug ${
                      isCurrentLine 
                        ? 'text-white font-black text-lg scale-[1.02] drop-shadow-md' 
                        : isNextLine
                        ? 'text-white/85 font-extrabold'
                        : 'text-white/60 font-semibold'
                    }`}
                  >
                    {line.romanizedText || line.text}
                  </p>
                );
              })}
            </div>
          )}

          <div className="mt-4 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#3B82F6] font-semibold">
            <span>Buka Lirik Karaoke Penuh</span>
            <span>&rarr;</span>
          </div>
        </div>

        {/* TENTANG ARTIS (About the Artist Card) */}
        <div className="rounded-xl bg-[#1e1e1e] overflow-hidden border border-white/5">
          <div className="h-32 bg-gradient-to-b from-[#2a3e59] to-[#1e1e1e] p-4 flex flex-col justify-end relative">
            <p className="text-xs font-bold text-white/70 uppercase tracking-wider">
              Tentang Artis
            </p>
            <h4 
              onClick={() => onOpenArtist?.(currentTrack.artist)}
              className="text-lg font-black text-white truncate hover:underline cursor-pointer"
              title={`Buka profil ${currentTrack.artist}`}
            >
              {currentTrack.artist}
            </h4>
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-[#b3b3b3]">
              <span>Genre: {currentTrack.genre || 'Pop'}</span>
              <span>Rilis: {currentTrack.releaseYear || '2024'}</span>
            </div>

            <button
              onClick={() => onStartRadio(currentTrack)}
              className="w-full py-2 px-3 rounded-full bg-white/10 hover:bg-[#3B82F6] hover:text-black text-white text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Mulai Radio Lagu Ini</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
    </>
  );
}
