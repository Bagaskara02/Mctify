import React, { useState } from 'react';
import { 
  Library, 
  Plus, 
  Heart, 
  Trash2, 
  Download,
  ListPlus,
  Pin,
  ListFilter,
  Search,
  Globe,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { playlistImporter } from '../services/playlistImporter';
import { DEFAULT_ARTWORK } from '../services/musicApi';

export default function Sidebar({
  currentView,
  setCurrentView,
  selectedPlaylistId,
  setSelectedPlaylistId,
  playlists = [],
  likedCount = 0,
  isCollapsed = false,
  onToggleCollapse,
  onOpenImportModal,
  onCreatePlaylist,
  onDeletePlaylist,
  onPlaylistContextMenu,
}) {
  const [filterTag, setFilterTag] = useState('all'); // 'all' | 'playlists' | 'liked'
  const [searchFilter, setSearchFilter] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const filteredPlaylists = playlists.filter(pl => {
    if (!searchFilter.trim()) return true;
    return pl.name.toLowerCase().includes(searchFilter.toLowerCase());
  });

  return (
    <aside
      className={`hidden md:flex flex-shrink-0 flex-col bg-[#121212] rounded-lg select-none h-full text-white overflow-hidden min-h-0 transition-[width,padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isCollapsed ? 'w-[78px] p-2 items-center' : 'w-[256px] lg:w-[292px] xl:w-[336px] p-3'
      }`}
    >
      {/* Collapsed Compact Icon / Artwork Rail (iPad Mini / Air / Pro Portrait) */}
      {isCollapsed ? (
        <>
          <div className="flex flex-col items-center gap-2 py-1.5 mb-2 flex-shrink-0">
            <button
              onClick={onToggleCollapse}
              className="w-12 h-12 rounded-xl hover:bg-white/10 text-[#b3b3b3] hover:text-white flex items-center justify-center transition-all active:scale-95"
              title="Perluas Koleksi Kamu"
              aria-label="Perluas Koleksi Kamu"
            >
              <PanelLeftOpen className="w-5 h-5" />
            </button>
            <button
              onClick={onCreatePlaylist}
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/15 text-[#b3b3b3] hover:text-white flex items-center justify-center transition-all active:scale-95"
              title="Buat Playlist Baru"
              aria-label="Buat Playlist Baru"
            >
              <Plus className="w-5 h-5" />
            </button>
            <button
              onClick={onOpenImportModal}
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/15 text-[#b3b3b3] hover:text-white flex items-center justify-center transition-all active:scale-95"
              title="Impor Playlist"
              aria-label="Impor Playlist"
            >
              <ListPlus className="w-4 h-4" />
            </button>
          </div>

          <div className="w-10 h-[1px] bg-white/10 mb-2 flex-shrink-0" />

          <div className="flex-1 overflow-y-auto no-scrollbar space-y-2 flex flex-col items-center w-full pb-2 min-h-0">
            <button
              onClick={() => {
                setCurrentView('liked');
                setSelectedPlaylistId(null);
              }}
              title={`Lagu yang Disukai (${likedCount} lagu)`}
              className={`relative w-12 h-12 rounded-xl bg-gradient-to-br from-[#450af5] to-[#8e8ee5] flex items-center justify-center flex-shrink-0 shadow-md transition-all duration-200 hover:scale-105 active:scale-95 ${
                currentView === 'liked' && !selectedPlaylistId
                  ? 'ring-2 ring-[#3B82F6] ring-offset-2 ring-offset-[#121212]'
                  : 'opacity-90 hover:opacity-100'
              }`}
            >
              <Heart className="w-5 h-5 text-white fill-white" />
            </button>

            {playlists.map((pl) => {
              const isSelected = selectedPlaylistId === pl.id;
              return (
                <button
                  key={pl.id}
                  onClick={() => {
                    setSelectedPlaylistId(pl.id);
                    setCurrentView('playlist');
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onPlaylistContextMenu?.(e, pl);
                  }}
                  title={`${pl.name} (${pl.tracks?.length || 0} lagu)`}
                  className={`relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-[#282828] transition-all duration-200 hover:scale-105 active:scale-95 ${
                    isSelected
                      ? 'ring-2 ring-[#3B82F6] ring-offset-2 ring-offset-[#121212] shadow-lg'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  <img
                    src={pl.cover || DEFAULT_ARTWORK}
                    alt={pl.name}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_ARTWORK;
                    }}
                    className="w-full h-full object-cover"
                  />
                  {pl.isPublicFeatured && (
                    <span className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full bg-black/75 flex items-center justify-center">
                      <Globe className="w-2.5 h-2.5 text-[#3B82F6]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {/* Header Library with "+ Buat", "Import", and Collapse buttons */}
          <div className="flex items-center justify-between px-2 py-2 mb-2 flex-shrink-0">
            <div 
              onClick={() => { setCurrentView('discover'); setSelectedPlaylistId(null); }}
              className="flex items-center gap-2.5 text-[#b3b3b3] hover:text-white cursor-pointer transition-colors group min-w-0"
              title="Buka Koleksi Kamu"
            >
              <Library className="w-6 h-6 stroke-[2.2] group-hover:text-white transition-colors flex-shrink-0" />
              <span className="font-bold text-sm lg:text-base tracking-tight truncate">Koleksi Kamu</span>
            </div>

            <div className="flex items-center gap-0.5 flex-shrink-0">
              <button
                onClick={onCreatePlaylist}
                className="p-1.5 rounded-full hover:bg-white/10 text-[#b3b3b3] hover:text-white transition-all active:scale-95"
                title="Buat Playlist Baru"
              >
                <Plus className="w-5 h-5" />
              </button>

              <button
                onClick={onOpenImportModal}
                className="p-1.5 rounded-full hover:bg-white/10 text-[#b3b3b3] hover:text-white transition-all active:scale-95"
                title="Impor Playlist dari Spotify / JSON"
              >
                <ListPlus className="w-5 h-5" />
              </button>

              {onToggleCollapse && (
                <button
                  onClick={onToggleCollapse}
                  className="p-1.5 rounded-full hover:bg-white/10 text-[#b3b3b3] hover:text-white transition-all active:scale-95"
                  title="Ciutkan Sidebar"
                  aria-label="Ciutkan Sidebar"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5 px-1 pb-2 flex-shrink-0">
            <button
              onClick={() => setFilterTag('all')}
              className={`ui-pill-fluid px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                filterTag === 'all'
                  ? 'bg-white text-black font-bold'
                  : 'bg-[#242424] hover:bg-[#2e2e2e] text-white'
              }`}
            >
              Semua
            </button>
            <button
              onClick={() => setFilterTag('playlists')}
              className={`ui-pill-fluid px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                filterTag === 'playlists'
                  ? 'bg-white text-black font-bold'
                  : 'bg-[#242424] hover:bg-[#2e2e2e] text-white'
              }`}
            >
              Playlist
            </button>
            <button
              onClick={() => {
                setCurrentView('liked');
                setSelectedPlaylistId(null);
              }}
              className={`ui-pill-fluid px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                currentView === 'liked'
                  ? 'bg-white text-black font-bold'
                  : 'bg-[#242424] hover:bg-[#2e2e2e] text-white'
              }`}
            >
              Disukai
            </button>
            <button
              onClick={() => {
                setCurrentView('wrapped');
                setSelectedPlaylistId(null);
              }}
              className={`ui-pill-fluid px-2.5 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border ${
                currentView === 'wrapped'
                  ? 'bg-[#A1A2F7] text-[#1B1B1B] border-[#A1A2F7]'
                  : 'bg-[#1B1B1B] hover:bg-[#262638] text-[#A1A2F7] border-[#A1A2F7]/40'
              }`}
              title="McTify 2026 Wrapped"
            >
              Wrapped
            </button>
          </div>

          {/* Search in library & Baru Diputar sort */}
          <div className="flex items-center justify-between px-2 py-1.5 text-xs text-[#b3b3b3] flex-shrink-0">
            <div className="flex items-center gap-2 flex-1">
              <button
                onClick={() => setIsSearchOpen(!isSearchOpen)}
                className="p-1 rounded-full hover:bg-white/10 hover:text-white transition-colors"
                title="Cari di Koleksi"
              >
                <Search className="w-4 h-4" />
              </button>
              {isSearchOpen && (
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Cari di Koleksi..."
                  className="w-full bg-[#242424] px-2 py-1 rounded text-xs text-white placeholder-[#777] focus:outline-none"
                  autoFocus
                />
              )}
            </div>

            {!isSearchOpen && (
              <div className="flex items-center gap-1 hover:text-white cursor-pointer select-none">
                <span>Baru diputar</span>
                <ListFilter className="w-3.5 h-3.5" />
              </div>
            )}
          </div>

          {/* Playlists List Container */}
          <div className="flex-1 overflow-y-auto space-y-0.5 px-0.5 pr-1 min-h-0">
            {/* Liked Songs Item (Spotify iconic purple gradient + pin icon) */}
            {(filterTag === 'all' || filterTag === 'liked') && (
              <div
                onClick={() => {
                  setCurrentView('liked');
                  setSelectedPlaylistId(null);
                }}
                className={`group flex items-center justify-between p-2 rounded-md cursor-pointer transition-all duration-200 hover:translate-x-0.5 ${
                  currentView === 'liked' && !selectedPlaylistId
                    ? 'bg-[#242424]'
                    : 'hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-md bg-gradient-to-br from-[#450af5] to-[#8e8ee5] flex items-center justify-center flex-shrink-0 shadow-md">
                    <Heart className="w-5 h-5 text-white fill-white" />
                  </div>
                  <div className="truncate">
                    <p className={`text-sm font-semibold truncate ${
                      currentView === 'liked' && !selectedPlaylistId ? 'text-[#3B82F6]' : 'text-white'
                    }`}>
                      Lagu yang Disukai
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-[#b3b3b3] mt-0.5">
                      <Pin className="w-3 h-3 text-[#3B82F6] rotate-45 flex-shrink-0" />
                      <span className="truncate">Playlist • {likedCount} lagu</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* User Playlist Items */}
            {(filterTag === 'all' || filterTag === 'playlists') && filteredPlaylists.map((pl) => {
              const isSelected = selectedPlaylistId === pl.id;
              return (
                <div
                  key={pl.id}
                  onClick={() => {
                    setSelectedPlaylistId(pl.id);
                    setCurrentView('playlist');
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onPlaylistContextMenu?.(e, pl);
                  }}
                  className={`group flex items-center justify-between p-2 rounded-md cursor-pointer transition-all duration-200 hover:translate-x-0.5 ${
                    isSelected ? 'bg-[#242424]' : 'hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={pl.cover || DEFAULT_ARTWORK}
                      alt={pl.name}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_ARTWORK;
                      }}
                      className="w-12 h-12 rounded-md object-cover flex-shrink-0 bg-[#282828]"
                    />
                    <div className="truncate">
                      <p className={`text-sm font-semibold truncate ${isSelected ? 'text-[#3B82F6]' : 'text-white'}`}>
                        {pl.name}
                      </p>
                      <p className="text-xs text-[#b3b3b3] truncate mt-0.5 flex items-center gap-1">
                        {pl.isPublicFeatured && <Globe className="w-3 h-3 text-[#3B82F6] flex-shrink-0" />}
                        <span className="truncate">{pl.isPublicFeatured ? 'Playlist Publik' : 'Playlist'} • {pl.tracks?.length || 0} lagu</span>
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="hidden group-hover:flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        playlistImporter.exportToJson(pl);
                      }}
                      className="p-1.5 rounded-full hover:bg-white/10 text-[#b3b3b3] hover:text-white"
                      title="Export JSON"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {pl.id !== 'pl-favorites' && !pl.isPublicFeatured && onDeletePlaylist && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`Hapus playlist "${pl.name}"?`)) {
                            onDeletePlaylist(pl.id);
                          }
                        }}
                        className="p-1.5 rounded-full hover:bg-white/10 text-[#b3b3b3] hover:text-rose-400"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
}
