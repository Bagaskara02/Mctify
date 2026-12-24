import React, { useState } from 'react';
import { X, Play, Sparkles, Music, Trash2, Wand2, GripVertical } from 'lucide-react';
import { DEFAULT_ARTWORK } from '../services/musicApi';

export default function QueueDrawer({
  isOpen,
  onClose,
  currentTrack,
  queue = [],
  isPlaying,
  onPlayTrack,
  onClearQueue,
  onOpenTransitionModal,
  transitionConfig = null,
  onReorderQueue,
}) {
  const [draggedQueueIdx, setDraggedQueueIdx] = useState(null);
  const [dragOverQueueIdx, setDragOverQueueIdx] = useState(null);

  if (!isOpen) return null;

  const currentIndex = queue.findIndex(t => t.id === currentTrack?.id);
  const upNextTracks = currentIndex !== -1 ? queue.slice(currentIndex + 1) : queue;
  const canDragQueue = typeof onReorderQueue === 'function' && upNextTracks.length > 1;

  const handleQueueDragStart = (e, index) => {
    if (!canDragQueue) return;
    setDraggedQueueIdx(index);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(index));
    } catch (_) {}
  };

  const handleQueueDragOver = (e, index) => {
    if (!canDragQueue || draggedQueueIdx === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverQueueIdx !== index) {
      setDragOverQueueIdx(index);
    }
  };

  const handleQueueDrop = (e, targetIndex) => {
    if (!canDragQueue || draggedQueueIdx === null) return;
    e.preventDefault();
    if (draggedQueueIdx !== targetIndex) {
      const reorderedUpNext = Array.from(upNextTracks);
      const [moved] = reorderedUpNext.splice(draggedQueueIdx, 1);
      reorderedUpNext.splice(targetIndex, 0, moved);

      // Reconstruct the full queue maintaining playback index
      const basePrefix = currentIndex !== -1 ? queue.slice(0, currentIndex + 1) : [];
      const updatedQueue = [...basePrefix, ...reorderedUpNext];
      onReorderQueue(updatedQueue);
    }
    setDraggedQueueIdx(null);
    setDragOverQueueIdx(null);
  };

  const handleQueueDragEnd = () => {
    setDraggedQueueIdx(null);
    setDragOverQueueIdx(null);
  };

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[88] animate-fade-backdrop"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 w-[min(100vw,400px)] bg-[#121212]/95 backdrop-blur-2xl border-l border-white/10 z-[90] flex flex-col shadow-2xl animate-drawer-in-right select-none safe-pt safe-pb">
      {/* Header */}
      <div className="p-4 border-b border-[#242424] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Music className="w-5 h-5 text-[#00a3ff]" />
          <h3 className="font-bold text-base text-white tracking-tight">
            Daftar Antrean
          </h3>
        </div>

        <button
          onClick={onClose}
          title="Tutup"
          aria-label="Tutup Daftar Antrean"
          className="p-1.5 rounded-full hover:bg-[#282828] text-[#b3b3b3] hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Queue Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Currently Playing Section */}
        {currentTrack && (
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3] mb-3">
              Sedang Diputar
            </p>
            <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#242424] border border-white/5">
              <img
                src={(currentTrack.artwork && currentTrack.artwork.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg')) || (currentTrack.videoId ? `https://i.ytimg.com/vi/${currentTrack.videoId}/hqdefault.jpg` : DEFAULT_ARTWORK)}
                alt={currentTrack.title}
                onLoad={(e) => {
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
                className="w-12 h-12 rounded-md object-cover flex-shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#00a3ff] truncate">
                  {currentTrack.title}
                </p>
                <p className="text-xs text-[#b3b3b3] truncate mt-0.5">
                  {currentTrack.artist}
                </p>
              </div>

              {/* Animated Equalizer Bars */}
              {isPlaying && (
                <div className="flex items-end gap-1 h-5 px-2 flex-shrink-0">
                  <span className="w-1 bg-[#00a3ff] rounded-full animate-eq-1" />
                  <span className="w-1 bg-[#00a3ff] rounded-full animate-eq-2" />
                  <span className="w-1 bg-[#00a3ff] rounded-full animate-eq-3" />
                </div>
              )}
            </div>

            {/* Interactive Transition Connector Pill between Current Track & Up Next */}
            {upNextTracks.length > 0 && onOpenTransitionModal && (
              <div className="mt-2.5 flex items-center justify-center">
                <button
                  onClick={() => {
                    onOpenTransitionModal();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-xs font-bold text-emerald-300 flex items-center justify-between transition-all group"
                >
                  <div className="flex items-center gap-2">
                    <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Edit transition</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-emerald-500/25 text-emerald-300">
                      BETA
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-white/70 group-hover:text-white">
                    {transitionConfig?.bars || '2 bars'} • {transitionConfig?.volume || 'overlap'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Up Next Section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#b3b3b3]">
                Berikutnya Dalam Antrean
              </p>
              <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/70 font-semibold">
                {upNextTracks.length}
              </span>
            </div>

            {upNextTracks.length > 0 && onClearQueue && (
              <button
                onClick={onClearQueue}
                className="text-xs text-[#b3b3b3] hover:text-white transition-colors"
              >
                Hapus
              </button>
            )}
          </div>

          {/* Smart Autoplay / Radio Indicator */}
          <div className="mb-3 p-3 rounded-lg bg-[#00a3ff]/10 border border-[#00a3ff]/20 flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-[#00a3ff] flex-shrink-0" />
            <p className="text-xs text-white/90 leading-tight">
              <strong className="text-[#00a3ff] font-semibold">Radio Pintar Aktif:</strong> Saat daftar lagu habis, sistem otomatis mencari musik serupa.
            </p>
          </div>

          {upNextTracks.length === 0 ? (
            <div className="p-8 text-center text-[#b3b3b3] text-xs">
              Antrean kosong. Lagu baru yang serupa akan otomatis dimuat saat lagu ini selesai!
            </div>
          ) : (
            <div className="space-y-1">
              {upNextTracks.map((track, idx) => {
                const isBeingDragged = draggedQueueIdx === idx;
                const isDragOver = dragOverQueueIdx === idx && draggedQueueIdx !== idx;

                return (
                  <div
                    key={`${track.id}-${idx}`}
                    draggable={canDragQueue}
                    onDragStart={(e) => handleQueueDragStart(e, idx)}
                    onDragOver={(e) => handleQueueDragOver(e, idx)}
                    onDrop={(e) => handleQueueDrop(e, idx)}
                    onDragEnd={handleQueueDragEnd}
                    onClick={() => onPlayTrack(track)}
                    className={`group relative flex items-center gap-2.5 p-2 rounded-lg cursor-pointer transition-all duration-150 ${
                      isBeingDragged
                        ? 'opacity-35 scale-[0.99] bg-[#222] border border-dashed border-white/20'
                        : isDragOver
                        ? 'bg-[#00a3ff]/15 border-t-2 border-[#00a3ff]'
                        : 'hover:bg-[#1f1f1f]'
                    }`}
                  >
                    {/* Drag Grip Handle */}
                    {canDragQueue && (
                      <div 
                        className="opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-grab active:cursor-grabbing text-neutral-400 p-0.5 -ml-1 flex-shrink-0 transition-opacity"
                        title="Tahan & geser untuk mengubah urutan antrean"
                        onMouseDown={(e) => e.stopPropagation()}
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <span className="w-5 text-center text-xs text-[#b3b3b3] group-hover:hidden">
                      {idx + 1}
                    </span>
                    <button className="w-5 hidden group-hover:flex items-center justify-center text-white">
                      <Play className="w-3.5 h-3.5 fill-white" />
                    </button>

                    <img
                      src={(track.artwork && track.artwork.replace(/hq(hq)?720\.jpg/gi, 'hqdefault.jpg')) || (track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : DEFAULT_ARTWORK)}
                      alt={track.title}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        if (track.videoId && !e.currentTarget.src.includes('hqdefault.jpg')) {
                          e.currentTarget.src = `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
                        } else {
                          e.currentTarget.src = DEFAULT_ARTWORK;
                        }
                      }}
                      className="w-10 h-10 rounded object-cover flex-shrink-0"
                    />

                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate group-hover:text-[#00a3ff] transition-colors">
                        {track.title}
                      </p>
                      <p className="text-[11px] text-[#b3b3b3] truncate mt-0.5">
                        {track.artist}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  </>
  );
}
